"""A GTFS schedule: which trips run on a service day and when they are due at each stop."""

import csv
import hashlib
import io
import re
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from pathlib import Path, PurePosixPath
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

REQUIRED = ("agency.txt", "routes.txt", "trips.txt", "stop_times.txt")
HEX = re.compile(r"[0-9A-Fa-f]{6}")
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


class ScheduleError(Exception):
    """The file is not a GTFS schedule this code can read."""


@dataclass(frozen=True, slots=True)
class StopTime:
    sequence: int
    stop_id: str
    # Seconds after noon minus 12 h of the service day, as GTFS counts them, so a
    # trip past midnight runs over 24 h. None where the stop has no time of its own.
    arrival: int | None
    departure: int | None


@dataclass(frozen=True, slots=True)
class Trip:
    trip_id: str
    route_id: str
    service_id: str
    direction_id: int | None


@dataclass(frozen=True, slots=True)
class Week:
    start: date
    end: date
    weekdays: frozenset[int]


@dataclass(slots=True)
class Schedule:
    zone: ZoneInfo
    version: str
    routes: dict[str, str]
    trips: dict[str, Trip]
    # Only for trips that run on the service days the schedule was loaded for.
    stop_times: dict[str, tuple[StopTime, ...]]
    weeks: dict[str, Week]
    added: dict[str, set[date]]
    removed: dict[str, set[date]]

    def runs(self, trip_id: str, day: date) -> bool:
        trip = self.trips.get(trip_id)
        if trip is None:
            return False

        service = trip.service_id
        if day in self.removed.get(service, ()):
            return False

        if day in self.added.get(service, ()):
            return True

        week = self.weeks.get(service)
        if week is None:
            return False

        return week.start <= day <= week.end and day.weekday() in week.weekdays

    def trips_on(self, day: date) -> list[str]:
        return [trip_id for trip_id in self.trips if self.runs(trip_id, day)]

    def due(self, day: date, seconds: int) -> int:
        """The moment, in epoch seconds, that a GTFS time on a service day stands for."""
        # GTFS counts from noon minus 12 h rather than from midnight, so that times
        # keep their wall-clock meaning on the two days a year the clocks change.
        noon = datetime.combine(day, time(12), tzinfo=self.zone)

        return int(noon.timestamp()) - 12 * 3600 + seconds

    def span(self, trip_id: str, day: date) -> tuple[int, int] | None:
        """First and last moments a trip is due, or None if it does not run that day."""
        if not self.runs(trip_id, day):
            return None

        timed = [s for s in self.stop_times.get(trip_id, ()) if planned(s) is not None]
        if not timed:
            return None

        head, tail = timed[0], timed[-1]
        first = head.departure if head.departure is not None else head.arrival
        last = planned(tail)
        if first is None or last is None:
            return None

        return self.due(day, first), self.due(day, last)


def planned(stop: StopTime) -> int | None:
    return stop.arrival if stop.arrival is not None else stop.departure


def seconds(text: str) -> int | None:
    """Seconds in a GTFS time such as 7:05:00 or 25:10:00; None for an empty field."""
    text = text.strip()
    if not text:
        return None

    parts = text.split(":")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise ScheduleError(f"not a gtfs time: {text!r}")

    hours, minutes, secs = (int(p) for p in parts)
    if minutes > 59 or secs > 59:
        raise ScheduleError(f"not a gtfs time: {text!r}")

    return hours * 3600 + minutes * 60 + secs


def day_of(text: str) -> date:
    text = text.strip()
    if len(text) != 8 or not text.isdigit():
        raise ScheduleError(f"not a gtfs date: {text!r}")

    try:
        return date(int(text[:4]), int(text[4:6]), int(text[6:]))
    except ValueError as error:
        raise ScheduleError(f"not a gtfs date: {text!r}") from error


