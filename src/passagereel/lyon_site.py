"""Generate a complete Lyon snapshot before replacing any published files."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from .lyon_lines import line, routes
from .lyon_sources import download
from .lyon_stops import inventory


def write(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def publish(root: Path, target: Path) -> None:
    day, points, places = inventory(root)
    groups = routes(root, day)
    codes = sorted({code for p in points for code in p["services"]})
    lines = [line(code, groups.get(code, [])) for code in codes]
    if len(points) < 5000 or len(places) < 100 or not {"A", "B", "C", "D"} <= set(codes):
        raise ValueError("Incomplete TCL coverage")
    print(day, len(points), "points", len(places), "communes", len(lines), "lines")
    write(target / "index.json", {"day": day, "cities": list(places.values()), "lines": lines})
    write(target / "stops.json", {"day": day, "points": points})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, help="Use a complete local set of GeoJSON files")
    parser.add_argument("--target", type=Path, default=Path("site/public/lyon"))
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        root = args.source or Path(temp)
        if not args.source:
            download(root)
        publish(root, args.target)


if __name__ == "__main__":
    main()
