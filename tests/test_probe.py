import json
import urllib.error
from datetime import date
from pathlib import Path

import pytest
from google.transit import gtfs_realtime_pb2
from samples import GTFS, moment, write_gtfs

from passagereel.feed import Event, Passage, Snapshot, TripReport
from passagereel.probe import Plan, Tally, main, watch
from passagereel.schedule import Schedule, load


@pytest.fixture
def schedule(tmp_path: Path) -> Schedule:
    return load(write_gtfs(tmp_path, GTFS), moment(2026, 12, 11, 6, 0), moment(2026, 12, 12, 1, 0))


def stop(sequence: int, time: int | None = None, delay: int | None = None) -> Passage:
    return Passage(
        sequence=sequence,
        stop_id=None,
        arrival=Event(time=time, delay=delay),
        departure=None,
        relationship="SCHEDULED",
    )


def trip(
    trip_id: str, *passages: Passage, start_date: str | None = "20261211", vehicle: bool = False
) -> TripReport:
    return TripReport(
        trip_id=trip_id,
        route_id=None,
        direction_id=None,
        start_date=start_date,
        start_time=None,
        relationship="SCHEDULED",
        vehicle_id="412" if vehicle else None,
        timestamp=None,
        passages=passages,
    )


def snapshot(*trips: TripReport) -> Snapshot:
    return Snapshot(timestamp=None, differential=False, trips=trips, vehicles=0, alerts=0)


def section(tally: Tally, name: str) -> dict[str, object]:
    part = tally.report(interval=30)[name]
    assert isinstance(part, dict)

    return part


def test_feed_trips_are_matched_against_the_schedule(schedule: Schedule) -> None:
    tally = Tally(schedule)

    tally.add(snapshot(trip("T1"), trip("GHOST")), 100, moment(2026, 12, 11, 7, 0))

    trips = section(tally, "trips")
    assert (trips["seen"], trips["in_schedule"]) == (2, 1)
    assert trips["unknown_examples"] == ["GHOST"]


def test_coverage_counts_only_trips_due_entirely_inside_the_window(schedule: Schedule) -> None:
    tally = Tally(schedule)

    tally.add(snapshot(trip("T1")), 100, moment(2026, 12, 11, 7, 0))
    tally.add(snapshot(), 100, moment(2026, 12, 11, 7, 50))

    coverage = section(tally, "coverage")
    assert (coverage["expected"], coverage["seen"]) == (2, 1)
    worst = coverage["worst_routes"]
    assert isinstance(worst, list)
    assert worst[0] == {"route": "L5", "expected": 1, "seen": 0, "share": 0.0}


def test_a_delay_without_a_time_is_set_against_the_schedule(schedule: Schedule) -> None:
    tally = Tally(schedule)

    tally.add(snapshot(trip("T1", stop(3, delay=120))), 100, moment(2026, 12, 11, 7, 5))

    versus = section(tally, "versus_schedule")
    assert versus["stops"] == 1
    assert versus["seconds"] == {
        "count": 1,
        "min": 120,
        "p5": 120,
        "median": 120,
        "p95": 120,
        "max": 120,
    }


def test_a_stop_with_neither_time_nor_delay_does_not_count_as_on_time(
    schedule: Schedule,
) -> None:
    tally = Tally(schedule)

    tally.add(snapshot(trip("T1", stop(3))), 100, moment(2026, 12, 11, 7, 5))

    assert section(tally, "versus_schedule")["stops"] == 0
    assert section(tally, "stops")["arrival"] == {"empty": 1}


def test_a_trip_that_only_repeats_the_schedule_is_flagged(schedule: Schedule) -> None:
    tally = Tally(schedule)
    on_paper = moment(2026, 12, 11, 7, 10)
    late = moment(2026, 12, 11, 7, 46)

    for minute in (0, 1, 2):
        received_at = moment(2026, 12, 11, 7, minute)
        echo = trip("T1", stop(3, time=on_paper))
        moving = trip("T3", stop(2, time=late), vehicle=True)
        tally.add(snapshot(echo, moving), 100, received_at)

    echoes = section(tally, "schedule_echo")
    assert (echoes["trips_checked"], echoes["never_off_schedule"]) == (2, 1)
    assert echoes["never_off_with_vehicle"] == 0