def service_days(zone: ZoneInfo, start: int, end: int) -> list[date]:
    """Service days whose trips can be running between two moments in epoch seconds."""
    first = datetime.fromtimestamp(start, zone).date() - timedelta(days=1)
    last = datetime.fromtimestamp(end, zone).date()

    return [first + timedelta(days=n) for n in range((last - first).days + 1)]


def load(path: Path, start: int, end: int) -> Schedule:
    """Read a GTFS zip, keeping stop times only for trips that can run between start and end.

    Stop times are most of a schedule; keeping all of them would cost far more memory
    than the few days that matter at once.
    """
    try:
        archive = zipfile.ZipFile(path)
    except zipfile.BadZipFile as error:
        raise ScheduleError(f"{path}: not a zip file") from error

    with archive:
        members = _members(archive)
        missing = [name for name in REQUIRED if name not in members]
        if missing:
            raise ScheduleError(f"{path}: no {', '.join(missing)}")

        if "calendar.txt" not in members and "calendar_dates.txt" not in members:
            raise ScheduleError(f"{path}: neither calendar.txt nor calendar_dates.txt")

        try:
            schedule = _read(archive, members, path)
            wanted: set[str] = set()
            for day in service_days(schedule.zone, start, end):
                wanted.update(schedule.trips_on(day))

            schedule.stop_times = _stop_times(archive, members["stop_times.txt"], wanted)
        except KeyError as error:
            raise ScheduleError(f"{path}: a file lacks the column {error.args[0]!r}") from error
        except ValueError as error:
            raise ScheduleError(f"{path}: {error}") from error

    return schedule


@dataclass(frozen=True, slots=True)
class Place:
    name: str
    lat: float | None  # None when stops.txt gives no usable position
    lon: float | None


@dataclass(frozen=True, slots=True)
class Colors:
    background: str | None  # "#rrggbb", None when routes.txt gives no usable colour
    text: str | None


def route_colors(path: Path) -> dict[str, Colors]:
    """Line colours from a GTFS zip, by route id; empty when it has no routes.txt.

    A missing or malformed colour stays None rather than taking the GTFS default
    of white: the site then draws the line in its own colour, which reads on the
    page, instead of a white badge no passenger has ever seen on a bus.
    """
    try:
        archive = zipfile.ZipFile(path)
    except zipfile.BadZipFile as error:
        raise ScheduleError(f"{path}: not a zip file") from error

    with archive:
        members = _members(archive)
        if "routes.txt" not in members:
            return {}

        return {
            row["route_id"]: Colors(
                _colour(row.get("route_color", "")), _colour(row.get("route_text_color", ""))
            )
            for row in _rows(archive, members["routes.txt"])
            if row.get("route_id")
        }


def _colour(value: str) -> str | None:
    return f"#{value.lower()}" if HEX.fullmatch(value) else None


def stop_names(path: Path) -> dict[str, str]:
    """Stop names from a GTFS zip, by stop id; empty when it has no stops.txt."""
    return {stop_id: place.name for stop_id, place in stop_places(path).items()}


def stop_places(path: Path) -> dict[str, Place]:
    """Stop names and positions from a GTFS zip, by stop id; empty without stops.txt.

    A position that is missing, unreadable, out of range or at 0, 0 (a common
    stand-in for "unknown") is left out rather than guessed: a stop put in the
    wrong place would send someone to the wrong street.
    """
    try:
        archive = zipfile.ZipFile(path)
    except zipfile.BadZipFile as error:
        raise ScheduleError(f"{path}: not a zip file") from error

    with archive:
        members = _members(archive)
        if "stops.txt" not in members:
            return {}

        places: dict[str, Place] = {}
        for row in _rows(archive, members["stops.txt"]):
            if not row.get("stop_id"):
                continue

            lat, lon = _position(row.get("stop_lat", ""), row.get("stop_lon", ""))
            places[row["stop_id"]] = Place(row.get("stop_name", ""), lat, lon)

        return places


