import json
from pathlib import Path

import pytest

from passagereel import idf_site
from passagereel.idf import Route
from passagereel.idf_site import line_data, monthly, refresh


def rates(tmp_path: Path, body: str) -> Path:
    path = tmp_path / "rail.csv"
    path.write_text("date;service;ligne;taux_de_ponctualite\n" + body, encoding="utf-8-sig")
    return path


def test_do_not_mix_months_modes_or_missing_rates(tmp_path: Path) -> None:
    month, values = monthly(
        rates(tmp_path, "2026-11;RER;A;86,422\n2026-10;RER;A;89\n2026-10;RER;B;88\n")
    )
    assert month == "2026-11"
    assert line_data("1", Route("A", "RapidTransit", "RATP"), values)["rate"] == 86.422
    for mode, number in [("Bus", "A"), ("LocalTrain", "A"), ("RapidTransit", "B")]:
        assert line_data("2", Route(number, mode, "X"), values)["rate"] is None


@pytest.mark.parametrize("value", ["nan", "-1", "101", "oops"])
def test_bad_rate_is_rejected(tmp_path: Path, value: str) -> None:
    with pytest.raises(ValueError):
        monthly(rates(tmp_path, f"2026-11;RER;A;{value}\n"))


def test_network_outage_preserves_snapshot(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(*args: object, **kwargs: object) -> None:
        raise TimeoutError

    monkeypatch.setattr(idf_site, "download", fail)
    with pytest.raises(TimeoutError):
        refresh(tmp_path, True)
    index = tmp_path / "index.json"
    index.write_text('{"month":"2026-11"}', encoding="utf-8")
    refresh(tmp_path, True)
    assert json.loads(index.read_text("utf-8")) == {"month": "2026-11"}
    with pytest.raises(TimeoutError):
        refresh(tmp_path, False)


def test_bundled_departments_match_the_index() -> None:
    root = Path("site/public/ile-de-france")
    index = json.loads((root / "index.json").read_text("utf-8"))
    seen = set()
    measured = set()
    for path in root.glob("??.json"):
        area = json.loads(path.read_text("utf-8"))
        assert area["month"] == index["month"]
        for code, lines in area["cities"].items():
            assert code.startswith(path.stem)
            seen.add((code, len(lines)))
            assert len({line["id"] for line in lines}) == len(lines)
            for line in lines:
                assert line["stops"]
                if line["rate"] is not None:
                    assert line["mode"] in ("RapidTransit", "LocalTrain")
                    assert 0 <= line["rate"] <= 100
                    measured.add(line["id"])
    assert seen == {(city["code"], city["count"]) for city in index["cities"]}
    assert len(measured) == index["measured"]
