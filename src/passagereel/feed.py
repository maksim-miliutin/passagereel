"""GTFS-RT trip updates read into plain values, with absent fields kept absent."""

from dataclasses import dataclass
from typing import Any

from google.protobuf.message import DecodeError
from google.transit import gtfs_realtime_pb2


class FeedError(Exception):
    """The bytes are not a GTFS-RT feed."""


@dataclass(frozen=True, slots=True)
class Event:
    time: int | None  # epoch seconds
    delay: int | None  # seconds behind the schedule; negative is early


@dataclass(frozen=True, slots=True)
class Passage:
    sequence: int | None
    stop_id: str | None
    arrival: Event | None
    departure: Event | None
    relationship: str  # SCHEDULED, SKIPPED, NO_DATA, UNSCHEDULED


@dataclass(frozen=True, slots=True)
class TripReport:
    trip_id: str | None
    route_id: str | None
    direction_id: int | None
    start_date: str | None  # YYYYMMDD, the service day
    start_time: str | None
    relationship: str  # SCHEDULED, CANCELED, ADDED and the rest of the spec's list
    vehicle_id: str | None
    timestamp: int | None
    passages: tuple[Passage, ...]


@dataclass(frozen=True, slots=True)
class Snapshot:
    timestamp: int | None
    # A differential feed sends only what changed since the last one, so a trip
    # missing from it has not gone away; nothing here can read such a feed yet.
    differential: bool
    trips: tuple[TripReport, ...]
    vehicles: int
    alerts: int


def parse(payload: bytes) -> Snapshot:
    message = gtfs_realtime_pb2.FeedMessage()
    try:
        message.ParseFromString(payload)
    except DecodeError as error:
        raise FeedError(f"not a gtfs-rt feed: {error}") from error

    # An empty body parses as a valid feed with nothing in it; only the header,
    # which every real feed carries, tells the two apart.
    if not message.HasField("header"):
        raise FeedError("not a gtfs-rt feed: no header")

    header = message.header
    differential = header.incrementality == gtfs_realtime_pb2.FeedHeader.Incrementality.DIFFERENTIAL
    trips = tuple(
        _trip(entity.trip_update) for entity in message.entity if entity.HasField("trip_update")
    )

    return Snapshot(
        timestamp=_int(header, "timestamp"),
        differential=differential,
        trips=trips,
        vehicles=sum(1 for entity in message.entity if entity.HasField("vehicle")),
        alerts=sum(1 for entity in message.entity if entity.HasField("alert")),
    )


def _trip(update: Any) -> TripReport:
    trip = update.trip
    vehicle = update.vehicle if update.HasField("vehicle") else None
    vehicle_id = None
    if vehicle is not None:
        vehicle_id = _text(vehicle, "id") or _text(vehicle, "label")

    return TripReport(
        trip_id=_text(trip, "trip_id"),
        route_id=_text(trip, "route_id"),
        direction_id=_int(trip, "direction_id"),
        start_date=_text(trip, "start_date"),
        start_time=_text(trip, "start_time"),
        relationship=str(
            gtfs_realtime_pb2.TripDescriptor.ScheduleRelationship.Name(trip.schedule_relationship)
        ),
        vehicle_id=vehicle_id,
        timestamp=_int(update, "timestamp"),
        passages=tuple(_passage(stop) for stop in update.stop_time_update),
    )


def _passage(stop: Any) -> Passage:
    return Passage(
        sequence=_int(stop, "stop_sequence"),
        stop_id=_text(stop, "stop_id"),
        arrival=_event(stop, "arrival"),
        departure=_event(stop, "departure"),
        relationship=str(
            gtfs_realtime_pb2.TripUpdate.StopTimeUpdate.ScheduleRelationship.Name(
                stop.schedule_relationship
            )
        ),
    )


def _event(stop: Any, name: str) -> Event | None:
    if not stop.HasField(name):
        return None

    event = getattr(stop, name)

    return Event(time=_int(event, "time"), delay=_int(event, "delay"))


# Protobuf hands back zero or an empty string for a field the feed left out. Read
# that way, a stop with no delay at all becomes a stop exactly on time, which is
# the one mistake this project must not make; so every optional field goes
# through HasField first.
def _int(message: Any, name: str) -> int | None:
    return int(getattr(message, name)) if message.HasField(name) else None


def _text(message: Any, name: str) -> str | None:
    return str(getattr(message, name)) if message.HasField(name) else None
