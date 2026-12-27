from pathlib import Path
from typing import Any

import pytest

from passagereel.lyon_geo import Boundaries
from passagereel.lyon_sources import features
from passagereel.lyon_stops import serving, stop


def test_keep_both_directions() -> None:
    assert serving("C13:R,A:A,A:R") == {"C13": ["R"], "A": ["A", "R"]}
    with pytest.raises(ValueError):
        serving("T1:")


def test_fill_only_missing_communes() -> None:
    bounds = Boundaries()
    bounds.add(
        "69266",
        {
            "type": "Polygon",
            "coordinates": [[[4.8, 45.7], [4.9, 45.7], [4.9, 45.8], [4.8, 45.8], [4.8, 45.7]]],
        },
    )
    p: dict[str, Any] = {"id": 1, "insee": None, "nom": "Test", "desserte": "A:A"}
    row = {"properties": p, "geometry": {"coordinates": [4.85, 45.75]}}
    assert stop(row, bounds, bounds)["city"] == "69266"
    p["insee"] = "69381"
    p.update(pmr=True, ascenseur=False, escalator=None)
    result = stop(row, bounds, bounds)
    assert (result["pmr"], result["lift"], result["escalator"]) == (True, False, None)
    assert (result["city"], result["district"], result["source"]) == ("69123", "69381", "conflict")


def test_reject_partial_wfs_layer(tmp_path: Path) -> None:
    path = tmp_path / "stops.json"
    path.write_text('{"numberMatched":2,"features":[{}]}', encoding="utf-8")
    with pytest.raises(ValueError, match="Incomplete"):
        features(path)
