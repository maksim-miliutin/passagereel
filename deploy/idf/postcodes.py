"""Build the lookup from the French geographic API's regional export."""

import csv
import json
import re
import sys
from pathlib import Path

SOURCE = "https://geo.api.gouv.fr/communes?codeRegion=11&fields=code,nom,codesPostaux"


def build(source: Path) -> dict[str, list[str]]:
    with Path("deploy/idf/communes.csv").open(encoding="utf-8-sig") as stream:
        known = {row["code"] for row in csv.DictReader(stream)}
    result: dict[str, list[str]] = {}
    seen: set[str] = set()
    for city in json.loads(source.read_text("utf-8")):
        code = city["code"]
        if code in seen or not city["codesPostaux"]:
            raise ValueError(f"Duplicate or empty commune {code}")
        seen.add(code)
        for postal in sorted(set(city["codesPostaux"])):
            if not re.fullmatch("[0-9]{5}", postal):
                raise ValueError(f"Invalid postal code {postal}")
            result.setdefault(postal, []).append(code)
    if seen != known:
        raise ValueError("Check the INSEE registry before updating the index")
    return {key: sorted(result[key]) for key in sorted(result)}


if __name__ == "__main__":
    index = build(Path(sys.argv[1]))
    Path("site/src/postcodes.json").write_text(
        json.dumps(index, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
