import sqlite3
from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest

from passagereel.match import Reading, TripReading
from passagereel.store import SeenStop, SeenTrip, Store

DAY = date(2026, 12, 11)


@pytest.fixture
def store(tmp_path: Path) -> Iterator[Store]:
    opened = Store(tmp_path / "live.sqlite")
    yield opened
    opened.close()


def trip(
    *stops: Reading, relationship: str = "SCHEDULED", vehicle: bool = False
) -> list[TripReading]:
    return [TripReading(DAY, "T1", relationship, vehicle, stops)]


def test_a_later_prediction_replaces_an_earlier_one(store: Store) -> None:
    store.record("net", 100, trip(Reading(1, "SCHEDULED", 200)))
    store.record("net", 150, trip(Reading(1, "SCHEDULED", 260)))

    assert store.stops("net", DAY)["T1", 1] == SeenStop("SCHEDULED", 260, 150, None, None)


def test_the_first_moment_given_once_the_stop_is_behind_is_kept(store: Store) -> None:
    store.record("net", 100, trip(Reading(1, "SCHEDULED", 200)))
    store.record("net", 250, trip(Reading(1, "SCHEDULED", 240)))
    store.record("net", 300, trip(Reading(1, "SCHEDULED", 230)))

    assert store.stops("net", DAY)["T1", 1] == SeenStop("SCHEDULED", 200, 100, 240, 250)


def test_a_report_without_a_moment_keeps_the_last_prediction(store: Store) -> None:
    store.record("net", 100, trip(Reading(1, "SCHEDULED", 200)))
    store.record("net", 150, trip(Reading(1, "NO_DATA", None)))

    assert store.stops("net", DAY)["T1", 1] == SeenStop("NO_DATA", 200, 100, None, None)


def test_the_status_stays_once_the_stop_is_behind(store: Store) -> None:
    store.record("net", 250, trip(Reading(1, "SCHEDULED", 240)))
    store.record("net", 300, trip(Reading(1, "NO_DATA", None)))

    assert store.stops("net", DAY)["T1", 1].status == "SCHEDULED"


def test_a_trip_keeps_its_latest_relationship_and_any_vehicle_it_had(store: Store) -> None:
    store.record("net", 100, trip(relationship="SCHEDULED", vehicle=True))
    store.record("net", 150, trip(relationship="CANCELED", vehicle=False))

    assert store.trips("net", DAY) == {"T1": SeenTrip("CANCELED", True)}


def test_only_fresh_answers_count_as_watched(store: Store) -> None:
    store.poll("net", 100, size=10, feed_time=95)
    store.poll("net", 130, error="URLError")
    store.poll("net", 160, size=10, feed_time=95 - 600)
    store.poll("net", 190, size=10)
    store.poll("other", 200, size=10)

    assert store.watched("net", 0, 1000) == [100, 190]


def test_the_first_schedule_named_for_a_day_stays(store: Store) -> None:
    store.use_schedule("net", DAY, "a.zip")
    store.use_schedule("net", DAY, "b.zip")

    assert store.schedule_for("net", DAY) == "a.zip"
    assert store.open_days("net") == [DAY]


def test_forgetting_a_day_closes_it_and_leaves_other_days(store: Store) -> None:
    other = date(2026, 12, 12)
    store.use_schedule("net", DAY, "a.zip")
    store.use_schedule("net", other, "a.zip")
    store.record("net", 100, trip(Reading(1, "SCHEDULED", 200)))
    store.record("net", 100, [TripReading(other, "T1", "SCHEDULED", False, ())])

    store.forget("net", DAY, closed_at=500)

    assert store.stops("net", DAY) == {}
    assert store.trips("net", DAY) == {}
    assert list(store.trips("net", other)) == ["T1"]
    assert store.open_days("net") == [other]


def test_reports_about_a_closed_day_are_left_out(store: Store) -> None:
    store.use_schedule("net", DAY, "a.zip")
    store.forget("net", DAY, closed_at=500)

    touched = store.record("net", 600, trip(Reading(1, "SCHEDULED", 700)))

    assert touched == 0
    assert store.stops("net", DAY) == {}
    assert store.trips("net", DAY) == {}


def test_rows_survive_reopening_the_file(tmp_path: Path) -> None:
    first = Store(tmp_path / "live.sqlite")
    first.record("net", 100, trip(Reading(1, "SCHEDULED", 200)))
    first.close()

    again = Store(tmp_path / "live.sqlite")
    stops = again.stops("net", DAY)
    again.close()

    assert stops["T1", 1].ahead == 200


def test_the_side_follows_the_predictions_and_stays_with_the_moment_from_behind(
    store: Store,
) -> None:
    store.record("net", 100, trip(Reading(1, "SCHEDULED", 200, "arrival")))
    store.record("net", 150, trip(Reading(1, "SCHEDULED", 210, "departure")))
    assert store.stops("net", DAY)["T1", 1].side == "departure"

    store.record("net", 250, trip(Reading(1, "SCHEDULED", 240, "arrival")))
    store.record("net", 300, trip(Reading(1, "SCHEDULED", 245, "departure")))
    store.record("net", 350, trip(Reading(1, "NO_DATA", None)))

    assert store.stops("net", DAY)["T1", 1] == SeenStop("SCHEDULED", 210, 150, 240, 250, "arrival")


def test_a_store_from_before_sides_were_kept_gains_the_column(tmp_path: Path) -> None:
    path = tmp_path / "live.sqlite"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE stop (network TEXT NOT NULL, service_day TEXT NOT NULL, "
        "trip_id TEXT NOT NULL, stop_sequence INTEGER NOT NULL, status TEXT NOT NULL, "
        "ahead INTEGER, ahead_at INTEGER, behind INTEGER, behind_at INTEGER, "
        "PRIMARY KEY (network, service_day, trip_id, stop_sequence)) WITHOUT ROWID"
    )
    old.execute(
        "INSERT INTO stop VALUES ('net', '2026-12-11', 'T1', 1, 'SCHEDULED', 200, 100, NULL, NULL)"
    )
    old.commit()
    old.close()

    store = Store(path)
    store.record("net", 150, trip(Reading(2, "SCHEDULED", 260, "arrival")))
    stops = store.stops("net", DAY)
    store.close()

    assert stops["T1", 1] == SeenStop("SCHEDULED", 200, 100, None, None, None)
    assert stops["T1", 2].side == "arrival"
