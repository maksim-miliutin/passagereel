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
from passagereel.summary import index, summarize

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
    stops = (
        "stop_id,stop_name,stop_lat,stop_lon\n"
        "S1,Mairie,50.636921,3.063486\n"
        "S2,Gare,50.6372,3.0706\n"
        "S3,République,,\n"
    )
    routes = (
        "route_id,route_short_name,route_type,route_color,route_text_color\n"
        "R1,C3,3,E3051B,FFFFFF\n"
        "R/2,10,3,,\n"
    )
    shutil.move(
        write_gtfs(tmp_path, GTFS | {"stops.txt": stops, "routes.txt": routes}),
        schedules / "a.zip",
    )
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


def test_each_placed_stop_names_the_lines_and_directions_that_stop_there(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    keys = {line["route"]: line["key"] for line in site(data, "network.json")["lines"]}
    stops = site(data, "stops.json")
    found = {stop["id"]: stop for stop in stops["stops"]}
    assert sorted(found) == ["S1", "S2"]
    assert found["S1"] == {
        "id": "S1",
        "name": "Mairie",
        "lat": 50.636921,
        "lon": 3.063486,
        "serves": sorted([[keys["2"], 0], [keys["10"], 0], [keys["C3"], 0]]),
    }
    assert found["S2"]["serves"] == [[keys["C3"], 0]]
    # République has no position in the schedule: left out, and counted.
    assert stops["unplaced"] == 1
    assert sorted(stops["lines"]) == sorted(keys.values())
    assert stops["lines"][keys["C3"]] == {
        "route": "C3",
        "color": "#e3051b",
        "text_color": "#ffffff",
        "directions": [{"direction": 0, "to": "République"}],
    }


def test_the_index_lists_only_networks_with_figures(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))
    other = Network("other", "Autre", "", "", "", "", place="Ailleurs")

    path = index(data, [replace(NET, place="Ville-Test"), other])

    assert path == data / "site" / "networks.json"
    listed = json.loads(path.read_text(encoding="utf-8"))
    assert listed == {"networks": [{"id": "net", "name": "Réseau test", "place": "Ville-Test"}]}


def test_without_any_figures_there_is_no_index(tmp_path: Path) -> None:
    assert index(tmp_path, [NET]) is None


def test_lines_keep_their_colours_and_go_without_when_the_schedule_has_none(data: Path) -> None:
    summarize(data, NET, moment(2026, 12, 12, 4, 0))

    lines = {line["route"]: line for line in site(data, "network.json")["lines"]}
    stops = site(data, "stops.json")["lines"]

    assert (lines["C3"]["color"], lines["C3"]["text_color"]) == ("#e3051b", "#ffffff")
    assert (lines["10"]["color"], lines["10"]["text_color"]) == (None, None)
    # Route R-2 is not in routes.txt at all.
    assert (lines["2"]["color"], lines["2"]["text_color"]) == (None, None)
    assert stops[lines["C3"]["key"]]["color"] == "#e3051b"
