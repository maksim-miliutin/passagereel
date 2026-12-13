"""Closing a finished service day: every scheduled stop, with what the feed said about it.

A stop ends up with one status:

    measured     the feed gave a moment for it
    echo         the feed gave moments, but for the whole trip only the scheduled ones
    canceled     the feed said the whole trip would not run
    skipped      the feed said the trip would not call at this stop
    no_data      the feed knew the trip but gave nothing usable for this stop
    unseen       the feed never mentioned the trip at all
    not_watched  the collector was not reading the feed when the stop was due

The moment kept for a measured stop is the first one the feed gave once the stop
was behind, or failing that the last one it gave while the stop was still ahead,
provided the feed gave it shortly before the moment it predicts. It is set against
the scheduled time of the same kind, arrival or departure.

A trip whose every measured stop sits on its scheduled time to the second is taken
for a feed that repeats the schedule, not for a trip measured on time: some feeds
send the timetable for trips they do not track, and counting those as on time would
make a network look better the less it knows.
"""

from bisect import bisect_right
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta

from passagereel.match import due_seconds
from passagereel.method import FRESH, GAP
from passagereel.schedule import Schedule, StopTime
from passagereel.store import SeenStop, SeenTrip, Store

# Trips the feed has called off, in the words of the GTFS-RT spec.
CALLED_OFF = ("CANCELED", "DELETED")

# Reports the feed gave about a stop that is expected to be served.
SERVED = ("SCHEDULED", "UNSCHEDULED")


@dataclass(frozen=True, slots=True)
class Row:
    network: str
    service_day: date
    day_type: str  # weekday, saturday, or sunday, which takes in public holidays
    trip_id: str
    route_id: str
    route: str
    direction_id: int | None
    stop_id: str
    stop_sequence: int
    scheduled: int | None  # epoch seconds the stop is judged against
    hour: int | None  # local hour of scheduled
    reported: int | None  # epoch seconds the feed gave
    delay: int | None  # seconds late; negative is early
    status: str
    vehicle: bool
    received_at: int | None  # when the kept moment was read
    # Both moments the store held, so a later change of method can rework old days.
    ahead: int | None
    ahead_at: int | None
    behind: int | None
    behind_at: int | None
    side: str | None  # arrival or departure: which of the feed's times the moments are
    schedule: str  # the schedule file the day was read against


@dataclass(frozen=True, slots=True)
class Closed:
    rows: list[Row]
    added: int  # trips the feed had that the schedule did not


def holidays(year: int) -> set[date]:
    """Public holidays in metropolitan France, outside Alsace and Moselle."""
    easter = _easter(year)

    return {
        date(year, 1, 1),
        easter + timedelta(days=1),
        date(year, 5, 1),
        date(year, 5, 8),
        easter + timedelta(days=39),
        easter + timedelta(days=50),
        date(year, 7, 14),
        date(year, 8, 15),
        date(year, 11, 1),
        date(year, 11, 11),
        date(year, 12, 25),
    }


def day_type(day: date) -> str:
    if day.weekday() == 6 or day in holidays(day.year):
        return "sunday"

    if day.weekday() == 5:
        return "saturday"

    return "weekday"


def finished(schedule: Schedule, day: date, now: int) -> bool:
    """Whether every trip of the day is over, with an hour to spare for late ones."""
    ends = [span[1] for t in schedule.trips_on(day) if (span := schedule.span(t, day))]
    last = max(ends) if ends else schedule.due(day, 30 * 3600)

    return now >= last + 3600


