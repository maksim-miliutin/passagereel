"""Read every network's feed all day long and keep what it says in the live store.

    python -m passagereel.collect --data data

Each network's schedule is fetched once a day and every distinct version is kept,
since trip ids can change from one version to the next and a closed day has to
be read against the schedule it was collected with. When the network's own server
does not deliver it, the newest copy transport.data.gouv.fr keeps is used instead.
"""

import argparse
import hashlib
import logging
import os
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

from passagereel.feed import FeedError, parse
from passagereel.match import readings
from passagereel.networks import NETWORKS, Network, network
from passagereel.schedule import Schedule, ScheduleError, load
from passagereel.store import Store
from passagereel.web import FETCH_ERRORS, download, get, latest_copy, reason

log = logging.getLogger("passagereel.collect")

SCHEDULE_CHECK = 24 * 3600  # seconds between two fetches of a network's schedule
SCHEDULE_RETRY = 3600  # seconds before trying again after a failed fetch
AHEAD = 36 * 3600  # stop times are loaded this far ahead and reloaded half way through


@dataclass(slots=True)
class Watch:
    """One network as the collector follows it."""

    network: Network
    schedule: Schedule | None = None
    file: str | None = None  # the schedule file the store names for each day
    loaded_until: int = 0
    check_at: float = 0.0
    poll_at: float = 0.0
    digest: bytes | None = None
    feed_time: int | None = None
    pinned: set[date] = field(default_factory=set)


@dataclass(frozen=True, slots=True)
class Web:
    get: Callable[[str], bytes]
    download: Callable[[str, Path], object]


