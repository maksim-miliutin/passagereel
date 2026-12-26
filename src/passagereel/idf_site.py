"""Publish an IDFM directory and a rolling year of SNCF reports."""

import argparse
import csv
import json
import logging
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from passagereel.idf import STOPS, City, Route, check_coverage, communes, group, inventory
from passagereel.web import FETCH_ERRORS, download

SNCF = (
    "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/"
    "ponctualite-mensuelle-transilien/exports/csv"
)
SERVICES = {"RapidTransit": "RER", "LocalTrain": "Transilien"}
Rates = dict[tuple[str, str], float]


def reports(path: Path) -> dict[str, Rates]:
    data: dict[str, Rates] = {}
    for row in inventory(path, {"date", "service", "ligne", "taux_de_ponctualite"}):
        month = row["date"]
        if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month):
            raise ValueError("Invalid reporting month")
        key = (row["service"], row["ligne"])
        value = row["taux_de_ponctualite"]
        if not value or key[0] not in SERVICES.values():
            continue
        rate = float(value.replace(",", "."))
        if not 0 <= rate <= 100:
            raise ValueError("Invalid passenger punctuality")
        rates = data.setdefault(month, {})
        if key in rates and rates[key] != rate:
            raise ValueError("Conflicting passenger punctuality")
        rates[key] = rate
    if not data:
        raise ValueError("Empty SNCF release")
    return data


def history(data: dict[str, Rates]) -> dict[str, object]:
    year, month = map(int, max(data).split("-"))
    end = year * 12 + month - 1
    months = [f"{i // 12:04d}-{i % 12 + 1:02d}" for i in range(end - 11, end + 1)]
    if not all(m in data for m in months):
        raise ValueError("Incomplete SNCF export")
    lines = []
    for service, number in sorted({key for m in months for key in data[m]}):
        values = [data[m].get((service, number)) for m in months]
        lines.append({"service": service, "number": number, "rates": values})
    return {"months": months, "lines": lines}


def line_data(key: str, route: Route, rates: Rates) -> dict[str, object]:
    # The number alone is ambiguous. Only match the corresponding rail service.
    service = SERVICES.get(route.mode, "")
    return {
        "id": key,
        "number": route.number,
        "mode": route.mode,
        "operator": route.operator,
        "rate": rates.get((service, route.number)),
        "stops": sorted(set(route.stops.values())),
    }


def write(path: Path, value: object) -> None:
    path.write_text(
        json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def publish(cities: dict[str, City], month: str, rates: Rates, target: Path, stamp: str) -> None:
    check_coverage(cities)
    areas: dict[str, dict[str, list[dict[str, object]]]] = {}
    listing = []
    measured: set[str] = set()
    for code, city in sorted(cities.items()):
        lines = [line_data(k, v, rates) for k, v in sorted(city.routes.items())]
        areas.setdefault(code[:2], {})[code] = lines
        measured.update(str(line["id"]) for line in lines if line["rate"] is not None)
        listing.append(
            {
                "code": code,
                "name": city.name,
                "metro": city.metropolis,
                "urban": city.urban,
                "count": len(lines),
            }
        )
    if len(measured) < 10:
        raise ValueError("Too few matching SNCF lines")
    target.mkdir(parents=True, exist_ok=True)
    for dept, area in areas.items():
        write(target / f"{dept}.json", {"month": month, "cities": area})
    write(
        target / "index.json",
        {
            "updated": stamp,
            "month": month,
            "cities": listing,
            "routes": len({k for city in cities.values() for k in city.routes}),
            "measured": len(measured),
        },
    )


def build(stops: Path, rail: Path, target: Path) -> None:
    cities = communes()
    group(stops, cities)
    data = reports(rail)
    series = history(data)
    month = max(data)
    publish(cities, month, data[month], target, datetime.now(UTC).date().isoformat())
    write(target / "history.json", series)


def refresh(target: Path, fallback: bool) -> None:
    with TemporaryDirectory() as folder:
        root = Path(folder)
        output = root / "published"
        try:
            for name, url in [("lines", STOPS), ("sncf", SNCF)]:
                download(url, root / name, timeout=45, deadline=120)
            build(root / "lines", root / "sncf", output)
            if (target / "index.json").exists():
                previous = json.loads((target / "index.json").read_text("utf-8"))
                incoming = json.loads((output / "index.json").read_text("utf-8"))
                if incoming["month"] < previous["month"]:
                    raise ValueError("Older SNCF release")
        except (*FETCH_ERRORS, ValueError, KeyError, csv.Error) as exc:
            if not fallback or not (target / "index.json").is_file():
                raise
            logging.warning("Using bundled IDFM data (%s)", type(exc).__name__)
            return
        shutil.copytree(output, target, dirs_exist_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    parser.add_argument("--fallback", action="store_true")
    args = parser.parse_args()
    refresh(args.target, args.fallback)