def close(schedule: Schedule, store: Store, network: str, day: date, file: str) -> Closed:
    start = schedule.due(day, 0) - 3600
    end = schedule.due(day, 48 * 3600)
    watched = store.watched(network, start - GAP, end + GAP)
    seen_trips = store.trips(network, day)
    seen_stops = store.stops(network, day)
    kind = day_type(day)

    rows: list[Row] = []
    planned = schedule.trips_on(day)
    for trip_id in planned:
        trip = schedule.trips[trip_id]
        seen = seen_trips.get(trip_id)
        times = schedule.stop_times.get(trip_id, ())
        moments = [
            _scheduled(schedule, day, stop, position == 0) for position, stop in enumerate(times)
        ]
        # A stop without a time of its own was watched if the trip was.
        trip_watched = any(_was_watched(watched, m) for m in moments if m is not None)
        trip_rows: list[Row] = []
        for stop, scheduled in zip(times, moments, strict=True):
            looked = trip_watched if scheduled is None else _was_watched(watched, scheduled)
            held = seen_stops.get((trip_id, stop.sequence))
            status, reported, received_at = _status(seen, held, looked)
            if status == "measured" and held is not None and held.side is not None:
                scheduled = _judged(schedule, day, stop, held.side, scheduled)

            trip_rows.append(
                Row(
                    network=network,
                    service_day=day,
                    day_type=kind,
                    trip_id=trip_id,
                    route_id=trip.route_id,
                    route=schedule.routes.get(trip.route_id, trip.route_id),
                    direction_id=trip.direction_id,
                    stop_id=stop.stop_id,
                    stop_sequence=stop.sequence,
                    scheduled=scheduled,
                    hour=_hour(schedule, scheduled),
                    reported=reported,
                    delay=reported - scheduled
                    if reported is not None and scheduled is not None
                    else None,
                    status=status,
                    vehicle=seen.vehicle if seen else False,
                    received_at=received_at,
                    ahead=held.ahead if held else None,
                    ahead_at=held.ahead_at if held else None,
                    behind=held.behind if held else None,
                    behind_at=held.behind_at if held else None,
                    side=held.side if held else None,
                    schedule=file,
                )
            )

        rows.extend(_echoes(trip_rows))

    return Closed(rows=rows, added=len(set(seen_trips) - set(planned)))


def _echoes(rows: list[Row]) -> list[Row]:
    """Mark a trip's measures as an echo when every one of them is exactly the schedule."""
    delays = [r.delay for r in rows if r.status == "measured" and r.delay is not None]
    if not delays or any(delays):
        return rows

    return [replace(r, status="echo") if r.status == "measured" else r for r in rows]


def _scheduled(schedule: Schedule, day: date, stop: StopTime, first: bool) -> int | None:
    seconds = due_seconds(stop, first)

    return schedule.due(day, seconds) if seconds is not None else None


def _judged(
    schedule: Schedule, day: date, stop: StopTime, side: str, otherwise: int | None
) -> int | None:
    """The scheduled moment of the kind the feed gave: arrival against arrival, departure
    against departure. A feed with departures only would otherwise be set against
    arrivals, and every stop with a scheduled wait would look late by that wait."""
    seconds = stop.arrival if side == "arrival" else stop.departure

    return schedule.due(day, seconds) if seconds is not None else otherwise


def _status(
    trip: SeenTrip | None, stop: SeenStop | None, watched: bool
) -> tuple[str, int | None, int | None]:
    if trip is not None and trip.relationship in CALLED_OFF:
        return "canceled", None, None

    if stop is not None and stop.status == "SKIPPED":
        return "skipped", None, None

    if stop is not None and stop.status in SERVED:
        if stop.behind is not None:
            return "measured", stop.behind, stop.behind_at

        if (
            stop.ahead is not None
            and stop.ahead_at is not None
            and stop.ahead - stop.ahead_at <= FRESH
        ):
            return "measured", stop.ahead, stop.ahead_at

    if not watched:
        return "not_watched", None, None

    return ("no_data" if trip is not None else "unseen"), None, None


def _was_watched(moments: list[int], at: int) -> bool:
    """Whether fresh reads of the feed close in on a moment from both sides."""
    after = bisect_right(moments, at)
    if after == 0 or after == len(moments):
        return False

    return moments[after] - moments[after - 1] <= GAP


def _hour(schedule: Schedule, moment: int | None) -> int | None:
    if moment is None:
        return None

    return datetime.fromtimestamp(moment, schedule.zone).hour


def _easter(year: int) -> date:
    # The anonymous Gregorian algorithm (Meeus, Jones, Butcher).
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    month, day = divmod(h + m - 7 * n + 114, 31)

    return date(year, month, day + 1)
