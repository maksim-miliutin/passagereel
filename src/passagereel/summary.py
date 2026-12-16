"""What the site shows: how each line ran over the last 30 days and since collection began.

    python -m passagereel.summary --data data

Writes data/site/<network>/network.json, with every line, and one file per line in
data/site/<network>/lines/, by direction, stop, type of day and hour. Beside them,
stops.json says where each stop is and which lines stop there, so the site can find
the stops near someone without asking a server, and data/site/networks.json lists
the networks that have figures. Every figure
is a count, so the site can always say how many passages a share rests on.
"""

import argparse
import hashlib
import json
import logging
import os
import re
import time
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb

from passagereel.method import EARLY, FRESH, GAP, LATE
from passagereel.networks import NETWORKS, Network
from passagereel.schedule import Colors, Place, ScheduleError, route_colors, stop_places

log = logging.getLogger("passagereel.summary")

PERIOD = 30  # days in the recent period

# Delay classes, by their upper edges in seconds; the last class has no upper edge.
EDGES = (-60, 0, 60, 180, 300, 600, 1200)

# Rows a share can rest on: a stop with a scheduled time, seen while the
# collector was reading the feed.
COUNTED = "scheduled IS NOT NULL AND status <> 'not_watched'"

METRICS = f"""
    count(*) AS planned,
    count(*) FILTER (WHERE status = 'measured') AS measured,
    count(*) FILTER (WHERE status = 'measured' AND delay BETWEEN {EARLY} AND {LATE}) AS on_time,
    count(*) FILTER (WHERE status = 'measured' AND delay < {EARLY}) AS early,
    count(*) FILTER (WHERE status = 'measured' AND delay > {LATE}) AS late,
    count(*) FILTER (WHERE status = 'canceled') AS canceled,
    count(*) FILTER (WHERE status = 'skipped') AS skipped,
    count(*) FILTER (WHERE status IN ('no_data', 'unseen', 'echo')) AS missing,
    round(median(delay) FILTER (WHERE status = 'measured'))::INTEGER AS median_delay
"""

NAMES = (
    "planned",
    "measured",
    "on_time",
    "early",
    "late",
    "canceled",
    "skipped",
    "missing",
    "median_delay",
)

LINES = f"""
SELECT route_id, {METRICS}
FROM day WHERE service_day BETWEEN ? AND ? AND {COUNTED}
GROUP BY route_id
"""

# A trip is seen when the feed said something of its own about it: one the feed
# only echoed from the schedule is not.
TRIPS = """
WITH trips AS (
    SELECT
        route_id,
        bool_or(status <> 'not_watched') AS watched,
        bool_or(status IN ('measured', 'canceled', 'skipped', 'no_data')) AS seen,
        bool_or(status = 'canceled') AS canceled
    FROM day WHERE service_day BETWEEN ? AND ?
    GROUP BY route_id, service_day, trip_id
)
SELECT
    route_id,
    count(*) FILTER (WHERE watched) AS trips,
    count(*) FILTER (WHERE watched AND seen) AS trips_seen,
    count(*) FILTER (WHERE canceled) AS trips_canceled
FROM trips GROUP BY route_id
"""

CLASS = (
    "CASE "
    + " ".join(f"WHEN delay < {edge} THEN {n}" for n, edge in enumerate(EDGES))
    + f" ELSE {len(EDGES)} END"
)

DELAYS = f"""
SELECT route_id, {CLASS} AS class, count(*)
FROM day WHERE service_day BETWEEN ? AND ? AND {COUNTED} AND status = 'measured'
GROUP BY ALL
"""

CELLS = f"""
SELECT route_id, direction_id, stop_id, day_type, hour, {METRICS}
FROM day WHERE service_day BETWEEN ? AND ? AND {COUNTED}
GROUP BY ALL
"""

ORDER = """
SELECT route_id, direction_id, stop_id, min(stop_sequence) AS position
FROM day WHERE service_day BETWEEN ? AND ?
GROUP BY ALL
ORDER BY route_id, direction_id NULLS FIRST, position, stop_id
"""


