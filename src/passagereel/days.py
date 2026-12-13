"""Closed days written to Parquet: one file per network and service day.

    python -m passagereel.days --data data

Run it once a night. A day is closed only once its last trip is over; its rows then
leave the live store for good, so the file is the only copy that remains.
"""

import argparse
import csv
import logging
import os
import time
from datetime import UTC, date, datetime
from datetime import time as clock_time
from pathlib import Path

import duckdb

from passagereel.close import Row, close, finished
from passagereel.networks import NETWORKS
from passagereel.schedule import ScheduleError, load
from passagereel.store import Store

log = logging.getLogger("passagereel.days")

# Parquet column types, in the order of Row's fields.
TYPES = {
    "network": "VARCHAR",
    "service_day": "DATE",
    "day_type": "VARCHAR",
    "trip_id": "VARCHAR",
    "route_id": "VARCHAR",
    "route": "VARCHAR",
    "direction_id": "TINYINT",
    "stop_id": "VARCHAR",
    "stop_sequence": "INTEGER",
    "scheduled": "BIGINT",
    "hour": "TINYINT",
    "reported": "BIGINT",
    "delay": "INTEGER",
    "status": "VARCHAR",
    "vehicle": "BOOLEAN",
    "received_at": "BIGINT",
    "ahead": "BIGINT",
    "ahead_at": "BIGINT",
    "behind": "BIGINT",
    "behind_at": "BIGINT",
    "side": "VARCHAR",
    "schedule": "VARCHAR",
}

NULL = r"\N"

# Polls are kept this long before the oldest open day, which still needs them.
KEEP_POLLS = 2 * 86400


def day_path(data: Path, network: str, day: date) -> Path:
    return data / "days" / network / str(day.year) / f"{day.isoformat()}.parquet"


def write_day(rows: list[Row], path: Path) -> None:
    """Write a day's rows to a Parquet file, which appears whole or not at all."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = path.with_suffix(".csv.tmp")
    out = path.with_suffix(".parquet.tmp")
    # DuckDB takes a CSV file in well under a second; the same rows handed over one
    # insert at a time take minutes.
    with text.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(TYPES)
        for row in rows:
            writer.writerow([_cell(getattr(row, name)) for name in TYPES])

    columns = ", ".join(f"'{name}': '{kind}'" for name, kind in TYPES.items())
    try:
        with duckdb.connect() as db:
            db.execute("SET memory_limit = '256MB'")
            db.execute("SET threads = 1")
            db.execute(
                f"COPY (SELECT * FROM read_csv({_quote(text)}, header = true, "
                f"nullstr = '{NULL}', columns = {{{columns}}})) "
                f"TO {_quote(out)} (FORMAT parquet, COMPRESSION zstd)"
            )

        os.replace(out, path)
    finally:
        text.unlink(missing_ok=True)
        out.unlink(missing_ok=True)


def close_finished(data: Path, store: Store, networks: list[str], now: int) -> list[Path]:
    """Write every open day whose trips are all over; returns the files written."""
    written: list[Path] = []
    for network in networks:
        for day in store.open_days(network):
            file = store.schedule_for(network, day)
            assert file is not None
            noon = _noon(day)
            try:
                schedule = load(data / network / "schedules" / file, noon, noon)
            except (ScheduleError, OSError) as error:
                log.error("%s %s: schedule %s unreadable: %s", network, day, file, error)
                continue

            if not finished(schedule, day, now):
                continue

            closed = close(schedule, store, network, day, file)
            target = day_path(data, network, day)
            write_day(closed.rows, target)
            store.forget(network, day, now)
            written.append(target)
            log.info(
                "%s %s: %d stops written, %d feed trips not in the schedule",
                network,
                day,
                len(closed.rows),
                closed.added,
            )

        oldest = min(store.open_days(network), default=None)
        keep_from = (_noon(oldest) if oldest else now) - KEEP_POLLS
        store.forget_polls(network, keep_from)

    return written


def _cell(value: object) -> object:
    return NULL if value is None else value


def _quote(path: Path) -> str:
    return "'" + path.as_posix().replace("'", "''") + "'"


def _noon(day: date) -> int:
    return int(datetime.combine(day, clock_time(12), tzinfo=UTC).timestamp())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.days",
        description="Write every finished day of the live store to data/days.",
    )
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--network", action="append", choices=[n.id for n in NETWORKS])
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    store = Store(args.data / "live.sqlite")
    try:
        chosen = args.network or [n.id for n in NETWORKS]
        written = close_finished(args.data, store, chosen, int(time.time()))
    finally:
        store.close()

    log.info("%d days written", len(written))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
