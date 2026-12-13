from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest
from samples import GTFS, moment, write_gtfs

from passagereel.close import Row, close, day_type, finished, holidays
from passagereel.match import Reading, TripReading
from passagereel.method import FRESH
from passagereel.schedule import Schedule, load
from passagereel.store import Store

DAY = date(2026, 12, 11)


@pytest.fixture
def schedule(tmp_path: Path) -> Schedule:
    noon = moment(2026, 12, 11, 11, 0)

    return load(write_gtfs(tmp_path, GTFS), noon, noon)


@pytest.fixture
def store(tmp_path: Path) -> Iterator[Store]:
    opened = Store(tmp_path / "live.sqlite")
    yield opened
    opened.close()


def watch(store: Store, start: int, end: int, every: int = 60) -> None:
    for at in range(start, end + 1, every):
        store.poll("net", at, size=1)


def by_stop(rows: list[Row]) -> dict[tuple[str, int], Row]:
    return {(r.trip_id, r.stop_sequence): r for r in rows}


def test_each_scheduled_stop_gets_one_status(schedule: Schedule, store: Store) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    first = Reading(1, "SCHEDULED", moment(2026, 12, 11, 7, 0, 30))
    last = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 11))
    store.record(
        "net", moment(2026, 12, 11, 6, 59), [TripReading(DAY, "T1", "SCHEDULED", True, (first,))]
    )
    store.record(
        "net", moment(2026, 12, 11, 7, 12), [TripReading(DAY, "T1", "SCHEDULED", True, (last,))]
    )
    store.record("net", moment(2026, 12, 11, 7, 0), [TripReading(DAY, "T3", "CANCELED", False, ())])

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert len(rows) == 7
    assert (rows["T1", 1].status, rows["T1", 1].delay, rows["T1", 1].hour) == ("measured", 30, 8)
    assert (rows["T1", 2].status, rows["T1", 2].scheduled) == ("no_data", None)
    assert (rows["T1", 3].status, rows["T1", 3].delay) == ("measured", 60)
    assert rows["T1", 3].received_at == moment(2026, 12, 11, 7, 12)
    assert rows["T1", 3].vehicle
    assert {rows["T3", 1].status, rows["T3", 2].status} == {"canceled"}
    assert {rows["LATE", 1].status, rows["LATE", 2].status} == {"not_watched"}
    assert rows["T1", 1].day_type == "weekday"
    assert rows["T1", 1].route == "C3"


