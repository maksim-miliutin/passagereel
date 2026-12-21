"""Rebuild one finished ZOU service day from the D1 export and its timetable."""

import argparse
import shutil
import time
from bisect import bisect_right
from collections import Counter
from contextlib import closing
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo

from passagereel.close import Row, close, finished
from passagereel.days import day_path, write_day
from passagereel.method import GAP, STALE
from passagereel.replay import replay
from passagereel.schedule import load
from passagereel.store import Store

ZOU = "zou-express"
PARIS = ZoneInfo("Europe/Paris")


def checked(rows: list[Row], polls: list[int]) -> list[Row]:
    """Keep only reports witnessed near the event, never a forecast alone."""
    fresh = set(polls)
    times = Counter((r.trip_id, r.reported) for r in rows if r.reported is not None)
    result = []

    def watched(at: int | None) -> bool:
        i = bisect_right(polls, at) if at is not None else 0
        return 0 < i < len(polls) and polls[i] - polls[i - 1] <= GAP

    for row in rows:
        if row.scheduled is not None and not watched(row.scheduled):
            result.append(replace(row, status="not_watched", delay=None))
            continue
        if row.status != "measured":
            result.append(row)
            continue
        at = row.reported
        if (
            not watched(at)
            or row.behind is None
            or row.behind_at not in fresh
            or at is None
            or row.behind_at is None
            or not 0 <= row.behind_at - at <= GAP
            or times[row.trip_id, at] > 1
        ):
            result.append(replace(row, status="no_data", delay=None))
        else:
            result.append(row)
    # Removing a dubious time may leave a trip that only echoes the timetable.
    distinct = {r.trip_id for r in result if r.status == "measured" and r.delay}
    return [
        replace(r, status="echo") if r.status == "measured" and r.trip_id not in distinct else r
        for r in result
    ]


def calculate(data: Path, day: date, now: int) -> list[Row]:
    with closing(Store(data / "live.sqlite")) as store:
        name = store.schedule_for(ZOU, day)
        if name is None:
            raise ValueError(f"No timetable pinned for {day}")
        noon = int(datetime.combine(day, datetime.min.time(), PARIS).timestamp()) + 43200
        schedule = load(data / ZOU / "schedules" / name, noon, noon)
        if not finished(schedule, day, now):
            raise ValueError("Service day is still open")
        rows = close(schedule, store, ZOU, day, name).rows
        polls = [
            int(t)
            for (t,) in store.db.execute(
                "SELECT received_at FROM poll WHERE network=? AND error IS NULL "
                "AND received_at-feed_time BETWEEN 0 AND ? ORDER BY received_at",
                (ZOU, STALE),
            )
        ]
    return checked(rows, polls)


def build(database: Path, timetable: Path, history: Path, day: date, now: int) -> Path:
    with TemporaryDirectory() as folder:
        data = Path(folder) / "replay"
        replay(database, timetable, data)
        rows = calculate(data, day, now)
        due = [r for r in rows if r.scheduled is not None]
        if not any(r.status == "measured" for r in due):
            raise ValueError(f"No usable measurements for {day}")
        if sum(r.status == "not_watched" for r in due) * 5 > len(due):
            raise ValueError(f"Less than 80% of scheduled calls watched on {day}")
        source = data / ZOU / "schedules" / rows[0].schedule
        target = history / ZOU / "schedules" / source.name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        output = day_path(history, ZOU, day)
        write_day(rows, output)
        print(day, Counter(r.status for r in due))
        return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("timetable", type=Path)
    parser.add_argument("history", type=Path)
    parser.add_argument("--day", type=date.fromisoformat)
    args = parser.parse_args()
    now = int(time.time())
    yesterday = datetime.fromtimestamp(now, PARIS).date() - timedelta(days=1)
    build(args.database, args.timetable, args.history, args.day or yesterday, now)
