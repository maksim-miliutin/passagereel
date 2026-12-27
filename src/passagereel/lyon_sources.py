"""Public sources only. No account or real-time credentials are required."""

import json
import time
from pathlib import Path
from typing import Any
from urllib.request import urlopen

from .lyon_geo import DEPARTMENTS, DISTRICTS

GEO = "https://geo.api.gouv.fr"
SOURCES = {
    "metro": f"{GEO}/epcis/200046977/communes?fields=code,nom",
    **{
        d: (
            f"{GEO}/departements/{d}/communes?format=geojson&geometry=contour"
            "&fields=code,nom,codesPostaux"
        )
        for d in DEPARTMENTS
    },
    **{
        c: f"{GEO}/communes/{c}?format=geojson&geometry=contour&type=arrondissement-municipal"
        for c in DISTRICTS
    },
}


def download(root: Path) -> None:
    root.mkdir(exist_ok=True, parents=True)
    for name, url in SOURCES.items():
        for attempt in range(3):
            try:
                with urlopen(url, timeout=45) as response:
                    data = response.read(40_000_001)
                if len(data) > 40_000_000 or not data.lstrip().startswith((b"{", b"[")):
                    raise ValueError(f"Unexpected response for {name}")
                (root / f"{name}.json").write_bytes(data)
                break
            except OSError:
                if attempt == 2:
                    raise
                time.sleep(2**attempt)


def layer(name: str) -> str:
    return (
        "https://data.grandlyon.com/geoserver/sytral/ows?service=WFS&version=2.0.0"
        f"&request=GetFeature&typeNames=sytral:tcl_sytral.{name}"
        "&outputFormat=application%2Fjson&srsName=EPSG:4326"
    )


SOURCES["stops"] = layer("tclarret")


def features(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text("utf-8"))
    rows: list[dict[str, Any]] = data["features"]
    if not rows or len(rows) != int(data["numberMatched"]):
        raise ValueError(f"Incomplete layer {path.name}")
    return rows


LINES = ("tcllignebus_2_0_0", "tcllignemf_2_0_0", "tcllignetram_2_0_0", "tcllignefluv")
SOURCES.update({name: layer(name) for name in LINES})
