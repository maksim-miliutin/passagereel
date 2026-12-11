"""Small GTFS files for tests, written the way real feeds write them."""

import zipfile
from datetime import UTC, datetime
from pathlib import Path

GTFS = {
    "agency.txt": (
        "agency_id,agency_name,agency_url,agency_timezone\n"
        "A,Test,https://example.org,Europe/Paris\n"
    ),
    "routes.txt": "route_id,route_short_name,route_type\nR1,C3,3\nR2,L5,3\n",
    "trips.txt": (
        "route_id,service_id,trip_id,direction_id\n"
        "R1,WEEK,T1,0\n"
        "R1,WEEK,LATE,1\n"
        "R2,WEEK,T3,0\n"
        "R1,EXTRA,T2,0\n"
    ),
    "calendar.txt": (
        "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n"
        "WEEK,1,1,1,1,1,0,0,20261201,20261231\n"
    ),
    "calendar_dates.txt": ("service_id,date,exception_type\nWEEK,20261225,2\nEXTRA,20261226,1\n"),
    "stop_times.txt": (
        "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n"
        "T1,08:00:00,08:00:00,S1,1\n"
        "T1,,,S2,2\n"
        "T1,08:10:00,08:10:30,S3,3\n"
        "LATE,24:50:00,24:50:00,S1,1\n"
        "LATE,25:10:00,25:10:00,S3,2\n"
        "T3,08:30:00,08:30:00,S4,1\n"
        "T3,08:45:00,08:45:00,S5,2\n"
        "T2,09:00:00,09:00:00,S1,1\n"
        "T2,09:20:00,09:20:00,S3,2\n"
    ),
}


def write_gtfs(directory: Path, files: dict[str, str], folder: str = "", bom: bool = False) -> Path:
    path = directory / "gtfs.zip"
    with zipfile.ZipFile(path, "w") as archive:
        for name, text in files.items():
            data = text.encode("utf-8")
            archive.writestr(folder + name, (b"\xef\xbb\xbf" + data) if bom else data)

    return path


def moment(year: int, month: int, day: int, hour: int, minute: int, second: int = 0) -> int:
    """Epoch seconds of a UTC date and time."""
    return int(datetime(year, month, day, hour, minute, second, tzinfo=UTC).timestamp())
