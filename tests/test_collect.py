import gzip
import json
import sqlite3
import urllib.error
from collections.abc import Iterator
from contextlib import closing
from dataclasses import replace
from datetime import date
from pathlib import Path

import pytest
from google.transit import gtfs_realtime_pb2
from samples import GTFS, moment, write_gtfs

from passagereel.collect import SCHEDULE_CHECK, SCHEDULE_RETRY, Collector, Web
from passagereel.networks import Network
from passagereel.replay import replay
from passagereel.store import Store

NET = Network("test", "Test", "https://x.test/gtfs.zip", "https://x.test/rt", "LO 2.0", "")
COPY = "https://copies.test/81995.20261211.zip"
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
        # What transport.data.gouv.fr answers: the list of copies, then a copy itself.
        self.copies: list[bytes | Exception] = [b"{}"]
        self.copy: bytes = b""
        self.asked: list[str] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def get(self, url: str) -> bytes:
        self.asked.append(url)
        if url.startswith("https://transport.data.gouv.fr/"):
            return _next(self.copies)

        return _next(self.feeds)

    def download(self, url: str, path: Path) -> object:
        self.asked.append(url)
        path.write_bytes(self.copy if url == COPY else _next(self.schedules))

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


def test_a_schedule_the_network_will_not_send_is_taken_from_its_copy(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    mirrored = replace(NET, dataset="665fe73f1da7949369f23bb5", resource=81995)
    history = [
        {
            "resource_id": 81995,
            "payload": {"download_datetime": "2026-12-11T06:17:19Z", "permanent_url": COPY},
        }
    ]
    fake.copies = [json.dumps({"history": history}).encode()]
    fake.copy = write_gtfs(tmp_path, GTFS).read_bytes()
    fake.schedules = [TimeoutError("still reading after 300 s")]
    fake.feeds = [feed(60)]
    running = Collector(
        [mirrored], tmp_path / "data", store, Web(fake.get, fake.download), clock=fake.clock
    )

    running.run(until=START + 1, sleep=fake.sleep)

    assert COPY in fake.asked
    assert store.watched("test", 0, 2**40) == [int(START)]
    assert len(list((tmp_path / "data" / "test" / "schedules").iterdir())) == 1


def test_without_a_copy_either_the_schedule_is_tried_again_later(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    mirrored = replace(NET, dataset="665fe73f1da7949369f23bb5", resource=81995)
    fake.schedules = [urllib.error.URLError("down")]
    fake.copies = [b'{"history": []}']
    running = Collector(
        [mirrored], tmp_path / "data", store, Web(fake.get, fake.download), clock=fake.clock
    )

    running.run(until=START + 1, sleep=fake.sleep)

    assert running.watches[0].schedule is None
    assert running.watches[0].check_at == START + SCHEDULE_RETRY
    assert COPY not in fake.asked


def test_each_network_is_read_at_its_own_interval_unless_one_is_forced(
    fake: Fake, store: Store, tmp_path: Path
) -> None:
    slow = replace(NET, id="slow", interval=60)
    fake.feeds = [feed(60)]
    web = Web(fake.get, fake.download)

    Collector([NET, slow], tmp_path / "a", store, web, clock=fake.clock).run(
        until=START + 120, sleep=fake.sleep
    )
    assert len(store.watched("test", 0, 2**40)) == 4
    assert len(store.watched("slow", 0, 2**40)) == 2

    fake.now = START
    other = Store(tmp_path / "b.sqlite")
    forced = Collector([slow], tmp_path / "b", other, web, interval=30, clock=fake.clock)
    forced.run(until=START + 120, sleep=fake.sleep)
    polls = other.watched("slow", 0, 2**40)
    other.close()
    assert len(polls) == 4


@pytest.mark.parametrize("compressed", [False, True])
def test_replay_preserves_poll_times(tmp_path: Path, compressed: bool) -> None:
    database = tmp_path / "export.sqlite"
    with closing(sqlite3.connect(database)) as source:
        table = "snapshot_gzip" if compressed else "snapshot"
        encode = gzip.compress if compressed else bytes
        source.execute(f"CREATE TABLE {table} (received_at INTEGER, payload BLOB)")
        source.executemany(
            f"INSERT INTO {table} VALUES (?, ?)",
            [(START + 59, encode(feed(60))), (START, encode(feed(30))), (START + 120, None)],
        )
        source.commit()

    data = tmp_path / "replayed"
    schedule = write_gtfs(tmp_path, GTFS)
    replay(database, schedule, data)
    with closing(Store(data / "live.sqlite")) as store:
        times = store.db.execute("SELECT received_at FROM poll ORDER BY received_at")
        assert times.fetchall() == [(START,), (START + 59,)]
    with pytest.raises(FileExistsError):
        replay(database, schedule, data)
