"""Setting what a feed says about a trip against what the schedule planned for it."""

from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from passagereel.feed import Passage, Snapshot, TripReport
from passagereel.method import SHIFT, SLACK
from passagereel.schedule import Schedule, ScheduleError, StopTime, day_of, planned

Mark = int | str


@dataclass(frozen=True, slots=True)
class Stops:
    """One trip's scheduled stops, found by sequence or, failing that, by stop id."""

    by_mark: dict[Mark, StopTime]
    first: int | None  # sequence of the trip's first stop

    def find(self, passage: Passage) -> StopTime | None:
        if passage.sequence is not None and passage.sequence in self.by_mark:
            return self.by_mark[passage.sequence]

        if passage.stop_id is not None:
            return self.by_mark.get(passage.stop_id)

        return None


NO_STOPS = Stops({}, None)


@dataclass(frozen=True, slots=True)
class Reading:
    sequence: int
    status: str  # SCHEDULED, SKIPPED, NO_DATA or UNSCHEDULED, as the feed put it
    moment: int | None  # epoch seconds the feed gives for the stop
    side: str | None = None  # arrival or departure: which of the feed's times moment is


@dataclass(frozen=True, slots=True)
class Reported:
    moment: int  # epoch seconds the feed gives
    due: int | None  # the scheduled moment of the same kind, when the stop is known
    side: str  # arrival or departure


@dataclass(frozen=True, slots=True)
class TripReading:
    service_day: date
    trip_id: str
    relationship: str
    vehicle: bool
    stops: tuple[Reading, ...]


def stops_of(schedule: Schedule, trip_id: str) -> Stops:
    by_mark: dict[Mark, StopTime] = {}
    times = schedule.stop_times.get(trip_id, ())
    for stop in times:
        by_mark.setdefault(stop.sequence, stop)
        by_mark.setdefault(stop.stop_id, stop)

    return Stops(by_mark, times[0].sequence if times else None)


def service_day(
    schedule: Schedule, trip_id: str, start_date: str | None, received_at: int
) -> tuple[date | None, str]:
    """The service day a feed trip belongs to, and whether the feed said so or it was guessed."""
    if start_date is not None:
        try:
            return day_of(start_date), "feed"
        except ScheduleError:
            return None, "unknown"

    today = datetime.fromtimestamp(received_at, schedule.zone).date()
    for day in (today, today - timedelta(days=1)):
        span = schedule.span(trip_id, day)
        if span is not None and span[0] - SLACK <= received_at <= span[1] + SLACK:
            return day, "guessed"

    return None, "unknown"


def due_seconds(stop: StopTime, first: bool) -> int | None:
    """The scheduled time a stop is judged by: departure at the first stop, arrival elsewhere."""
    if first and stop.departure is not None:
        return stop.departure

    return planned(stop)


def reported(
    schedule: Schedule, passage: Passage, stop: StopTime | None, day: date | None, first: bool
) -> Reported | None:
    """The moment the feed gives for a stop, and the planned moment it is set against."""
    events = [
        ("arrival", passage.arrival, stop.arrival if stop else None),
        ("departure", passage.departure, stop.departure if stop else None),
    ]
    if first:
        events.reverse()

    for side, event, plan in events:
        if event is None:
            continue

        if plan is None and stop is not None:
            plan = due_seconds(stop, first)

        due = schedule.due(day, plan) if day is not None and plan is not None else None
        if event.time is not None:
            return Reported(event.time, due, side)

        if event.delay is not None and due is not None:
            return Reported(due + event.delay, due, side)

    return None


def readings(schedule: Schedule, snapshot: Snapshot, received_at: int) -> Iterator[TripReading]:
    """Every feed trip that can be placed on a service day, with what it says per stop."""
    for report in snapshot.trips:
        if report.trip_id is None:
            continue

        day, _ = service_day(schedule, report.trip_id, report.start_date, received_at)
        if day is not None:
            day = _settled(schedule, report, report.trip_id, day)

        if day is None:
            continue

        stops = (
            stops_of(schedule, report.trip_id) if schedule.runs(report.trip_id, day) else NO_STOPS
        )
        found: list[Reading] = []
        for passage in report.passages:
            stop = stops.find(passage)
            sequence = passage.sequence
            if sequence is None and stop is not None:
                sequence = stop.sequence

            if sequence is None:
                continue

            given = reported(schedule, passage, stop, day, first=sequence == stops.first)
            found.append(
                Reading(
                    sequence,
                    passage.relationship,
                    given.moment if given else None,
                    given.side if given else None,
                )
            )

        yield TripReading(
            service_day=day,
            trip_id=report.trip_id,
            relationship=report.relationship,
            vehicle=report.vehicle_id is not None,
            stops=tuple(found),
        )


def _settled(schedule: Schedule, report: TripReport, trip_id: str, day: date) -> date | None:
    """The service day whose schedule the feed's times fit; None when no day near it does.

    Some feeds name the day before for a trip they give the times of. A moment more
    than SHIFT seconds from the schedule of the named day moves the trip to the day
    before or after, when it runs then and fits; failing that, the trip is left out
    rather than kept half a day late.
    """
    stops = stops_of(schedule, trip_id)

    def gap(on: date) -> int | None:
        for passage in report.passages:
            stop = stops.find(passage)
            if stop is None:
                continue

            given = reported(schedule, passage, stop, on, first=stop.sequence == stops.first)
            if given is not None and given.due is not None:
                return given.moment - given.due

        return None

    named = schedule.runs(trip_id, day)
    if named:
        off = gap(day)
        if off is None or abs(off) <= SHIFT:
            return day

    for other in (day + timedelta(days=1), day - timedelta(days=1)):
        if schedule.runs(trip_id, other):
            off = gap(other)
            if off is not None and abs(off) <= SHIFT:
                return other

    # A trip the schedule does not run near that day has nothing to be checked against.
    return None if named else day
