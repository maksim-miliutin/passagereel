"""One commercial label can have many routes, branches and diversions."""

import re
from pathlib import Path
from typing import Any

from .lyon_sources import LINES, features

MODES = {
    "MET": "Métro",
    "TRA": "Tramway",
    "FUN": "Funiculaire",
    "BUS": "Bus",
    "BAT": "Navette fluviale",
}


def routes(root: Path, day: str) -> dict[str, list[dict[str, Any]]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for name in LINES:
        for row in features(root / f"{name}.json"):
            p = row["properties"]
            if p["last_update"][:10] != day:
                raise ValueError(f"Different service day in {name}")
            groups.setdefault(p["ligne"], []).append(row)
    return groups


def line(code: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    if not rows:
        return {"code": code, "mode": "Autre", "color": "#0b3a75", "ends": []}
    variants = [row["properties"] for row in rows]
    first = next((v for v in variants if v["type_trace"] == "NOM"), variants[0])
    mode = MODES[first["famille_transport"]]
    if mode == "Bus" and (code.startswith("JD") or first["nom_type_ligne"] == "Scolaire"):
        mode = "Transport scolaire"
    color = first["couleur_hex"]
    if not re.fullmatch("#[0-9A-Fa-f]{6}", color):
        raise ValueError(f"Invalid route color for {code}")
    ends = sorted({v["nom_destination"].rstrip(".") for v in variants if v["nom_destination"]})
    return {"code": code, "mode": mode, "color": color, "ends": ends}