def summarize(data: Path, network: Network, now: int) -> Path | None:
    """Write the network's site files; None when it has no closed day yet."""
    files = sorted((data / "days" / network.id).glob("*/*.parquet"))
    if not files:
        return None

    with duckdb.connect() as db:
        db.execute("SET memory_limit = '512MB'")
        db.execute("SET threads = 1")
        listed = ", ".join(_quote(f) for f in files)
        db.execute(f"CREATE VIEW day AS SELECT * FROM read_parquet([{listed}])")
        first, last, days, schedule = _span(db)
        periods = {
            "30d": (max(first, last - timedelta(days=PERIOD - 1)), last),
            "all": (first, last),
        }
        lines: dict[str, dict[str, Any]] = {}
        for period, (start, end) in periods.items():
            _fill(db, lines, period, start, end)

    places = _places(data / network.id / "schedules" / schedule)
    colors = _colors(data / network.id / "schedules" / schedule)
    names = {stop_id: place.name for stop_id, place in places.items()}
    keys = _keys(sorted(lines))
    out = data / "site" / network.id
    (out / "lines").mkdir(parents=True, exist_ok=True)

    listing = []
    for route_id in sorted(lines, key=lambda r: (_natural(lines[r]["route"]), r)):
        line = lines[route_id]
        for period in line["periods"].values():
            for direction in period["directions"]:
                for stop in direction["stops"]:
                    stop["name"] = names.get(stop["stop_id"], "")

        _write(out / "lines" / f"{keys[route_id]}.json", line, compact=True)
        listing.append(
            {
                "route_id": route_id,
                "route": line["route"],
                "key": keys[route_id],
                **_paint(colors.get(route_id)),
                "periods": {p: v["line"] for p, v in line["periods"].items()},
            }
        )

    _write(out / "stops.json", _stops(lines, keys, places, colors), compact=True)

    for stale in set((out / "lines").glob("*.json")) - {
        out / "lines" / f"{k}.json" for k in keys.values()
    }:
        stale.unlink()

    summary = {
        "id": network.id,
        "name": network.name,
        "licence": network.licence,
        "source": network.source,
        "generated_at": datetime.fromtimestamp(now, UTC).isoformat(),
        "first_day": first.isoformat(),
        "last_day": last.isoformat(),
        "days": days,
        "method": {
            "early": EARLY,
            "late": LATE,
            "gap": GAP,
            "fresh": FRESH,
            "delay_edges": list(EDGES),
        },
        "periods": {
            p: {"from": s.isoformat(), "to": e.isoformat()} for p, (s, e) in periods.items()
        },
        "lines": listing,
    }
    path = out / "network.json"
    _write(path, summary, compact=False)

    return path


def index(data: Path, networks: list[Network]) -> Path | None:
    """Write data/site/networks.json with the networks that have figures; None if none."""
    listed = [
        {"id": n.id, "name": n.name, "place": n.place}
        for n in networks
        if (data / "site" / n.id / "network.json").is_file()
    ]
    if not listed:
        return None

    path = data / "site" / "networks.json"
    _write(path, {"networks": listed}, compact=False)

    return path


def _stops(
    lines: dict[str, dict[str, Any]],
    keys: dict[str, str],
    places: dict[str, Place],
    colors: dict[str, Colors],
) -> dict[str, Any]:
    """Where each stop is and which line, in which direction, stops there.

    Each direction is named after its last stop, the way the front of a bus is.
    A stop the schedule gives no position for cannot be found near anyone: it is
    left out and counted, so the gap shows instead of hiding.
    """
    served: dict[str, list[list[object]]] = {}
    directory: dict[str, Any] = {}
    for route_id in sorted(lines):
        key = keys[route_id]
        directions = []
        for direction in lines[route_id]["periods"]["all"]["directions"]:
            last = places.get(direction["stops"][-1]["stop_id"])
            directions.append(
                {"direction": direction["direction"], "to": last.name if last else ""}
            )
            for stop in direction["stops"]:
                served.setdefault(stop["stop_id"], []).append([key, direction["direction"]])

        directory[key] = {
            "route": lines[route_id]["route"],
            **_paint(colors.get(route_id)),
            "directions": directions,
        }

    listed = []
    for stop_id in sorted(served):
        place = places.get(stop_id)
        if place is None or place.lat is None or place.lon is None:
            continue

        listed.append(
            {
                "id": stop_id,
                "name": place.name,
                "lat": round(place.lat, 6),
                "lon": round(place.lon, 6),
                "serves": served[stop_id],
            }
        )

    return {"lines": directory, "stops": listed, "unplaced": len(served) - len(listed)}


def _span(db: duckdb.DuckDBPyConnection) -> tuple[date, date, int, str]:
    row = db.execute(
        "SELECT min(service_day), max(service_day), count(DISTINCT service_day), "
        "max_by(schedule, service_day) FROM day"
    ).fetchone()
    assert row is not None

    return row[0], row[1], int(row[2]), str(row[3])


