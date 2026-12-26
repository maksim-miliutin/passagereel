import gzip
import json
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

import pytest
from google.transit import gtfs_realtime_pb2
from samples import GTFS, moment, write_gtfs

from passagereel.networks import network
from passagereel.summary import summarize
from passagereel.zou import ZOU, build

DAY = date(2026, 12, 11)
START = moment(2026, 12, 11, 7, 0)
END = moment(2026, 12, 12, 3, 0)


def database(path: Path, duplicate: bool = False, forecast: bool = False) -> Path:
    with closing(sqlite3.connect(path)) as db:
        db.execute("CREATE TABLE snapshot_gzip(received_at INTEGER,payload BLOB)")
        for minute in [
            -1,
            0,
            1,
            2,
            9,
            10,
            11,
            12,
            29,
            30,
            31,
            44,
            45,
            46,
            1009,
            1010,
            1011,
            1029,
            1030,
            1031,
        ]:
            at = START + minute * 60
            feed = gtfs_realtime_pb2.FeedMessage()
            feed.header.gtfs_realtime_version = "2.0"
            feed.header.timestamp = at
            if minute == 0 or (minute == 1 and not forecast):
                trip = feed.entity.add(id="one").trip_update
                trip.trip.trip_id = "T1"
                trip.trip.start_date = "20261211"
                trip.stop_time_update.add(stop_sequence=1).departure.time = START + 30
                if duplicate:
                    trip.stop_time_update.add(stop_sequence=3).arrival.time = START + 30
            db.execute(
                "INSERT INTO snapshot_gzip VALUES(?,?)",
                (at, gzip.compress(feed.SerializeToString())),
            )
        db.commit()
    return path


def test_repeated_build_counts_one_report_once(tmp_path: Path) -> None:
    source = database(tmp_path / "buffer")
    schedule = write_gtfs(tmp_path, GTFS)
    for _ in range(2):
        build(source, schedule, tmp_path, DAY, END)
    result = summarize(tmp_path, network(ZOU), END)
    assert result
    summary = json.loads(result.read_text("utf-8"))
    assert summary["days"] == 1
    assert sum(line["periods"]["30d"]["measured"] for line in summary["lines"]) == 1


@pytest.mark.parametrize(
    ("duplicate", "forecast", "now", "reason"),
    [
        (True, False, END, "No usable"),
        (False, True, END, "No usable"),
        (False, False, START, "still open"),
    ],
)
def test_bad_day_never_reaches_history(
    tmp_path: Path, duplicate: bool, forecast: bool, now: int, reason: str
) -> None:
    source = database(tmp_path / "buffer", duplicate, forecast)
    with pytest.raises(ValueError, match=reason):
        build(source, write_gtfs(tmp_path, GTFS), tmp_path, DAY, now)
    assert not list(tmp_path.rglob("*.parquet"))


def test_gap_across_midnight_blocks_publication(tmp_path: Path) -> None:
    source = database(tmp_path / "buffer")
    with closing(sqlite3.connect(source)) as db:
        db.execute("DELETE FROM snapshot_gzip WHERE received_at>?", (START + 3600,))
        db.commit()
    with pytest.raises(ValueError, match="80%"):
        build(source, write_gtfs(tmp_path, GTFS), tmp_path, DAY, END)


def test_pages_preserves_other_networks_and_only_installs_json(tmp_path: Path) -> None:
    from passagereel.zou_site import generate, install

    source = database(tmp_path / "buffer")
    history = tmp_path / "history"
    history.mkdir()
    write_gtfs(tmp_path, GTFS).replace(history / "2026-12-12.zip")
    generate(source, history, END)
    folder = history / "site" / ZOU
    (folder / "private.sqlite").write_bytes(b"not for Pages")
    public = tmp_path / "public"
    public.mkdir()
    index = public / "networks.json"
    index.write_text('{"networks":[{"id":"ilevia"}]}')
    for _ in range(2):
        install(history / "site", public)
    items = json.loads(index.read_text("utf-8"))["networks"]
    assert [item["id"] for item in items] == ["ilevia", ZOU]
    assert items[1]["last_day"] == "2026-12-11"
    assert not list(public.rglob("*.sqlite"))
    assert (public / ZOU / "network.json").is_file()
    next((folder / "lines").glob("*.json")).unlink()
    with pytest.raises(ValueError, match="Missing ZOU line"):
        install(history / "site", public)
    assert (public / ZOU / "network.json").is_file()
