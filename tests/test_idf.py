from pathlib import Path

import pytest

from passagereel.idf import check_coverage, communes, group

HEADER = "code_insee;id;shortname;mode;operatorname;stop_id;stop_name\n"


def test_nested_areas_have_different_boundaries() -> None:
    cities = communes()
    assert len(cities) == 1266
    assert sum(c.metropolis for c in cities.values()) == 130
    assert sum(c.urban for c in cities.values()) == 406
    assert cities["75056"].name == "Paris"
    assert cities["93066"].metropolis
    assert cities["78646"].urban and not cities["78646"].metropolis
    assert not cities["77333"].urban
    with pytest.raises(ValueError, match="coverage"):
        check_coverage(cities)


def test_same_number_and_stop_name_do_not_merge_lines_or_cities(tmp_path: Path) -> None:
    p = tmp_path / "inventory.csv"
    a = "75056;one;1;Metro;RATP;A;Gare\n"
    p.write_text(
        HEADER + a + a + "75056;two;1;Bus;Other;B;Gare\n93066;two;1;Bus;Other;C;Gare\n"
        "60000;two;1;Bus;Other;D;Gare\n",
        encoding="utf-8-sig",
    )
    cities = communes()
    group(p, cities)
    assert set(cities["75056"].routes) == {"one", "two"}
    assert cities["75056"].routes["one"].stops == {"A": "Gare"}
    assert cities["93066"].routes["two"].stops == {"C": "Gare"}
    assert "60000" not in cities


@pytest.mark.parametrize(
    "data", ["error page", HEADER + "75056;bad", HEADER + "75999;one;1;Bus;RATP;A;Gare"]
)
def test_invalid_inventory_is_not_silently_accepted(tmp_path: Path, data: str) -> None:
    p = tmp_path / "bad.csv"
    p.write_text(data, encoding="utf-8")
    with pytest.raises(ValueError):
        group(p, communes())
