"""The live store: what the feeds said about the days not yet closed, one row per stop.

A stop keeps two moments. The last one the feed gave while the stop was still
ahead, and the first one it gave once the stop was behind. Feeds differ: some drop
a stop as soon as the vehicle leaves it, some keep it with the real time, some
keep a stale guess. Keeping both lets the closing of the day choose by method,
not by whichever report happened to come last.
"""

import sqlite3
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from passagereel.match import TripReading
from passagereel.method import STALE

SCHEMA = """
CREATE TABLE IF NOT EXISTS poll (
    network TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    error TEXT,
    bytes INTEGER,
    trips INTEGER,
    feed_time INTEGER,
    PRIMARY KEY (network, received_at)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS day (
    network TEXT NOT NULL,
    service_day TEXT NOT NULL,
    schedule TEXT NOT NULL,
    closed_at INTEGER,
    PRIMARY KEY (network, service_day)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS trip (
    network TEXT NOT NULL,
    service_day TEXT NOT NULL,
    trip_id TEXT NOT NULL,
    relationship TEXT NOT NULL,
    vehicle INTEGER NOT NULL,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    PRIMARY KEY (network, service_day, trip_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS stop (
    network TEXT NOT NULL,
    service_day TEXT NOT NULL,
    trip_id TEXT NOT NULL,
    stop_sequence INTEGER NOT NULL,
    status TEXT NOT NULL,
    ahead INTEGER,
    ahead_at INTEGER,
    behind INTEGER,
    behind_at INTEGER,
    side TEXT,
    PRIMARY KEY (network, service_day, trip_id, stop_sequence)
) WITHOUT ROWID;
"""

UPSERT_TRIP = """
INSERT INTO trip (network, service_day, trip_id, relationship, vehicle, first_seen, last_seen)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO UPDATE SET
    relationship = excluded.relationship,
    vehicle = max(trip.vehicle, excluded.vehicle),
    last_seen = excluded.last_seen
"""

# Once a stop has a moment from behind it, its status and that moment stay: later
# reports about a stop already passed are corrections at best and noise at worst.
UPSERT_STOP = """
INSERT INTO stop (
    network, service_day, trip_id, stop_sequence, status, ahead, ahead_at, behind, behind_at, side
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO UPDATE SET
    status = CASE WHEN stop.behind IS NULL THEN excluded.status ELSE stop.status END,
    ahead = coalesce(excluded.ahead, stop.ahead),
    ahead_at = CASE WHEN excluded.ahead IS NULL THEN stop.ahead_at ELSE excluded.ahead_at END,
    behind = coalesce(stop.behind, excluded.behind),
    behind_at = CASE WHEN stop.behind IS NULL THEN excluded.behind_at ELSE stop.behind_at END,
    side = CASE WHEN stop.behind IS NULL THEN coalesce(excluded.side, stop.side) ELSE stop.side END
"""


@dataclass(frozen=True, slots=True)
class SeenTrip:
    relationship: str
    vehicle: bool


@dataclass(frozen=True, slots=True)
class SeenStop:
    status: str
    ahead: int | None
    ahead_at: int | None
    behind: int | None
    behind_at: int | None
    side: str | None = None  # arrival or departure: which of the feed's times the moments are


