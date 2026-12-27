"""Keep a separate record for each boarding point and direction."""

import re
from collections import Counter
from pathlib import Path
from typing import Any

from .lyon_geo import DISTRICTS, LYON, Boundaries, geography
from .lyon_sources import features


def serving(value: str) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for token in value.split(","):
        code, sep, direction = token.partition(":")
        if not sep or not re.fullmatch("[A-Za-z0-9]+", code) or direction not in ("A", "R"):
            raise ValueError(f"Unknown TCL service {token}")
        result.setdefault(code, []).append(direction)
    return result


def stop(feature: dict[str, Any], towns: Boundaries, districts: Boundaries) -> dict[str, Any]:
    p = feature["properties"]
    x, y = feature["geometry"]["coordinates"]
    if not (3 < x < 6 and 45 < y < 47):
        raise ValueError("Invalid TCL coordinates")
    reported = p["insee"]
    located = towns.locate(x, y)
    city = LYON if reported in DISTRICTS else reported or located
    if not city:
        raise ValueError(f"Unresolved stop {p['id']}")
    district = None
    if city == LYON:
        district = reported if reported in DISTRICTS else districts.locate(x, y)
    return {
        "id": p["id"],
        "name": p["nom"],
        "city": city,
        "district": district,
        "source": "boundary"
        if not reported
        else "conflict"
        if located and located != city
        else "tcl",
        "x": x,
        "y": y,
        "pmr": p.get("pmr"),
        "lift": p.get("ascenseur"),
        "escalator": p.get("escalator"),
        "services": serving(p["desserte"]),
    }


def inventory(root: Path) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
    towns, districts, places = geography(root)
    rows = features(root / "stops.json")
    days = {row["properties"]["last_update"][:10] for row in rows}
    points = [stop(row, towns, districts) for row in rows]
    if len(days) != 1 or len({p["id"] for p in points}) != len(points):
        raise ValueError("Mixed dates or duplicate stop ids")
    used = Counter(p["city"] for p in points)
    return (
        days.pop(),
        points,
        {code: {**places[code], "count": count} for code, count in used.items()},
    )
