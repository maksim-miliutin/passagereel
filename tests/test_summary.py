import json
import shutil
from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from samples import GTFS, moment, write_gtfs

from passagereel.close import Row
from passagereel.days import day_path, write_day
from passagereel.networks import Network
from passagereel.summary import summarize

NET = Network("net", "Réseau test", "", "", "Licence Ouverte 2.0", "https://example.org")
LAST = date(2026, 12, 11)
OLD = date(2026, 11, 1)

BASE = Row(
    network="net",
    service_day=LAST,
    day_type="weekday",
    trip_id="T1",
    route_id="R1",
    route="C3",
    direction_id=0,
    stop_id="S1",
    stop_sequence=1,
    scheduled=moment(2026, 12, 11, 7, 0),
    hour=8,
    reported=None,
    delay=None,
    status="unseen",
    vehicle=False,
    received_at=None,
    ahead=None,
    ahead_at=None,
    behind=None,
    behind_at=None,
    side=None,
    schedule="a.zip",
)


def measured(delay: int, **changes: Any) -> Row:
    return replace(BASE, status="measured", delay=delay, **changes)


@pytest.fixture
def data(tmp_path: Path) -> Path:
    folder = tmp_path / "data"
    schedules = folder / "net" / "schedules"
    schedules.mkdir(parents=True)
    stops = "stop_id,stop_name\nS1,Mairie\nS2,Gare\nS3,République\n"
    shutil.move(write_gtfs(tmp_path, GTFS | {"stops.txt": stops}), schedules / "a.zip")
    write_day(
        [
            measured(30),
            measured(400, stop_id="S2", stop_sequence=2),
            replace(BASE, stop_id="S3", stop_sequence=3),
            replace(BASE, trip_id="T2", status="canceled"),
            replace(BASE, trip_id="T2", stop_id="S2", stop_sequence=2, status="canceled"),
            replace(BASE, trip_id="T4", status="not_watched"),
            measured(-30, route_id="R/2", route="10", trip_id="T5"),
            measured(-30, route_id="R-2", route="2", trip_id="T6"),
            replace(BASE, route_id="R-2", route="2", trip_id="T7", status="echo", delay=0),
        ],
        day_path(folder, "net", LAST),
    )
    write_day([measured(-120, service_day=OLD, day_type="sunday")], day_path(folder, "net", OLD))

    return folder


def site(data: Path, name: str) -> dict[str, Any]:
    content: dict[str, Any] = json.loads((data / "site" / "net" / name).read_text("utf-8"))

    return content


def test_a_line_is_counted_over_the_last_30_days_and_since_the_start(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    lines = {line["route_id"]: line for line in site(data, "network.json")["lines"]}
    recent = lines["R1"]["periods"]["30d"]
    assert {
        k: recent[k] for k in ("planned", "measured", "on_time", "late", "canceled", "missing")
    } == {
        "planned": 5,
        "measured": 2,
        "on_time": 1,
        "late": 1,
        "canceled": 2,
        "missing": 1,
    }
    assert (recent["trips"], recent["trips_seen"], recent["trips_canceled"]) == (2, 2, 1)
    assert recent["delays"] == [0, 0, 1, 0, 0, 1, 0, 0]

    everything = lines["R1"]["periods"]["all"]
    assert (everything["planned"], everything["measured"], everything["early"]) == (6, 3, 1)
    assert everything["trips"] == 3


def test_a_trip_that_only_echoed_the_schedule_is_missing_and_not_seen(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    lines = {line["route_id"]: line for line in site(data, "network.json")["lines"]}
    recent = lines["R-2"]["periods"]["30d"]
    assert (recent["planned"], recent["measured"], recent["on_time"]) == (2, 1, 1)
    assert recent["missing"] == 1
    assert (recent["trips"], recent["trips_seen"]) == (2, 1)


def test_a_stop_not_watched_is_left_out_of_every_figure(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    line = site(data, "lines/R1.json")
    stops = line["periods"]["30d"]["directions"][0]["stops"]
    assert [s["name"] for s in stops] == ["Mairie", "Gare", "République"]
    assert stops[0]["cells"]["weekday"]["8"]["planned"] == 2


def test_each_hour_and_type_of_day_has_its_own_cell(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    first = site(data, "lines/R1.json")["periods"]["all"]["directions"][0]["stops"][0]
    assert set(first["cells"]) == {"weekday", "sunday"}
    assert first["cells"]["sunday"]["8"]["median_delay"] == -120


def test_lines_come_in_the_order_people_number_them_with_distinct_files(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    lines = site(data, "network.json")["lines"]
    assert [line["route"] for line in lines] == ["2", "10", "C3"]
    keys = [line["key"] for line in lines]
    assert len(set(keys)) == 3
    assert all((data / "site" / "net" / "lines" / f"{k}.json").exists() for k in keys)


def test_the_network_file_states_the_method_and_the_days(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    network = site(data, "network.json")
    assert (network["first_day"], network["last_day"], network["days"]) == (
        "2026-11-01",
        "2026-12-11",
        2,
    )
    assert network["method"]["early"] == -60
    assert network["method"]["fresh"] == 120
    assert network["periods"]["30d"] == {"from": "2026-11-12", "to": "2026-12-11"}


def test_a_line_file_no_longer_in_the_data_is_removed(data: Path) -> None:
    stale = data / "site" / "net" / "lines" / "gone.json"
    stale.parent.mkdir(parents=True)
    stale.write_text("{}", encoding="utf-8")

    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    assert not stale.exists()


def test_a_network_without_closed_days_writes_nothing(tmp_path: Path) -> None:
    assert summarize(tmp_path, NET, moment(2026, 12, 12, 4, 0)) is None
    assert not (tmp_path / "site").exists()