class Store:
    def __init__(self, path: Path) -> None:
        self.db = sqlite3.connect(path)
        # WAL lets the nightly closing read while the collector keeps writing.
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=NORMAL")
        self.db.execute("PRAGMA busy_timeout=10000")
        self.db.executescript(SCHEMA)
        # A store made before stops kept their side gains the column; its rows read
        # as of unknown side, and are judged as they were before.
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(stop)")}
        if "side" not in columns:
            self.db.execute("ALTER TABLE stop ADD COLUMN side TEXT")

    def close(self) -> None:
        self.db.close()

    def poll(
        self,
        network: str,
        received_at: int,
        *,
        error: str | None = None,
        size: int | None = None,
        trips: int | None = None,
        feed_time: int | None = None,
    ) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO poll VALUES (?, ?, ?, ?, ?, ?)",
                (network, received_at, error, size, trips, feed_time),
            )

    def record(self, network: str, received_at: int, trips: Iterable[TripReading]) -> int:
        """Write one snapshot's readings; returns how many stop rows it touched."""
        stops = 0
        # Some feeds keep yesterday's trips until long after the day was closed. The
        # day now lives in its file: rows for it here would never be closed again.
        closed = {
            row[0]
            for row in self.db.execute(
                "SELECT service_day FROM day WHERE network = ? AND closed_at IS NOT NULL",
                (network,),
            )
        }
        with self.db:
            for trip in trips:
                day = trip.service_day.isoformat()
                if day in closed:
                    continue

                self.db.execute(
                    UPSERT_TRIP,
                    (
                        network,
                        day,
                        trip.trip_id,
                        trip.relationship,
                        trip.vehicle,
                        received_at,
                        received_at,
                    ),
                )
                for reading in trip.stops:
                    moment = reading.moment
                    ahead = moment is not None and moment >= received_at
                    behind = moment is not None and moment < received_at
                    self.db.execute(
                        UPSERT_STOP,
                        (
                            network,
                            day,
                            trip.trip_id,
                            reading.sequence,
                            reading.status,
                            moment if ahead else None,
                            received_at if ahead else None,
                            moment if behind else None,
                            received_at if behind else None,
                            reading.side,
                        ),
                    )
                    stops += 1

        return stops

    def use_schedule(self, network: str, day: date, schedule: str) -> None:
        """Name the schedule file a day is read against; the first one named stays."""
        with self.db:
            self.db.execute(
                "INSERT OR IGNORE INTO day (network, service_day, schedule) VALUES (?, ?, ?)",
                (network, day.isoformat(), schedule),
            )

    def schedule_for(self, network: str, day: date) -> str | None:
        row = self.db.execute(
            "SELECT schedule FROM day WHERE network = ? AND service_day = ?",
            (network, day.isoformat()),
        ).fetchone()

        return str(row[0]) if row else None

    def open_days(self, network: str) -> list[date]:
        rows = self.db.execute(
            "SELECT service_day FROM day WHERE network = ? AND closed_at IS NULL "
            "ORDER BY service_day",
            (network,),
        )

        return [date.fromisoformat(row[0]) for row in rows]

    def watched(self, network: str, start: int, end: int) -> list[int]:
        """Moments between start and end when the feed answered with something fresh."""
        rows = self.db.execute(
            "SELECT received_at FROM poll WHERE network = ? AND received_at BETWEEN ? AND ? "
            "AND error IS NULL AND (feed_time IS NULL OR received_at - feed_time <= ?) "
            "ORDER BY received_at",
            (network, start, end, STALE),
        )

        return [int(row[0]) for row in rows]

    def trips(self, network: str, day: date) -> dict[str, SeenTrip]:
        rows = self.db.execute(
            "SELECT trip_id, relationship, vehicle FROM trip WHERE network = ? AND service_day = ?",
            (network, day.isoformat()),
        )

        return {row[0]: SeenTrip(row[1], bool(row[2])) for row in rows}

    def stops(self, network: str, day: date) -> dict[tuple[str, int], SeenStop]:
        rows = self.db.execute(
            "SELECT trip_id, stop_sequence, status, ahead, ahead_at, behind, behind_at, side "
            "FROM stop WHERE network = ? AND service_day = ?",
            (network, day.isoformat()),
        )

        return {(row[0], row[1]): SeenStop(*row[2:]) for row in rows}

    def forget(self, network: str, day: date, closed_at: int) -> None:
        """Mark a day closed and drop its rows, which now live in the day's file."""
        key = (network, day.isoformat())
        with self.db:
            self.db.execute("DELETE FROM stop WHERE network = ? AND service_day = ?", key)
            self.db.execute("DELETE FROM trip WHERE network = ? AND service_day = ?", key)
            self.db.execute(
                "UPDATE day SET closed_at = ? WHERE network = ? AND service_day = ?",
                (closed_at, *key),
            )

    def forget_polls(self, network: str, before: int) -> None:
        with self.db:
            self.db.execute(
                "DELETE FROM poll WHERE network = ? AND received_at < ?", (network, before)
            )
