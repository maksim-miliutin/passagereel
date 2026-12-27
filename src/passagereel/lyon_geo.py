"""Resolve TCL points against French commune and municipal district boundaries."""

import itertools
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

type Point = tuple[float, float]
type Polygon = list[list[Point]]
DEPARTMENTS = ("01", "38", "42", "69", "71")
DISTRICTS = tuple(str(i) for i in range(69381, 69390))
LYON = "69123"


def inside(x: float, y: float, polygon: Polygon) -> bool:
    # Even-odd fill also excludes holes, regardless of winding order.
    result = False
    for ring in polygon:
        for (a, b), (c, d) in itertools.pairwise(ring):
            if (b > y) != (d > y) and x < a + (y - b) * (c - a) / (d - b):
                result = not result
    return result


class Boundaries:
    def __init__(self) -> None:
        self.cells: dict[tuple[int, int], list[tuple[str, Polygon]]] = defaultdict(list)

    def add(self, code: str, geometry: dict[str, Any]) -> None:
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        elif geometry["type"] != "MultiPolygon":
            raise ValueError("Expected administrative polygons")
        for polygon in polygons:
            xs, ys = zip(*polygon[0], strict=True)
            for i in range(int(min(xs) * 100), int(max(xs) * 100) + 1):
                for j in range(int(min(ys) * 100), int(max(ys) * 100) + 1):
                    self.cells[i, j].append((code, polygon))

    def locate(self, x: float, y: float) -> str | None:
        candidates = self.cells.get((int(x * 100), int(y * 100)), [])
        hits = {code for code, shape in candidates if inside(x, y, shape)}
        return hits.pop() if len(hits) == 1 else None


def geography(root: Path) -> tuple[Boundaries, Boundaries, dict[str, Any]]:
    def read(name: str) -> Any:
        return json.loads((root / f"{name}.json").read_text("utf-8"))

    metro = {p["code"] for p in read("metro")}
    towns, districts = Boundaries(), Boundaries()
    places = {}
    for dept in DEPARTMENTS:
        for feature in read(dept)["features"]:
            p = feature["properties"]
            code = p["code"]
            towns.add(code, feature["geometry"])
            places[code] = {
                "code": code,
                "name": p["nom"],
                "metro": code in metro,
                "postal": p["codesPostaux"],
            }
    if LYON not in metro or not metro <= places.keys():
        raise ValueError("Incomplete Métropole de Lyon registry")
    for code in DISTRICTS:
        feature = read(code)
        if feature["properties"]["code"] != code:
            raise ValueError("Unexpected Lyon district")
        districts.add(code, feature["geometry"])
    return towns, districts, places