def _position(lat: str, lon: str) -> tuple[float | None, float | None]:
    try:
        y, x = float(lat), float(lon)
    except ValueError:
        return None, None

    if not (-90 <= y <= 90 and -180 <= x <= 180) or (y == 0 and x == 0):
        return None, None

    return y, x


def _read(archive: zipfile.ZipFile, members: dict[str, str], path: Path) -> Schedule:
    routes = {
        row["route_id"]: row.get("route_short_name") or row.get("route_long_name") or ""
        for row in _rows(archive, members["routes.txt"])
    }
    trips = {
        row["trip_id"]: Trip(
            trip_id=row["trip_id"],
            route_id=row["route_id"],
            service_id=row["service_id"],
            direction_id=int(row["direction_id"]) if row.get("direction_id") else None,
        )
        for row in _rows(archive, members["trips.txt"])
    }

    weeks: dict[str, Week] = {}
    if "calendar.txt" in members:
        for row in _rows(archive, members["calendar.txt"]):
            weeks[row["service_id"]] = Week(
                start=day_of(row["start_date"]),
                end=day_of(row["end_date"]),
                weekdays=frozenset(n for n, name in enumerate(WEEKDAYS) if row[name] == "1"),
            )

    added: dict[str, set[date]] = {}
    removed: dict[str, set[date]] = {}
    if "calendar_dates.txt" in members:
        for row in _rows(archive, members["calendar_dates.txt"]):
            change = added if row["exception_type"] == "1" else removed
            change.setdefault(row["service_id"], set()).add(day_of(row["date"]))

    return Schedule(
        zone=_zone(archive, members["agency.txt"]),
        version=_version(archive, members, path),
        routes=routes,
        trips=trips,
        stop_times={},
        weeks=weeks,
        added=added,
        removed=removed,
    )


def _members(archive: zipfile.ZipFile) -> dict[str, str]:
    # Some networks put the files in a folder inside the zip.
    found: dict[str, str] = {}
    for name in sorted(archive.namelist(), key=lambda n: n.count("/")):
        found.setdefault(PurePosixPath(name).name, name)

    return found


def _rows(archive: zipfile.ZipFile, member: str) -> Iterator[dict[str, str]]:
    with archive.open(member) as raw:
        # utf-8-sig: many French feeds start each file with a byte order mark, which
        # would otherwise stick to the first column name and hide it.
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        reader = csv.reader(text)
        header = [name.strip() for name in next(reader, [])]
        for values in reader:
            if not values:
                continue

            yield {name: value.strip() for name, value in zip(header, values, strict=False)}


def _zone(archive: zipfile.ZipFile, member: str) -> ZoneInfo:
    first = next(_rows(archive, member), {})
    name = first.get("agency_timezone", "")
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ScheduleError(f"agency.txt: unknown time zone {name!r}") from error


def _version(archive: zipfile.ZipFile, members: dict[str, str], path: Path) -> str:
    if "feed_info.txt" in members:
        info = next(_rows(archive, members["feed_info.txt"]), {})
        if info.get("feed_version"):
            return info["feed_version"]

    # No version of its own: the file's hash tells two schedules apart all the same.
    with path.open("rb") as file:
        return "sha256:" + hashlib.file_digest(file, "sha256").hexdigest()[:16]


def _stop_times(
    archive: zipfile.ZipFile, member: str, wanted: set[str]
) -> dict[str, tuple[StopTime, ...]]:
    found: dict[str, list[StopTime]] = {}
    for row in _rows(archive, member):
        trip_id = row["trip_id"]
        if trip_id not in wanted:
            continue

        found.setdefault(trip_id, []).append(
            StopTime(
                sequence=int(row["stop_sequence"]),
                stop_id=row["stop_id"],
                arrival=seconds(row.get("arrival_time", "")),
                departure=seconds(row.get("departure_time", "")),
            )
        )

    return {trip_id: tuple(sorted(s, key=lambda x: x.sequence)) for trip_id, s in found.items()}
