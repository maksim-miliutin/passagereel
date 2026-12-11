"""Watch one network's realtime feed for a few hours and tell whether it can be trusted.

Before any collector is built: how many feed trips match the schedule, how many
scheduled trips get realtime data at all, which fields the feed fills, when passed
stops drop out of it, whether it only repeats the schedule, and how big it is.

    python -m passagereel.probe --network ilevia --hours 3
"""

import argparse
import hashlib
import http.client
import json
import shutil
import time
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

from passagereel.feed import Event, FeedError, Passage, Snapshot, TripReport, parse
from passagereel.networks import NETWORKS, network
from passagereel.schedule import (
    Schedule,
    ScheduleError,
    StopTime,
    day_of,
    load,
    planned,
    service_days,
)

AGENT = "passagereel-probe (+https://github.com/maksim-miliutin/passagereel)"

# A trip the feed gives no service day for is placed on the day whose schedule
# has it running within this many seconds of the moment the feed was read.
SLACK = 2 * 3600

# The design's proposal for on time: at most one minute early, at most five late.
EARLY, LATE = -60, 300

Key = tuple[date | None, str]
Mark = int | str


@dataclass(slots=True)
class Watched:
    """What the feed has said about one trip on one service day."""

    route: str
    in_schedule: bool
    relationships: set[str] = field(default_factory=set)
    vehicle: bool = False
    present: set[Mark] = field(default_factory=set)
    due: dict[Mark, int] = field(default_factory=dict)
    compared: int = 0
    off: int = 0


