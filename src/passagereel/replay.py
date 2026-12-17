"""Replay a ZOU snapshot export against the GTFS file for the collection period."""

import argparse
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

from passagereel.collect import Collector, Web
from passagereel.networks import network
from passagereel.store import Store


def replay(database: Path, schedule: Path, data: Path) -> None:
    def copy_schedule(url: str, target: Path) -> None:
        shutil.copyfile(schedule, target)

    def get_feed(url: str) -> bytes:
        if url != zou.feed:
            raise ValueError("An archived schedule is required")
        return payload

    now = 0.0
    payload = b""
    zou = network("zou-express")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as source:
        rows = source.execute(
            "SELECT received_at, payload FROM snapshot WHERE payload IS NOT NULL "
            "ORDER BY received_at"
        )
        data.mkdir(parents=True, exist_ok=False)
        with closing(Store(data / "live.sqlite")) as store:
            collector = Collector(
                [zou], data, store, Web(get_feed, copy_schedule), clock=lambda: now
            )
            for received, body in rows:
                now = float(received)
                payload = bytes(body)
                watch = collector.watches[0]
                watch.poll_at = now
                collector.step()
                if watch.schedule is None:
                    raise ValueError("Cannot load archived schedule")
            valid = store.db.execute("SELECT 1 FROM poll WHERE error IS NULL LIMIT 1")
            if not valid.fetchone():
                raise ValueError("No readable snapshots")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("schedule", type=Path)
    parser.add_argument("data", type=Path)
    args = parser.parse_args()
    replay(args.database, args.schedule, args.data)


if __name__ == "__main__":
    main()
