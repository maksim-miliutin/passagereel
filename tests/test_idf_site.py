import json
from pathlib import Path

import pytest

from passagereel import idf_site
from passagereel.idf import Route
from passagereel.idf_site import history, line_data, refresh, reports


def rates(tmp_path: Path, body: str) -> Path:
    path = tmp_path / "rail.csv"
    path.write_text("date;service;ligne;taux_de_ponctualite\n" + body, encoding="utf-8-sig")
    return path


def test_do_not_mix_months_modes_or_missing_rates(tmp_path: Path) -> None:
    data = reports(rates(tmp_path, "2026-11;RER;A;86,422\n2026-10;RER;A;89\n2026-10;RER;B;88\n"))
    month = max(data)
    values = data[month]
    assert month == "2026-11"
    assert line_data("1", Route("A", "RapidTransit", "RATP"), values)["rate"] == 86.422
    for mode, number in [("Bus", "A"), ("LocalTrain", "A"), ("RapidTransit", "B")]:
        assert line_data("2", Route(number, mode, "X"), values)["rate"] is None


@pytest.mark.parametrize("value", ["nan", "-1", "101", "oops"])
def test_bad_rate_is_rejected(tmp_path: Path, value: str) -> None:
    with pytest.raises(ValueError):
        reports(rates(tmp_path, f"2026-11;RER;A;{value}\n"))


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


def test_calendar_window_preserves_zero_gaps_and_service_identity(tmp_path: Path) -> None:
    body = "".join(f"2026-{m:02};RER;D;{m}\n" for m in range(1, 12))
    body += "2025-11;RER;D;90\n2025-12;RER;D;0\n2026-02;Transilien;D;93\n"
    data = reports(rates(tmp_path, body))
    result = history(data)
    assert result["months"] == ["2025-12", *[f"2026-{m:02}" for m in range(1, 12)]]
    assert result["lines"] == [
        {"service": "RER", "number": "D", "rates": list(range(12))},
        {"service": "Transilien", "number": "D", "rates": [None, None, 93] + [None] * 9},
    ]
    del data["2026-06"]
    with pytest.raises(ValueError, match="Incomplete"):
        history(data)


def test_conflicting_revisions_are_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Conflicting"):
        reports(rates(tmp_path, "2026-09;RER;A;72\n2026-09;RER;A;73\n"))


def test_history_matches_every_published_rail_rate() -> None:
    root = Path("site/public/ile-de-france")
    snapshot = json.loads((root / "history.json").read_text("utf-8"))
    latest = {}
    for line in snapshot["lines"]:
        assert len(line["rates"]) == len(snapshot["months"]) == 12
        assert all(v is None or 0 <= v <= 100 for v in line["rates"])
        latest[line["service"], line["number"]] = line["rates"][-1]
    for path in root.glob("??.json"):
        area = json.loads(path.read_text("utf-8"))
        assert snapshot["months"][-1] == area["month"]
        for lines in area["cities"].values():
            for route in lines:
                if route["mode"] in idf_site.SERVICES:
                    assert route["rate"] == latest.get(
                        (idf_site.SERVICES[route["mode"]], route["number"])
                    )