class Tally:
    def __init__(self, schedule: Schedule) -> None:
        self.schedule = schedule
        self.notes: dict[str, object] = {}

        self.first: int | None = None
        self.last: int | None = None
        self.polls = 0
        self.repeats = 0
        self.failures: Counter[str] = Counter()
        self.sizes: list[int] = []
        self.ages: list[int] = []
        self.counts: list[int] = []
        self.vehicles = 0
        self.alerts = 0
        self.differential = 0
        self.no_trip_id = 0

        self.watched: dict[Key, Watched] = {}
        self.unknown: list[str] = []
        self.days: Counter[str] = Counter()
        self.arrivals: Counter[str] = Counter()
        self.departures: Counter[str] = Counter()
        self.stops: Counter[str] = Counter()
        self.unmatched = 0
        self.gaps: dict[tuple[Key, Mark], int] = {}
        self.dropped: list[int] = []
        self.dropped_untimed = 0
        self.vanished: list[int] = []
        self.previous: set[Key] = set()
        self._index: dict[str, dict[Mark, StopTime]] = {}

    def failed(self, reason: str) -> None:
        self.polls += 1
        self.failures[reason] += 1

    def repeat(self, size: int, received_at: int) -> None:
        """The feed sent the same bytes as last time: a poll, but no news."""
        self._poll(size, received_at)
        self.repeats += 1

    def add(self, snapshot: Snapshot, size: int, received_at: int) -> None:
        self._poll(size, received_at)
        if snapshot.timestamp is not None:
            self.ages.append(received_at - snapshot.timestamp)

        self.counts.append(len(snapshot.trips))
        self.vehicles = max(self.vehicles, snapshot.vehicles)
        self.alerts = max(self.alerts, snapshot.alerts)
        self.differential += snapshot.differential
        self.no_trip_id = max(self.no_trip_id, sum(t.trip_id is None for t in snapshot.trips))

        current: set[Key] = set()
        for report in snapshot.trips:
            key = self._watch(report, received_at)
            if key is not None:
                current.add(key)

        for key in self.previous - current:
            watched = self.watched[key]
            if watched.due:
                self.vanished.append(received_at - max(watched.due.values()))

            watched.present = set()

        self.previous = current

    def report(self, interval: int) -> dict[str, object]:
        seen = list(self.watched.values())
        in_schedule = sum(w.in_schedule for w in seen)
        expected, covered, routes = self._coverage()
        gaps = list(self.gaps.values())
        checked = [w for w in seen if w.compared >= 3]
        echo = [w for w in checked if w.off == 0]
        middle = _summary(self.sizes).get("median", 0)

        return {
            "window": self._window(),
            "notes": self.notes,
            "schedule": {
                "version": self.schedule.version,
                "last_service_day": self._last_day(),
                "stop_passages_on_first_day": self._passages(),
            },
            "polls": {
                "total": self.polls,
                "repeated": self.repeats,
                "failed": dict(self.failures),
            },
            "feed": {
                "bytes": _summary(self.sizes),
                "bytes_per_day_at_interval": middle * 86400 // interval,
                "age_seconds": _summary(self.ages),
                "trip_updates": _summary(self.counts),
                "vehicles_max": self.vehicles,
                "alerts_max": self.alerts,
                "differential_snapshots": self.differential,
            },
            "trips": {
                "seen": len(seen),
                "in_schedule": in_schedule,
                "share_in_schedule": _share(in_schedule, len(seen)),
                "unknown_examples": self.unknown,
                "without_trip_id_max": self.no_trip_id,
                "service_day": dict(self.days),
                "relationships": dict(Counter(r for w in seen for r in w.relationships)),
                "with_vehicle": sum(w.vehicle for w in seen),
            },
            "coverage": {
                "expected": expected,
                "seen": covered,
                "share": _share(covered, expected),
                "worst_routes": routes[:10],
            },
            "stops": {
                "relationships": dict(self.stops),
                "arrival": dict(self.arrivals),
                "departure": dict(self.departures),
                "not_in_schedule": self.unmatched,
            },
            "versus_schedule": {
                "stops": len(gaps),
                "seconds": _summary(gaps),
                "share_on_time": _share(sum(EARLY <= g <= LATE for g in gaps), len(gaps)),
                "over_one_hour": sum(abs(g) > 3600 for g in gaps),
            },
            "schedule_echo": {
                "trips_checked": len(checked),
                "never_off_schedule": len(echo),
                "checked_with_vehicle": sum(w.vehicle for w in checked),
                "never_off_with_vehicle": sum(w.vehicle for w in echo),
            },
            "dropped_stops": {
                "count": len(self.dropped),
                "seconds_after_due": _summary(self.dropped),
                "share_before_due": _share(sum(d < 0 for d in self.dropped), len(self.dropped)),
                "without_time": self.dropped_untimed,
            },
            "vanished_trips": {
                "count": len(self.vanished),
                "seconds_after_last_due": _summary(self.vanished),
            },
        }

    def _poll(self, size: int, received_at: int) -> None:
        self.polls += 1
        self.sizes.append(size)
        self.first = received_at if self.first is None else self.first
        self.last = received_at

    def _watch(self, report: TripReport, received_at: int) -> Key | None:
        if report.trip_id is None:
            return None

        day, source = self._day(report.trip_id, report.start_date, received_at)
        key = (day, report.trip_id)
        watched = self.watched.get(key)
        if watched is None:
            trip = self.schedule.trips.get(report.trip_id)
            route_id = report.route_id or (trip.route_id if trip else "")
            watched = Watched(
                route=self.schedule.routes.get(route_id, route_id),
                in_schedule=trip is not None,
            )
            self.watched[key] = watched
            self.days[source] += 1
            if trip is None and len(self.unknown) < 10:
                self.unknown.append(report.trip_id)

        watched.relationships.add(report.relationship)
        watched.vehicle = watched.vehicle or report.vehicle_id is not None

        index = self._stops(report.trip_id, day)
        present: set[Mark] = set()
        for passage in report.passages:
            self.arrivals[_kind(passage.arrival)] += 1
            self.departures[_kind(passage.departure)] += 1
            self.stops[passage.relationship] += 1

            mark: Mark | None = (
                passage.sequence if passage.sequence is not None else passage.stop_id
            )
            if mark is None:
                continue

            present.add(mark)
            stop = _find(index, passage)
            if index and stop is None:
                self.unmatched += 1

            found = self._reported(passage, stop, day)
            if found is None:
                continue

            moment, due = found
            watched.due[mark] = moment
            if due is None:
                continue

            gap = moment - due
            self.gaps[key, mark] = gap
            watched.compared += 1
            watched.off += gap != 0

        for mark in watched.present - present:
            if mark in watched.due:
                self.dropped.append(received_at - watched.due[mark])
            else:
                self.dropped_untimed += 1

        watched.present = present

        return key

    def _day(
        self, trip_id: str, start_date: str | None, received_at: int
    ) -> tuple[date | None, str]:
        if start_date is not None:
            try:
                return day_of(start_date), "feed"
            except ScheduleError:
                return None, "unknown"

        today = datetime.fromtimestamp(received_at, self.schedule.zone).date()
        for day in (today, today - timedelta(days=1)):
            span = self.schedule.span(trip_id, day)
            if span is not None and span[0] - SLACK <= received_at <= span[1] + SLACK:
                return day, "guessed"

        return None, "unknown"

    def _stops(self, trip_id: str, day: date | None) -> dict[Mark, StopTime]:
        if day is None or not self.schedule.runs(trip_id, day):
            return {}

        index = self._index.get(trip_id)
        if index is None:
            index = {}
            for stop in self.schedule.stop_times.get(trip_id, ()):
                index.setdefault(stop.sequence, stop)
                index.setdefault(stop.stop_id, stop)

            self._index[trip_id] = index

        return index

    def _reported(
        self, passage: Passage, stop: StopTime | None, day: date | None
    ) -> tuple[int, int | None] | None:
        """The moment the feed gives for a stop, and the planned moment it is set against."""
        pairs = (
            (passage.arrival, stop.arrival if stop else None),
            (passage.departure, stop.departure if stop else None),
        )
        for event, plan in pairs:
            if event is None:
                continue

            if plan is None and stop is not None:
                plan = planned(stop)

            due = self.schedule.due(day, plan) if day is not None and plan is not None else None
            if event.time is not None:
                return event.time, due

            if event.delay is not None and due is not None:
                return due + event.delay, due

        return None

    def _coverage(self) -> tuple[int, int, list[dict[str, object]]]:
        """Scheduled trips due entirely inside the watched window, and how many the feed had."""
        if self.first is None or self.last is None:
            return 0, 0, []

        expected = covered = 0
        routes: dict[str, list[int]] = {}
        for day in service_days(self.schedule.zone, self.first, self.last):
            for trip_id in self.schedule.trips_on(day):
                span = self.schedule.span(trip_id, day)
                if span is None or span[0] < self.first or span[1] > self.last:
                    continue

                route_id = self.schedule.trips[trip_id].route_id
                counts = routes.setdefault(self.schedule.routes.get(route_id, route_id), [0, 0])
                counts[0] += 1
                expected += 1
                if (day, trip_id) in self.watched:
                    counts[1] += 1
                    covered += 1

        ordered = sorted(routes.items(), key=lambda item: (item[1][1] / item[1][0], -item[1][0]))
        worst: list[dict[str, object]] = [
            {"route": name, "expected": e, "seen": s, "share": _share(s, e)}
            for name, (e, s) in ordered
        ]

        return expected, covered, worst

    def _window(self) -> dict[str, object]:
        if self.first is None or self.last is None:
            return {}

        zone = self.schedule.zone

        return {
            "start": datetime.fromtimestamp(self.first, zone).isoformat(),
            "end": datetime.fromtimestamp(self.last, zone).isoformat(),
            "hours": round((self.last - self.first) / 3600, 2),
        }

    def _last_day(self) -> str | None:
        days = [week.end for week in self.schedule.weeks.values()]
        days += [day for added in self.schedule.added.values() for day in added]

        return max(days).isoformat() if days else None

    def _passages(self) -> int | None:
        if self.first is None:
            return None

        day = datetime.fromtimestamp(self.first, self.schedule.zone).date()

        return sum(len(self.schedule.stop_times.get(t, ())) for t in self.schedule.trips_on(day))


