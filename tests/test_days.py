import shutil
from collections.abc import Iterator
from dataclasses import astuple, replace
from datetime import date
from pathlib import Path

import duckdb
import pytest
from samples import GTFS, moment, write_gtfs

from passagereel.close import Row
from passagereel.days import close_finished, day_path, write_day
from passagereel.match import Reading, TripReading
from passagereel.store import Store

DAY = date(2026, 12, 11)


BASE = Row(
    network="net",
    service_day=DAY,
    day_type="weekday",
    trip_id="T1",
    route_id="R1",
    route="C3, ligne d'été",
    direction_id=None,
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


def read(path: Path) -> list[tuple[object, ...]]:
    with duckdb.connect() as db:
        return db.execute(f"SELECT * FROM '{path.as_posix()}' ORDER BY stop_sequence").fetchall()


def test_a_written_day_reads_back_the_same(tmp_path: Path) -> None:
    measured = replace(
        BASE,
        stop_sequence=2,
        direction_id=1,
        reported=moment(2026, 12, 11, 7, 1),
        delay=60,
        status="measured",
        vehicle=True,
        received_at=moment(2026, 12, 11, 7, 2),
        behind=moment(2026, 12, 11, 7, 1),
        behind_at=moment(2026, 12, 11, 7, 2),
        side="departure",
    )
    rows = [BASE, measured]
    path = tmp_path / "day.parquet"

    write_day(rows, path)

    assert read(path) == [astuple(r) for r in rows]
    assert list(tmp_path.iterdir()) == [path]


def test_a_day_without_trips_still_gets_a_file(tmp_path: Path) -> None:
    path = tmp_path / "day.parquet"

    write_day([], path)

    assert read(path) == []


@pytest.fixture
def data(tmp_path: Path) -> Path:
    folder = tmp_path / "data"
    schedules = folder / "net" / "schedules"
    schedules.mkdir(parents=True)
    shutil.move(write_gtfs(tmp_path, GTFS), schedules / "a.zip")

    return folder


@pytest.fixture
def store(data: Path) -> Iterator[Store]:
    opened = Store(data / "live.sqlite")
    opened.use_schedule("net", DAY, "a.zip")
    for at in range(moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0), 60):
        opened.poll("net", at, size=1)

    reading = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 11))
    opened.record(
        "net", moment(2026, 12, 11, 7, 12), [TripReading(DAY, "T1", "SCHEDULED", True, (reading,))]
    )
    yield opened
    opened.close()


def test_a_finished_day_is_written_once_and_leaves_the_store(data: Path, store: Store) -> None:
    after = moment(2026, 12, 12, 3, 0)

    written = close_finished(data, store, ["net"], after)

    assert written == [day_path(data, "net", DAY)]
    assert ("measured", 60) in {(r[13], r[12]) for r in read(written[0])}
    assert store.open_days("net") == []
    assert store.stops("net", DAY) == {}
    assert close_finished(data, store, ["net"], after) == []


def test_a_day_whose_trips_still_run_stays_open(data: Path, store: Store) -> None:
    written = close_finished(data, store, ["net"], moment(2026, 12, 11, 23, 0))

    assert written == []
    assert store.open_days("net") == [DAY]
    assert store.stops("net", DAY) != {}


def test_a_missing_schedule_file_leaves_the_day_open_with_its_polls(
    data: Path, store: Store
) -> None:
    (data / "net" / "schedules" / "a.zip").unlink()

    assert close_finished(data, store, ["net"], moment(2026, 12, 20, 3, 0)) == []
    assert store.open_days("net") == [DAY]
    assert store.watched("net", moment(2026, 12, 11, 7, 0), moment(2026, 12, 11, 7, 1)) != []


def test_polls_older_than_any_open_day_are_dropped(data: Path, store: Store) -> None:
    store.poll("net", moment(2026, 12, 1, 7, 0), size=1)
    store.use_schedule("net", date(2026, 12, 12), "a.zip")

    close_finished(data, store, ["net"], moment(2026, 12, 12, 3, 0))

    assert store.watched("net", 0, moment(2026, 12, 2, 0, 0)) == []
    assert store.watched("net", moment(2026, 12, 11, 7, 0), moment(2026, 12, 11, 7, 1)) != []
