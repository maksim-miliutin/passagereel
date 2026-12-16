from datetime import date
from pathlib import Path

import pytest
from samples import GTFS, moment, write_gtfs

from passagereel.schedule import (
    Colors,
    Place,
    ScheduleError,
    StopTime,
    load,
    route_colors,
    seconds,
    stop_names,
    stop_places,
)

# Friday 11 December 2026, 10:00 to 12:00 in Paris.
START = moment(2026, 12, 11, 9, 0)
END = moment(2026, 12, 11, 11, 0)


def test_a_trip_runs_on_its_weekdays_between_its_dates(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert schedule.runs("T1", date(2026, 12, 11))
    assert not schedule.runs("T1", date(2026, 12, 12))
    assert not schedule.runs("T1", date(2027, 1, 4))


def test_a_removed_date_stops_a_weekly_service(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert not schedule.runs("T1", date(2026, 12, 25))


def test_an_added_date_runs_a_service_that_has_no_week(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert schedule.runs("T2", date(2026, 12, 26))
    assert not schedule.runs("T2", date(2026, 12, 11))


def test_a_time_past_midnight_lands_on_the_next_calendar_day(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)
    late = seconds("25:10:00")
    assert late is not None

    # 01:10 on Saturday in Paris is 00:10 UTC.
    assert schedule.due(date(2026, 12, 11), late) == moment(2026, 12, 12, 0, 10)


def test_times_keep_the_wall_clock_when_the_clocks_go_forward(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    # 08:00 summer time in Paris on 29 March 2026.
    assert schedule.due(date(2026, 3, 29), 8 * 3600) == moment(2026, 3, 29, 6, 0)


def test_times_keep_the_wall_clock_when_the_clocks_go_back(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    # 08:00 winter time in Paris on 25 October 2026.
    assert schedule.due(date(2026, 10, 25), 8 * 3600) == moment(2026, 10, 25, 7, 0)


def test_a_byte_order_mark_and_a_folder_in_the_zip_are_read(tmp_path: Path) -> None:
    path = write_gtfs(tmp_path, GTFS, folder="export/", bom=True)

    schedule = load(path, START, END)

    assert schedule.routes == {"R1": "C3", "R2": "L5"}
    assert schedule.trips["T1"].route_id == "R1"
    assert len(schedule.stop_times["T1"]) == 3


def test_only_trips_that_can_run_in_the_window_keep_their_stop_times(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert set(schedule.stop_times) == {"T1", "LATE", "T3"}
    assert "T2" in schedule.trips


def test_a_stop_without_a_time_of_its_own_is_kept_without_one(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert schedule.stop_times["T1"][1] == StopTime(2, "S2", None, None)
    assert schedule.span("T1", date(2026, 12, 11)) == (
        moment(2026, 12, 11, 7, 0),
        moment(2026, 12, 11, 7, 10),
    )


def test_a_trip_has_no_span_on_a_day_it_does_not_run(tmp_path: Path) -> None:
    schedule = load(write_gtfs(tmp_path, GTFS), START, END)

    assert schedule.span("T1", date(2026, 12, 12)) is None


def test_the_version_comes_from_feed_info_when_there_is_one(tmp_path: Path) -> None:
    files = GTFS | {"feed_info.txt": "feed_publisher_name,feed_version\nX,2026-12-v3\n"}

    assert load(write_gtfs(tmp_path, files), START, END).version == "2026-12-v3"


def test_without_feed_info_the_version_is_the_file_hash(tmp_path: Path) -> None:
    first = load(write_gtfs(tmp_path, GTFS), START, END).version
    changed = GTFS | {"routes.txt": "route_id,route_short_name,route_type\nR1,C4,3\n"}
    second = load(write_gtfs(tmp_path, changed), START, END).version

    assert first.startswith("sha256:")
    assert first != second


def test_a_missing_file_is_named(tmp_path: Path) -> None:
    files = {name: text for name, text in GTFS.items() if name != "stop_times.txt"}

    with pytest.raises(ScheduleError, match=r"stop_times\.txt"):
        load(write_gtfs(tmp_path, files), START, END)


def test_a_missing_column_is_named(tmp_path: Path) -> None:
    files = GTFS | {"trips.txt": "route_id,trip_id\nR1,T1\n"}

    with pytest.raises(ScheduleError, match="service_id"):
        load(write_gtfs(tmp_path, files), START, END)


@pytest.mark.parametrize("text", ["8h00", "08:60:00", "08:00", "-1:00:00"])
def test_a_malformed_time_is_refused(text: str) -> None:
    with pytest.raises(ScheduleError):
        seconds(text)


def test_a_single_digit_hour_and_an_empty_time_are_read() -> None:
    assert seconds("7:05:00") == 7 * 3600 + 5 * 60
    assert seconds(" ") is None


def test_a_stop_keeps_its_position_and_a_doubtful_one_is_dropped(tmp_path: Path) -> None:
    stops = (
        "stop_id,stop_name,stop_lat,stop_lon\n"
        "S1,Mairie,50.6369,3.0634\n"
        "S2,Nulle part,0,0\n"
        "S3,Illisible,abc,3.0\n"
        "S4,Hors carte,91,3.0\n"
        "S5,Sans position,,\n"
    )
    path = write_gtfs(tmp_path, GTFS | {"stops.txt": stops})

    places = stop_places(path)

    assert places["S1"] == Place("Mairie", 50.6369, 3.0634)
    assert [places[s].lat for s in ("S2", "S3", "S4", "S5")] == [None] * 4
    assert stop_names(path)["S5"] == "Sans position"


def test_a_schedule_without_stops_has_no_places(tmp_path: Path) -> None:
    assert stop_places(write_gtfs(tmp_path, GTFS)) == {}


def test_line_colours_are_kept_and_a_doubtful_one_is_left_out(tmp_path: Path) -> None:
    routes = (
        "route_id,route_short_name,route_type,route_color,route_text_color\n"
        "R1,C3,3,E3051B,FFFFFF\n"
        "R2,L5,3,red,E3051B00\n"
        "R3,L6,3, 00a0e2 ,12345\n"
    )
    path = write_gtfs(tmp_path, GTFS | {"routes.txt": routes})

    colors = route_colors(path)

    assert colors["R1"] == Colors("#e3051b", "#ffffff")
    assert colors["R2"] == Colors(None, None)
    assert colors["R3"] == Colors("#00a0e2", None)


def test_a_schedule_without_colours_gives_none(tmp_path: Path) -> None:
    assert route_colors(write_gtfs(tmp_path, GTFS))["R1"] == Colors(None, None)
