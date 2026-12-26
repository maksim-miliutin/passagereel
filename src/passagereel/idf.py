"""Group the official IDFM stop inventory by commune and stable line identifier."""

import csv
import re
from dataclasses import dataclass, field
from pathlib import Path

DEPARTMENTS = {"75", "77", "78", "91", "92", "93", "94", "95"}
REGISTRY = Path("deploy/idf/communes.csv")
STOPS = "https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/arrets-lignes/exports/csv"


@dataclass
class Route:
    number: str
    mode: str
    operator: str
    stops: dict[str, str] = field(default_factory=dict)


@dataclass
class City:
    name: str
    metropolis: bool
    urban: bool
    routes: dict[str, Route] = field(default_factory=dict)


def inventory(path: Path, fields: set[str]) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, delimiter=";")
        if not fields.issubset(reader.fieldnames or []):
            raise ValueError(f"Unexpected columns in {path.name}")
        return list(reader)


def communes(path: Path = REGISTRY) -> dict[str, City]:
    cities = {}
    with path.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            code = row["code"]
            if not re.fullmatch(r"[0-9]{5}", code) or code[:2] not in DEPARTMENTS or code in cities:
                raise ValueError(f"Invalid or duplicate INSEE code {code}")
            if row["metropolis"] not in ("0", "1") or row["urban"] not in ("0", "1"):
                raise ValueError("Invalid geography")
            cities[code] = City(row["name"], row["metropolis"] == "1", row["urban"] == "1")
    return cities


def group(path: Path, cities: dict[str, City]) -> None:
    fields = {"code_insee", "id", "shortname", "mode", "operatorname", "stop_id", "stop_name"}
    for row in inventory(path, fields):
        if not all(row.get(k) and row[k].strip() for k in fields):
            raise ValueError("Incomplete stop association")
        code = row["code_insee"]
        if code[:2] not in DEPARTMENTS:
            continue
        if code not in cities:
            raise ValueError(f"Unregistered commune {code}")
        line = row["id"]
        routes = cities[code].routes
        attrs = (row["shortname"], row["mode"], row["operatorname"])
        route = routes.setdefault(line, Route(*attrs))
        if (route.number, route.mode, route.operator) != attrs:
            raise ValueError(f"Inconsistent line {line}")
        route.stops[row["stop_id"]] = row["stop_name"]


def check_coverage(cities: dict[str, City]) -> None:
    # Do not publish a truncated API response over the complete reference files.
    urban = [city for city in cities.values() if city.urban]
    metro = [city for city in cities.values() if city.metropolis]
    if (
        len(urban) != 406
        or len(metro) != 130
        or not cities["75056"].metropolis
        or not all(city.routes for city in urban + metro)
        or sum(bool(city.routes) for city in cities.values()) < 1200
        or len(cities["75056"].routes) < 100
        or len({key for city in cities.values() for key in city.routes}) < 1700
    ):
        raise ValueError("Incomplete IDFM coverage")
