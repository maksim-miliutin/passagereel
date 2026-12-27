"""Keep a separate record for each boarding point and direction."""

import re
from typing import Any

from .lyon_geo import DISTRICTS, LYON, Boundaries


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
        "services": serving(p["desserte"]),
    }
