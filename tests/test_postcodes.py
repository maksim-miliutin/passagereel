import json
from pathlib import Path

from passagereel.idf import communes


def test_postal_index_covers_all_communes() -> None:
    index = json.loads(Path("site/src/postcodes.json").read_text("utf-8"))
    assert {code for codes in index.values() for code in codes} == set(communes())
    assert index["77210"] == ["77014", "77442"]
    assert index["75116"] == ["75056"]
    assert index["93380"] == ["93066"]