def _fill(
    db: duckdb.DuckDBPyConnection,
    lines: dict[str, dict[str, Any]],
    period: str,
    start: date,
    end: date,
) -> None:
    def line(route_id: str) -> dict[str, Any]:
        found = lines.setdefault(route_id, {"route_id": route_id, "route": "", "periods": {}})
        figures: dict[str, Any] = found["periods"].setdefault(
            period,
            {
                "from": start.isoformat(),
                "to": end.isoformat(),
                "line": _empty(),
                "directions": [],
            },
        )

        return figures

    for route_id, route in db.execute(
        "SELECT route_id, max_by(route, service_day) FROM day "
        "WHERE service_day BETWEEN ? AND ? GROUP BY route_id",
        [start, end],
    ).fetchall():
        line(route_id)
        lines[route_id]["route"] = route

    for route_id, *values in db.execute(LINES, [start, end]).fetchall():
        line(route_id)["line"].update(zip(NAMES, values, strict=True))

    for route_id, trips, seen, canceled in db.execute(TRIPS, [start, end]).fetchall():
        line(route_id)["line"].update(trips=trips, trips_seen=seen, trips_canceled=canceled)

    for route_id, n, count in db.execute(DELAYS, [start, end]).fetchall():
        line(route_id)["line"]["delays"][n] = count

    stops: dict[tuple[str, int | None, str], dict[str, Any]] = {}
    for route_id, direction_id, stop_id, _ in db.execute(ORDER, [start, end]).fetchall():
        directions = line(route_id)["directions"]
        if not directions or directions[-1]["direction"] != direction_id:
            directions.append({"direction": direction_id, "stops": []})

        stop: dict[str, Any] = {"stop_id": stop_id, "cells": {}}
        directions[-1]["stops"].append(stop)
        stops[route_id, direction_id, stop_id] = stop

    for route_id, direction_id, stop_id, kind, hour, *values in db.execute(
        CELLS, [start, end]
    ).fetchall():
        cells = stops[route_id, direction_id, stop_id]["cells"].setdefault(kind, {})
        cells[str(hour)] = dict(zip(NAMES, values, strict=True))


def _empty() -> dict[str, Any]:
    figures: dict[str, Any] = dict.fromkeys(NAMES, 0)
    figures["median_delay"] = None
    figures.update(trips=0, trips_seen=0, trips_canceled=0, delays=[0] * (len(EDGES) + 1))

    return figures


def _keys(route_ids: list[str]) -> dict[str, str]:
    """A file name per line, readable where the route id allows and never shared."""
    keys: dict[str, str] = {}
    taken: set[str] = set()
    for route_id in route_ids:
        key = re.sub(r"[^A-Za-z0-9_-]+", "-", route_id).strip("-") or "line"
        if key in taken:
            key += "-" + hashlib.sha256(route_id.encode()).hexdigest()[:6]

        keys[route_id] = key
        taken.add(key)

    return keys


def _natural(text: str) -> list[object]:
    # Line 2 before line 10, the way people number them.
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", text)]


def _paint(colors: Colors | None) -> dict[str, str | None]:
    if colors is None:
        return {"color": None, "text_color": None}

    return {"color": colors.background, "text_color": colors.text}


def _colors(path: Path) -> dict[str, Colors]:
    try:
        return route_colors(path)
    except (ScheduleError, OSError) as error:
        log.warning("no line colours from %s: %s", path, error)
        return {}


def _places(path: Path) -> dict[str, Place]:
    try:
        return stop_places(path)
    except (ScheduleError, OSError) as error:
        log.warning("no stops from %s: %s", path, error)
        return {}


def _write(path: Path, content: object, compact: bool) -> None:
    text = json.dumps(
        content,
        ensure_ascii=False,
        indent=None if compact else 2,
        separators=(",", ":") if compact else None,
    )
    temporary = path.with_suffix(".tmp")
    temporary.write_text(text + "\n", encoding="utf-8")
    os.replace(temporary, path)


def _quote(path: Path) -> str:
    return "'" + path.as_posix().replace("'", "''") + "'"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.summary",
        description="Write the site's figures from data/days to data/site.",
    )
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--network", action="append", choices=[n.id for n in NETWORKS])
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    chosen = [n for n in NETWORKS if not args.network or n.id in args.network]
    for network in chosen:
        path = summarize(args.data, network, int(time.time()))
        log.info("%s: %s", network.id, path or "no closed day yet")

    index(args.data, list(NETWORKS))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
