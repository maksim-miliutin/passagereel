from typing import Any

import pytest
from google.transit import gtfs_realtime_pb2

from passagereel.feed import Event, FeedError, parse


def message(timestamp: int = 1_765_000_000) -> Any:
    feed = gtfs_realtime_pb2.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    feed.header.timestamp = timestamp

    return feed


def update(feed: Any, trip_id: str) -> Any:
    entity = feed.entity.add()
    entity.id = trip_id
    entity.trip_update.trip.trip_id = trip_id

    return entity.trip_update


def test_an_absent_delay_is_not_read_as_zero() -> None:
    feed = message()
    stop = update(feed, "T1").stop_time_update.add()
    stop.stop_sequence = 1
    stop.arrival.time = 1_765_000_100

    passage = parse(feed.SerializeToString()).trips[0].passages[0]

    assert passage.arrival == Event(time=1_765_000_100, delay=None)
    assert passage.departure is None


def test_a_time_and_a_delay_are_both_kept() -> None:
    feed = message()
    stop = update(feed, "T1").stop_time_update.add()
    stop.stop_sequence = 2
    stop.departure.time = 1_765_000_200
    stop.departure.delay = -40

    passage = parse(feed.SerializeToString()).trips[0].passages[0]

    assert passage.departure == Event(time=1_765_000_200, delay=-40)


def test_a_cancelled_trip_and_a_skipped_stop_keep_their_status() -> None:
    feed = message()
    cancelled = update(feed, "T1")
    cancelled.trip.schedule_relationship = gtfs_realtime_pb2.TripDescriptor.CANCELED
    running = update(feed, "T2")
    skipped = running.stop_time_update.add()
    skipped.stop_sequence = 3
    skipped.schedule_relationship = gtfs_realtime_pb2.TripUpdate.StopTimeUpdate.SKIPPED

    trips = parse(feed.SerializeToString()).trips

    assert trips[0].relationship == "CANCELED"
    assert trips[1].relationship == "SCHEDULED"
    assert trips[1].passages[0].relationship == "SKIPPED"


def test_trip_fields_the_feed_leaves_out_stay_empty() -> None:
    feed = message()
    update(feed, "T1")

    trip = parse(feed.SerializeToString()).trips[0]

    assert trip.trip_id == "T1"
    assert trip.direction_id is None
    assert trip.start_date is None
    assert trip.vehicle_id is None


def test_the_vehicle_is_named_by_its_label_when_it_has_no_id() -> None:
    feed = message()
    update(feed, "T1").vehicle.label = "bus 412"

    assert parse(feed.SerializeToString()).trips[0].vehicle_id == "bus 412"


def test_vehicles_and_alerts_are_counted_but_not_read() -> None:
    feed = message()
    update(feed, "T1")
    feed.entity.add(id="v").vehicle.trip.trip_id = "T1"
    feed.entity.add(id="a").alert.cause = gtfs_realtime_pb2.Alert.STRIKE

    snapshot = parse(feed.SerializeToString())

    assert (len(snapshot.trips), snapshot.vehicles, snapshot.alerts) == (1, 1, 1)


def test_a_differential_feed_says_so() -> None:
    feed = message()
    feed.header.incrementality = gtfs_realtime_pb2.FeedHeader.DIFFERENTIAL

    assert parse(feed.SerializeToString()).differential


def test_an_empty_body_is_refused() -> None:
    with pytest.raises(FeedError, match="no header"):
        parse(b"")


def test_a_page_that_is_not_protobuf_is_refused() -> None:
    with pytest.raises(FeedError):
        parse(b"<html><body>503 Service Unavailable</body></html>")