def test_the_moment_from_behind_the_stop_wins_over_the_last_prediction(
    schedule: Schedule, store: Store
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    ahead = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 10))
    behind = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 13))
    store.record(
        "net", moment(2026, 12, 11, 7, 9), [TripReading(DAY, "T1", "SCHEDULED", True, (ahead,))]
    )
    store.record(
        "net", moment(2026, 12, 11, 7, 14), [TripReading(DAY, "T1", "SCHEDULED", True, (behind,))]
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert rows["T1", 3].delay == 180
    assert (rows["T1", 3].ahead, rows["T1", 3].behind) == (
        moment(2026, 12, 11, 7, 10),
        moment(2026, 12, 11, 7, 13),
    )


@pytest.mark.parametrize(("lead", "status"), [(FRESH, "measured"), (FRESH + 1, "no_data")])
def test_a_prediction_counts_only_when_given_shortly_before_its_moment(
    schedule: Schedule, store: Store, lead: int, status: str
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    predicted = moment(2026, 12, 11, 7, 11)
    last = Reading(3, "SCHEDULED", predicted)
    store.record("net", predicted - lead, [TripReading(DAY, "T1", "SCHEDULED", False, (last,))])

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert rows["T1", 3].status == status
    assert rows["T1", 3].ahead == predicted


def test_a_trip_that_only_repeats_the_schedule_is_an_echo(schedule: Schedule, store: Store) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    first = Reading(1, "SCHEDULED", moment(2026, 12, 11, 7, 0))
    last = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 10))
    store.record(
        "net",
        moment(2026, 12, 11, 7, 12),
        [TripReading(DAY, "T1", "SCHEDULED", False, (first, last))],
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert (rows["T1", 1].status, rows["T1", 3].status) == ("echo", "echo")
    assert rows["T1", 3].delay == 0
    assert rows["T1", 2].status == "no_data"


def test_one_stop_off_the_schedule_keeps_the_whole_trip_measured(
    schedule: Schedule, store: Store
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    first = Reading(1, "SCHEDULED", moment(2026, 12, 11, 7, 0))
    last = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 10, 30))
    store.record(
        "net",
        moment(2026, 12, 11, 7, 12),
        [TripReading(DAY, "T1", "SCHEDULED", False, (first, last))],
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert (rows["T1", 1].status, rows["T1", 1].delay) == ("measured", 0)
    assert (rows["T1", 3].status, rows["T1", 3].delay) == ("measured", 30)


def test_a_trip_measured_only_where_the_schedule_has_no_time_is_no_echo(
    schedule: Schedule, store: Store
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    middle = Reading(2, "SCHEDULED", moment(2026, 12, 11, 7, 5))
    store.record(
        "net", moment(2026, 12, 11, 7, 6), [TripReading(DAY, "T1", "SCHEDULED", False, (middle,))]
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert (rows["T1", 2].status, rows["T1", 2].delay) == ("measured", None)


@pytest.mark.parametrize(("side", "delay"), [("departure", 60), ("arrival", 90)])
def test_a_feed_time_is_set_against_the_scheduled_time_of_its_kind(
    schedule: Schedule, store: Store, side: str, delay: int
) -> None:
    # T1 is due at its last stop at 08:10:00 and leaves it at 08:10:30, Paris time.
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    last = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 11, 30), side)
    store.record(
        "net", moment(2026, 12, 11, 7, 12), [TripReading(DAY, "T1", "SCHEDULED", False, (last,))]
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert (rows["T1", 3].delay, rows["T1", 3].side) == (delay, side)


def test_a_trip_never_in_the_feed_while_it_was_watched_is_unseen(
    schedule: Schedule, store: Store
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert rows["T3", 1].status == "unseen"


def test_a_skipped_stop_and_a_stop_without_data_keep_apart(
    schedule: Schedule, store: Store
) -> None:
    watch(store, moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0))
    skipped = Reading(1, "SKIPPED", None)
    blank = Reading(2, "NO_DATA", moment(2026, 12, 11, 7, 46))
    store.record(
        "net",
        moment(2026, 12, 11, 7, 20),
        [TripReading(DAY, "T3", "SCHEDULED", False, (skipped, blank))],
    )

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert (rows["T3", 1].status, rows["T3", 2].status) == ("skipped", "no_data")
    assert rows["T3", 2].delay is None


def test_a_stop_due_in_a_gap_between_reads_is_not_watched(schedule: Schedule, store: Store) -> None:
    store.poll("net", moment(2026, 12, 11, 6, 58), size=1)
    store.poll("net", moment(2026, 12, 11, 7, 4), size=1)
    store.poll("net", moment(2026, 12, 11, 7, 8), size=1)
    store.poll("net", moment(2026, 12, 11, 7, 12), size=1)

    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert rows["T1", 1].status == "not_watched"
    assert rows["T1", 3].status == "unseen"


def test_a_stop_without_its_own_time_follows_its_trip_when_nothing_was_read(
    schedule: Schedule, store: Store
) -> None:
    rows = by_stop(close(schedule, store, "net", DAY, "a.zip").rows)

    assert rows["T1", 2].scheduled is None
    assert rows["T1", 2].status == "not_watched"


def test_trips_the_schedule_does_not_know_are_counted_apart(
    schedule: Schedule, store: Store
) -> None:
    store.record(
        "net", moment(2026, 12, 11, 7, 0), [TripReading(DAY, "EXTRA-1", "ADDED", True, ())]
    )

    closed = close(schedule, store, "net", DAY, "a.zip")

    assert closed.added == 1
    assert "EXTRA-1" not in {r.trip_id for r in closed.rows}


def test_a_day_is_finished_an_hour_after_its_last_trip(schedule: Schedule) -> None:
    # LATE is due last, at 01:10 Paris time on the next calendar day.
    assert not finished(schedule, DAY, moment(2026, 12, 12, 1, 9))
    assert finished(schedule, DAY, moment(2026, 12, 12, 1, 10))


@pytest.mark.parametrize(
    ("day", "kind"),
    [
        (date(2026, 12, 11), "weekday"),
        (date(2026, 12, 12), "saturday"),
        (date(2026, 12, 13), "sunday"),
        (date(2026, 12, 25), "sunday"),
        (date(2026, 5, 14), "sunday"),
        (date(2027, 3, 29), "sunday"),
    ],
)
def test_public_holidays_count_as_sundays(day: date, kind: str) -> None:
    assert day_type(day) == kind


def test_easter_monday_ascension_and_whit_monday_follow_easter() -> None:
    assert {date(2026, 4, 6), date(2026, 5, 14), date(2026, 5, 25)} <= holidays(2026)
    assert {date(2025, 4, 21), date(2025, 5, 29), date(2025, 6, 9)} <= holidays(2025)
