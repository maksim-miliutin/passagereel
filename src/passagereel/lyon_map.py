"""Publish route parts separately so unrelated branches are never connected."""

import json
from pathlib import Path
from typing import Any

from .lyon_geo import DEPARTMENTS, DISTRICTS, LYON

type PathPart = list[tuple[float, float]]


def path_part(coords: list[list[float]]) -> PathPart:
    part: PathPart = []
    for x, y in coords:
        if not (3 < x < 6 and 45 < y < 47):
            raise ValueError("Invalid Lyon trace")
        pair = (round(x, 5), round(y, 5))
        if not part or part[-1] != pair:
            part.append(pair)
    return part


def traces(rows: list[dict[str, Any]]) -> list[PathPart]:
    parts = []
    for row in rows:
        geom = row["geometry"]
        match geom["type"]:
            case "LineString":
                segments = [geom["coordinates"]]
            case "MultiLineString":
                segments = geom["coordinates"]
            case _:
                raise ValueError("Invalid TCL geometry")
        for segment in segments:
            path = path_part(segment)
            if len(path) > 1:
                parts.append(path)
    return parts


def borders(root: Path, used: set[str]) -> dict[str, list[PathPart]]:
    result = {}
    for name in (*DEPARTMENTS, *DISTRICTS):
        data = json.loads((root / f"{name}.json").read_text("utf-8"))
        for item in data.get("features", [data]):
            code = item["properties"]["code"]
            if code not in used and not (code in DISTRICTS and LYON in used):
                continue
            geom = item["geometry"]
            polys = geom["coordinates"]
            if geom["type"] == "Polygon":
                polys = [polys]
            result[code] = [path_part(poly[0]) for poly in polys]
    return result
