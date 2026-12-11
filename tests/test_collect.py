import urllib.error
from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest
from google.transit import gtfs_realtime_pb2
from samples import GTFS, moment, write_gtfs

from passagereel.collect import SCHEDULE_CHECK, SCHEDULE_RETRY, Collector, Web
from passagereel.networks import Network
from passagereel.store import Store

NET = Network("test", "Test", "https://x.test/gtfs.zip", "https://x.test/rt", "LO 2.0", "")
START = float(moment(2026, 12, 11, 7, 0))


def feed(delay: int, *, differential: bool = False) -> bytes:
    message = gtfs_realtime_pb2.FeedMessage()
    message.header.gtfs_realtime_version = "2.0"
    message.header.timestamp = int(START)
    if differential:
        message.header.incrementality = gtfs_realtime_pb2.FeedHeader.DIFFERENTIAL

    update = message.entity.add(id="1").trip_update
    update.trip.trip_id = "T1"
    update.trip.start_date = "20261211"
    stop = update.stop_time_update.add()
    stop.stop_sequence = 3
    stop.arrival.delay = delay

    return bytes(message.SerializeToString())


class Fake:
    """The network as the tests want it: a clock, the schedule files and the feed."""

    def __init__(self, tmp_path: Path) -> None:
        self.now = START
        self.schedules: list[bytes | Exception] = [write_gtfs(tmp_path, GTFS).read_bytes()]
        self.feeds: list[bytes | Exception] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def get(self, url: str) -> bytes:
        return _next(self.feeds)

    def download(self, url: str, path: Path) -> object:
        path.write_bytes(_next(self.schedules))

        return {}


def _next(answers: list[bytes | Exception]) -> bytes:
    answer = answers.pop(0) if len(answers) > 1 else answers[0]
    if isinstance(answer, Exception):
        raise answer

    return answer


@pytest.fixture
def fake(tmp_path: Path) -> Fake:
    return Fake(tmp_path)


@pytest.fixture
def store(tmp_path: Path) -> Iterator[Store]:
    opened = Store(tmp_path / "live.sqlite")
    yield opened
    opened.close()


def collector(fake: Fake, store: Store, data: Path) -> Collector:
    return Collector([NET], data, store, Web(fake.get, fake.download), clock=fake.clock)


def test_polls_write_readings_and_watched_moments(fake: Fake, store: Store, tmp_path: Path) -> None:
    fake.feeds = [feed(60), feed(90)]

    collector(fake, store, tmp_path / "data").run(until=START + 60, sleep=fake.sleep)

    assert store.watched("test", 0, 2**40) == [int(START), int(START) + 30]
    seen = store.stops("test", date(2026, 12, 11))["T1", 3]
    assert seen.ahead == moment(2026, 12, 11, 7, 11, 30)


def test_one_schedule_file_is_kept_and_named_for_the_days_begun(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    fake.feeds = [feed(60)]

    collector(fake, store, tmp_path / "data").run(until=START + 90, sleep=fake.sleep)

    files = list((tmp_path / "data" / "test" / "schedules").iterdir())
    assert [f.suffix for f in files] == [".zip"]
    assert store.schedule_for("test", date(2026, 12, 11)) == files[0].name
    assert store.schedule_for("test", date(2026, 12, 10)) == files[0].name
    assert store.schedule_for("test", date(2026, 12, 12)) is None


def test_a_new_schedule_version_is_kept_beside_the_old_one(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    old = write_gtfs(tmp_path, GTFS).read_bytes()
    changed = GTFS | {"routes.txt": "route_id,route_short_name,route_type\nR1,C4,3\nR2,L5,3\n"}
    new = write_gtfs(tmp_path, changed).read_bytes()
    fake.schedules = [old, new]
    fake.feeds = [feed(60)]
    running = collector(fake, store, tmp_path / "data")

    running.run(until=START + SCHEDULE_CHECK + 1, sleep=fake.sleep)

    assert len(list((tmp_path / "data" / "test" / "schedules").iterdir())) == 2
    assert running.watches[0].schedule is not None
    assert running.watches[0].schedule.routes["R1"] == "C4"


def test_without_a_schedule_nothing_is_polled_until_a_retry_works(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    good = write_gtfs(tmp_path, GTFS).read_bytes()
    fake.schedules = [urllib.error.URLError("down"), good]
    fake.feeds = [feed(60)]

    collector(fake, store, tmp_path / "data").run(until=START + SCHEDULE_RETRY, sleep=fake.sleep)
    assert store.watched("test", 0, 2**40) == []

    fake.now = START
    collector(fake, store, tmp_path / "data").run(until=START + 1, sleep=fake.sleep)
    assert store.watched("test", 0, 2**40) == [int(START)]


def test_a_broken_schedule_file_is_dropped_and_nothing_is_polled(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    fake.schedules = [b"not a zip"]
    fake.feeds = [feed(60)]

    collector(fake, store, tmp_path / "data").run(until=START + 60, sleep=fake.sleep)

    assert list((tmp_path / "data" / "test" / "schedules").iterdir()) == []
    assert store.watched("test", 0, 2**40) == []


def test_the_same_feed_again_counts_as_watched_without_new_rows(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    fake.feeds = [feed(60)]

    collector(fake, store, tmp_path / "data").run(until=START + 60, sleep=fake.sleep)

    assert len(store.watched("test", 0, 2**40)) == 2
    assert store.stops("test", date(2026, 12, 11))["T1", 3].ahead_at == int(START)


def test_a_failed_read_and_a_differential_feed_are_not_watched(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    fake.feeds = [urllib.error.URLError("down"), feed(60, differential=True), feed(60)]

    collector(fake, store, tmp_path / "data").run(until=START + 90, sleep=fake.sleep)

    assert store.watched("test", 0, 2**40) == [int(START) + 60]