def _kind(event: Event | None) -> str:
    if event is None:
        return "absent"

    if event.time is not None and event.delay is not None:
        return "both"

    if event.time is not None:
        return "time"

    if event.delay is not None:
        return "delay"

    return "empty"


def _find(index: dict[Mark, StopTime], passage: Passage) -> StopTime | None:
    if passage.sequence is not None and passage.sequence in index:
        return index[passage.sequence]

    if passage.stop_id is not None:
        return index.get(passage.stop_id)

    return None


def _summary(values: list[int]) -> dict[str, int]:
    if not values:
        return {"count": 0}

    ordered = sorted(values)

    def rank(q: float) -> int:
        return ordered[round(q * (len(ordered) - 1))]

    return {
        "count": len(ordered),
        "min": ordered[0],
        "p5": rank(0.05),
        "median": rank(0.5),
        "p95": rank(0.95),
        "max": ordered[-1],
    }


def _share(part: int, whole: int) -> float | None:
    return round(part / whole, 4) if whole else None


@dataclass(frozen=True, slots=True)
class Plan:
    until: int  # epoch seconds
    interval: int  # seconds between polls
    out: Path


def watch(
    tally: Tally,
    fetch: Callable[[], bytes],
    plan: Plan,
    *,
    clock: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Poll the feed until the plan's end or Ctrl+C, writing the report as it goes."""
    previous: bytes | None = None
    saved_at: int | None = None
    bad = 0
    try:
        while clock() < plan.until:
            started = clock()
            received_at = int(started)
            try:
                payload = fetch()
            except (OSError, http.client.HTTPException) as error:
                tally.failed(_reason(error))
                _say(received_at, f"failed: {_reason(error)}")
            else:
                digest = hashlib.sha256(payload).digest()
                if digest == previous:
                    tally.repeat(len(payload), received_at)
                    _say(received_at, f"{len(payload) // 1024} KB, same as before")
                else:
                    try:
                        snapshot = parse(payload)
                    except FeedError as error:
                        tally.failed("not a feed")
                        _say(received_at, f"failed: {error}")
                        if bad < 3:
                            (plan.out / f"bad-{received_at}.bin").write_bytes(payload)
                            bad += 1
                    else:
                        tally.add(snapshot, len(payload), received_at)
                        previous = digest
                        _say(received_at, f"{len(payload) // 1024} KB, {len(snapshot.trips)} trips")
                        if saved_at is None or received_at - saved_at >= 3600:
                            (plan.out / f"feed-{received_at}.pb").write_bytes(payload)
                            saved_at = received_at

            if tally.polls % 20 == 0:
                write_report(plan.out, tally.report(plan.interval))

            sleep(max(0.0, started + plan.interval - clock()))
    except KeyboardInterrupt:
        print("stopped by hand")

    write_report(plan.out, tally.report(plan.interval))


def write_report(out: Path, report: dict[str, object]) -> None:
    text = json.dumps(report, indent=2, ensure_ascii=False)
    (out / "report.json").write_text(text + "\n", encoding="utf-8")


def _reason(error: Exception) -> str:
    if isinstance(error, urllib.error.HTTPError):
        return f"http {error.code}"

    return type(error).__name__


def _say(received_at: int, text: str) -> None:
    print(time.strftime("%H:%M:%S", time.localtime(received_at)), text, flush=True)


def _get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=20) as response:
        return bytes(response.read())


