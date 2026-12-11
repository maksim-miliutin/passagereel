from pathlib import Path

import pytest
from samples import GTFS, moment, write_gtfs

from passagereel.feed import Event, Passage, Snapshot, TripReport
from passagereel.match import Reading, readings
from passagereel.schedule import Schedule, load


@pytest.fixture
def schedule(tmp_path: Path) -> Schedule:
    return load(write_gtfs(tmp_path, GTFS), moment(2026, 12, 11, 6, 0), moment(2026, 12, 12, 1, 0))


def passage(
    sequence: int | None,
    stop_id: str | None = None,
    arrival: Event | None = None,
    departure: Event | None = None,
) -> Passage:
    return Passage(sequence, stop_id, arrival, departure, "SCHEDULED")


def snapshot(trip_id: str, *passages: Passage, start_date: str | None = "20261211") -> Snapshot:
    trip = TripReport(trip_id, None, None, start_date, None, "SCHEDULED", None, None, passages)

    return Snapshot(timestamp=None, differential=False, trips=(trip,), vehicles=0, alerts=0)


def test_a_stop_named_only_by_its_id_gets_its_sequence(schedule: Schedule) -> None:
    feed = snapshot("T1", passage(None, "S3", arrival=Event(None, 60)))

    found = list(readings(schedule, feed, moment(2026, 12, 11, 7, 5)))

    assert found[0].stops == (Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 11)),)


def test_the_first_stop_is_judged_by_its_departure(schedule: Schedule) -> None:
    first = passage(1, arrival=Event(None, 0), departure=Event(None, 30))

    found = list(readings(schedule, snapshot("T1", first), moment(2026, 12, 11, 6, 55)))

    assert found[0].stops[0].moment == moment(2026, 12, 11, 7, 0, 30)


def test_other_stops_are_judged_by_their_arrival(schedule: Schedule) -> None:
    last = passage(3, arrival=Event(None, 0), departure=Event(None, 30))

    found = list(readings(schedule, snapshot("T1", last), moment(2026, 12, 11, 7, 5)))

    assert found[0].stops[0].moment == moment(2026, 12, 11, 7, 10)


def test_a_trip_that_cannot_be_placed_on_a_day_is_left_out(schedule: Schedule) -> None:
    lost = snapshot("T1", passage(1, arrival=Event(None, 0)), start_date=None)

    assert list(readings(schedule, lost, moment(2026, 12, 11, 15, 0))) == []


def test_a_trip_outside_the_schedule_keeps_the_stops_that_carry_a_sequence(
    schedule: Schedule,
) -> None:
    added = snapshot(
        "EXTRA-1",
        passage(4, arrival=Event(moment(2026, 12, 11, 7, 20), None)),
        passage(None, "S9", arrival=Event(moment(2026, 12, 11, 7, 30), None)),
    )

    found = list(readings(schedule, added, moment(2026, 12, 11, 7, 5)))

    assert found[0].stops == (Reading(4, "SCHEDULED", moment(2026, 12, 11, 7, 20)),)