def test_a_stop_that_drops_out_is_timed_against_its_last_prediction(schedule: Schedule) -> None:
    tally = Tally(schedule)
    first = stop(1, time=moment(2026, 12, 11, 7, 0, 30))
    last = stop(3, time=moment(2026, 12, 11, 7, 11))

    tally.add(snapshot(trip("T1", first, last)), 100, moment(2026, 12, 11, 7, 4))
    tally.add(snapshot(trip("T1", last)), 100, moment(2026, 12, 11, 7, 5))

    dropped = section(tally, "dropped_stops")
    assert dropped["count"] == 1
    assert dropped["seconds_after_due"] == {
        "count": 1,
        "min": 270,
        "p5": 270,
        "median": 270,
        "p95": 270,
        "max": 270,
    }


def test_a_trip_after_midnight_without_a_service_day_is_placed_on_the_day_before(
    schedule: Schedule,
) -> None:
    tally = Tally(schedule)
    late = trip("LATE", stop(2, delay=60), start_date=None)

    tally.add(snapshot(late), 100, moment(2026, 12, 12, 0, 5))

    assert (date(2026, 12, 11), "LATE") in tally.watched
    assert section(tally, "trips")["service_day"] == {"guessed": 1}
    assert section(tally, "versus_schedule")["stops"] == 1


def test_a_repeated_snapshot_counts_as_a_poll_but_not_as_news(schedule: Schedule) -> None:
    tally = Tally(schedule)

    tally.add(snapshot(trip("T1")), 100, moment(2026, 12, 11, 7, 0))
    tally.repeat(100, moment(2026, 12, 11, 7, 1))

    polls = section(tally, "polls")
    assert (polls["total"], polls["repeated"]) == (2, 1)
    assert section(tally, "trips")["seen"] == 1


def test_watching_goes_on_after_failed_polls_and_writes_a_report(
    schedule: Schedule, tmp_path: Path
) -> None:
    feed = gtfs_realtime_pb2.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    feed.entity.add(id="1").trip_update.trip.trip_id = "T1"
    good = feed.SerializeToString()
    answers: list[bytes | Exception] = [good, good, urllib.error.URLError("down"), b""]

    def fetch() -> bytes:
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer

        return answer

    now = [float(moment(2026, 12, 11, 7, 0))]

    def sleep(seconds: float) -> None:
        now[0] += seconds

    out = tmp_path / "out"
    out.mkdir()
    plan = Plan(until=int(now[0]) + 120, interval=30, out=out)

    watch(Tally(schedule), fetch, plan, clock=lambda: now[0], sleep=sleep)

    report = json.loads((out / "report.json").read_text(encoding="utf-8"))
    assert report["polls"] == {
        "total": 4,
        "repeated": 1,
        "failed": {"URLError": 1, "not a feed": 1},
    }
    assert len(list(out.glob("feed-*.pb"))) == 1
    assert len(list(out.glob("bad-*.bin"))) == 1


@pytest.mark.parametrize(("extra", "interval"), [([], 60), (["--interval", "30"], 30)])
def test_the_probe_reads_a_network_at_its_own_interval_unless_told(
    tmp_path: Path, extra: list[str], interval: int
) -> None:
    gtfs = write_gtfs(tmp_path, GTFS)
    empty = tmp_path / "feed.pb"
    empty.write_bytes(b"")
    out = tmp_path / "out"
    argv = ["--network", "zou-express", "--schedule", gtfs.as_uri(), "--feed", empty.as_uri()]

    assert main([*argv, "--hours", "0", "--out", str(out), *extra]) == 0

    report = json.loads((out / "report.json").read_text(encoding="utf-8"))
    assert report["notes"]["interval"] == interval
