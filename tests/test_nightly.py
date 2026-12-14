import shutil
from datetime import date
from pathlib import Path

from samples import GTFS, moment, write_gtfs

from passagereel.match import Reading, TripReading
from passagereel.networks import Network
from passagereel.nightly import nightly
from passagereel.store import Store

NET = Network("net", "Test", "", "", "Licence Ouverte 2.0", "")
DAY = date(2026, 12, 11)


def test_a_night_closes_the_finished_day_and_writes_the_figures(tmp_path: Path) -> None:
    data = tmp_path / "data"
    schedules = data / "net" / "schedules"
    schedules.mkdir(parents=True)
    shutil.move(write_gtfs(tmp_path, GTFS), schedules / "a.zip")
    store = Store(data / "live.sqlite")
    store.use_schedule("net", DAY, "a.zip")
    for at in range(moment(2026, 12, 11, 6, 30), moment(2026, 12, 11, 8, 0), 60):
        store.poll("net", at, size=1)

    reading = Reading(3, "SCHEDULED", moment(2026, 12, 11, 7, 12))
    store.record(
        "net", moment(2026, 12, 11, 7, 13), [TripReading(DAY, "T1", "SCHEDULED", True, (reading,))]
    )
    store.close()

    written = nightly(data, [NET], moment(2026, 12, 12, 3, 0))

    assert [p.relative_to(data).as_posix() for p in written] == [
        "days/net/2026/2026-12-11.parquet",
        "site/net/network.json",
        "site/networks.json",
    ]
    assert (data / "site" / "net" / "stops.json").is_file()


def test_a_night_with_nothing_finished_writes_nothing(tmp_path: Path) -> None:
    assert nightly(tmp_path, [NET], moment(2026, 12, 12, 3, 0)) == []