class Collector:
    def __init__(
        self,
        networks: list[Network],
        data: Path,
        store: Store,
        web: Web,
        *,
        interval: int | None = None,  # seconds between polls, instead of each network's own
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.watches = [Watch(n) for n in networks]
        self.data = data
        self.store = store
        self.web = web
        self.interval = interval
        self.clock = clock

    def run(self, until: float | None = None, sleep: Callable[[float], None] = time.sleep) -> None:
        while until is None or self.clock() < until:
            next_at = self.step()
            sleep(max(0.0, next_at - self.clock()))

    def step(self) -> float:
        """Do whatever is due for every network; returns when something is next due."""
        for watch in self.watches:
            self._check_schedule(watch)
            if watch.schedule is None:
                continue

            if self.clock() >= watch.loaded_until - AHEAD / 2:
                self._load(watch)

            self._pin(watch)
            now = self.clock()
            if now >= watch.poll_at:
                # Keep to the beat, unless the collector has fallen behind it: then
                # start a new beat rather than firing every missed poll at once.
                interval = self.interval or watch.network.interval
                watch.poll_at += interval
                if watch.poll_at <= now:
                    watch.poll_at = now + interval

                self._poll(watch)

        due = [w.poll_at for w in self.watches if w.schedule is not None]
        due += [w.check_at for w in self.watches]

        return min(due)

    def _check_schedule(self, watch: Watch) -> None:
        now = self.clock()
        if now < watch.check_at:
            return

        folder = self.data / watch.network.id / "schedules"
        folder.mkdir(parents=True, exist_ok=True)
        fresh = folder / "download.tmp"
        try:
            self.web.download(watch.network.schedule, fresh)
        except FETCH_ERRORS as error:
            log.warning("%s: schedule not fetched: %s", watch.network.id, reason(error))
            if not self._fetch_copy(watch.network, fresh):
                watch.check_at = now + SCHEDULE_RETRY
                return

        with fresh.open("rb") as file:
            name = hashlib.file_digest(file, "sha256").hexdigest()[:16] + ".zip"

        target = folder / name
        known = target.exists()
        os.replace(fresh, target)
        watch.check_at = now + SCHEDULE_CHECK
        if name == watch.file:
            return

        previous = watch.file
        watch.file = name
        if self._load(watch):
            log.info("%s: schedule %s", watch.network.id, name)
            return

        watch.file = previous
        if not known:
            target.unlink()

    def _fetch_copy(self, network: Network, fresh: Path) -> bool:
        if network.dataset is None or network.resource is None:
            return False

        try:
            url = latest_copy(network.dataset, network.resource, self.web.get)
            if url is None:
                log.warning("%s: transport.data.gouv.fr lists no copy of the schedule", network.id)
                return False

            self.web.download(url, fresh)
        except FETCH_ERRORS as error:
            log.warning("%s: no copy of the schedule fetched: %s", network.id, reason(error))
            return False

        log.info("%s: schedule taken from the copy at %s", network.id, url)

        return True

    def _load(self, watch: Watch) -> bool:
        assert watch.file is not None
        start = int(self.clock())
        path = self.data / watch.network.id / "schedules" / watch.file
        try:
            schedule = load(path, start, start + AHEAD)
        except ScheduleError as error:
            log.error("%s: schedule %s unreadable: %s", watch.network.id, watch.file, error)
            return False

        watch.schedule = schedule
        watch.loaded_until = start + AHEAD

        return True

    def _pin(self, watch: Watch) -> None:
        """Name the schedule for every service day that has begun and is not named yet."""
        assert watch.schedule is not None and watch.file is not None
        today = datetime.fromtimestamp(self.clock(), watch.schedule.zone).date()
        for day in (today - timedelta(days=1), today):
            if day not in watch.pinned:
                self.store.use_schedule(watch.network.id, day, watch.file)
                watch.pinned.add(day)

    def _poll(self, watch: Watch) -> None:
        assert watch.schedule is not None
        net = watch.network.id
        received_at = int(self.clock())
        try:
            payload = self.web.get(watch.network.feed)
        except FETCH_ERRORS as error:
            self.store.poll(net, received_at, error=reason(error))
            log.warning("%s: feed not read: %s", net, reason(error))
            return

        digest = hashlib.sha256(payload).digest()
        if digest == watch.digest:
            self.store.poll(net, received_at, size=len(payload), feed_time=watch.feed_time)
            return

        try:
            snapshot = parse(payload)
        except FeedError as error:
            self.store.poll(net, received_at, error="not a feed", size=len(payload))
            log.warning("%s: %s", net, error)
            return

        if snapshot.differential:
            self.store.poll(net, received_at, error="differential feed", size=len(payload))
            log.error("%s: the feed sends only changes, which this collector cannot read", net)
            return

        rows = self.store.record(net, received_at, readings(watch.schedule, snapshot, received_at))
        self.store.poll(
            net,
            received_at,
            size=len(payload),
            trips=len(snapshot.trips),
            feed_time=snapshot.timestamp,
        )
        watch.digest = digest
        watch.feed_time = snapshot.timestamp
        log.debug("%s: %d trips, %d stops", net, len(snapshot.trips), rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.collect",
        description="Read the networks' feeds without end and keep them in data/live.sqlite.",
    )
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument(
        "--network",
        action="append",
        choices=[n.id for n in NETWORKS],
        help="a network to follow; every one when left out",
    )
    parser.add_argument(
        "--interval", type=int, help="seconds between polls, instead of each network's own"
    )
    parser.add_argument("--verbose", action="store_true", help="log every poll")
    args = parser.parse_args(argv)
    if args.interval is not None and args.interval < 10:
        parser.error("polling more often than every 10 s only loads the servers")

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    args.data.mkdir(parents=True, exist_ok=True)
    chosen = [network(n) for n in args.network] if args.network else list(NETWORKS)
    store = Store(args.data / "live.sqlite")
    collector = Collector(chosen, args.data, store, Web(get, download), interval=args.interval)
    log.info("following %s", ", ".join(n.id for n in chosen))
    try:
        collector.run()
    except KeyboardInterrupt:
        log.info("stopped")
    finally:
        store.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