def _download(url: str, path: Path) -> dict[str, object]:
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=120) as response, path.open("wb") as file:
        shutil.copyfileobj(response, file)
        modified = response.headers.get("Last-Modified")

    return {"url": url, "last_modified": modified, "bytes": path.stat().st_size}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.probe",
        description="Watch a GTFS-RT feed against its schedule and write a report.",
    )
    parser.add_argument("--network", default="ilevia", choices=[n.id for n in NETWORKS])
    parser.add_argument("--schedule", help="GTFS zip url, instead of the network's")
    parser.add_argument("--feed", help="GTFS-RT trip updates url, instead of the network's")
    parser.add_argument("--hours", type=float, default=3.0)
    parser.add_argument("--interval", type=int, default=30, help="seconds between polls")
    parser.add_argument("--out", type=Path, help="folder for the report, probe-out/<network>")
    args = parser.parse_args(argv)
    if args.interval < 10:
        parser.error("polling more often than every 10 s only loads the server")

    chosen = network(args.network)
    args.schedule = args.schedule or chosen.schedule
    args.feed = args.feed or chosen.feed
    args.out = args.out or Path("probe-out") / chosen.id
    args.out.mkdir(parents=True, exist_ok=True)
    start = int(time.time())
    until = start + int(args.hours * 3600)

    print("downloading the schedule", flush=True)
    gtfs = args.out / "gtfs.zip"
    try:
        source = _download(args.schedule, gtfs)
        schedule = load(gtfs, start, until)
    except (OSError, http.client.HTTPException, ScheduleError) as error:
        print(f"no schedule: {error}")
        return 1

    print(f"schedule {schedule.version}: {len(schedule.stop_times)} trips can run in the window")

    tally = Tally(schedule)
    tally.notes["schedule_file"] = source
    tally.notes["feed_url"] = args.feed
    tally.notes["interval"] = args.interval
    watch(tally, lambda: _get(args.feed), Plan(until, args.interval, args.out))
    print(f"report written to {args.out / 'report.json'}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
