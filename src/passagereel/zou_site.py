"""Generate ZOU figures and install them alongside the other Pages networks."""

import argparse
import json
import shutil
import time
from datetime import datetime, timedelta
from pathlib import Path

from passagereel.networks import network
from passagereel.schedule import load
from passagereel.summary import summarize
from passagereel.web import download
from passagereel.zou import PARIS, ZOU, build


def generate(database: Path, history: Path, now: int) -> None:
    zou = network(ZOU)
    today = datetime.fromtimestamp(now, PARIS).date()
    yesterday = today - timedelta(days=1)
    history.mkdir(parents=True, exist_ok=True)
    current = history / f"{today}.zip"
    previous = history / f"{yesterday}.zip"
    if not current.exists():
        download(zou.schedule, current)
    load(current, now, now)
    timetable = previous if previous.exists() else current
    print("ZOU timetable:", timetable.name, "for", yesterday)
    build(database, timetable, history, yesterday, now)
    if not summarize(history, zou, now):
        raise ValueError("No ZOU figures generated")
    for path in history.glob("????-??-??.zip"):
        if path not in (current, previous):
            path.unlink()


def install(source: Path, public: Path) -> None:
    folder = source / ZOU
    report = json.loads((folder / "network.json").read_text("utf-8"))
    if report["id"] != ZOU or not report["lines"]:
        raise ValueError("Expected ZOU line figures")
    for line in report["lines"]:
        key = line["key"]
        if Path(key).name != key or not (folder / "lines" / f"{key}.json").is_file():
            raise ValueError("Missing ZOU line")
    if not (folder / "stops.json").is_file():
        raise ValueError("Missing ZOU stops")
    index = public / "networks.json"
    listing = json.loads(index.read_text("utf-8")) if index.exists() else {"networks": []}
    existing = [item for item in listing["networks"] if item["id"] != ZOU]
    zou = network(ZOU)
    existing.append(
        {"id": ZOU, "name": zou.name, "place": zou.place, "last_day": report["last_day"]}
    )
    target = public / ZOU
    if target.exists():
        shutil.rmtree(target)
    for path in folder.rglob("*.json"):
        output = target / path.relative_to(folder)
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, output)
    listing["networks"] = existing
    index.write_text(json.dumps(listing, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["generate", "install"])
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.command == "generate":
        generate(args.source, args.destination, int(time.time()))
    else:
        install(args.source, args.destination)
