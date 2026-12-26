import gzip
import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from passagereel.d1 import PAGE, Row, decode, export


def test_export_freezes_last_complete_minute_and_can_repeat(tmp_path: Path) -> None:
    target = tmp_path / "export.db"
    blob = gzip.compress(b"feed")
    rows = [(i, i * 60, blob) for i in range(1, PAGE + 3)]

    def fetch(after: int, end: int) -> list[Row]:
        return [r for r in rows if after < r[0] <= end][:PAGE]

    for _ in range(2):
        assert export(target, fetch, (PAGE + 2) * 60) == PAGE + 1
        with closing(sqlite3.connect(target)) as db:
            assert db.execute("SELECT * FROM snapshot_gzip ORDER BY minute").fetchall() == rows[:-1]


@pytest.mark.parametrize("rows", [[], [(1, 60, b"x")] * 2])
def test_incomplete_export_preserves_previous_file(tmp_path: Path, rows: list[Row]) -> None:
    target = tmp_path / "export.db"
    target.write_bytes(b"old")
    with pytest.raises(ValueError):
        export(target, lambda a, b: rows, 600)
    assert target.read_bytes() == b"old"


def test_decode_checks_the_d1_envelope_and_worker_minute() -> None:
    payload = gzip.compress(b"sample")
    row = {"minute": 3, "received_at": 234, "gz": payload.hex()}
    body = {"success": True, "result": [{"success": True, "results": [row]}]}
    assert decode(json.dumps(body).encode()) == [(3, 234, payload)]
    row["minute"] = 4
    with pytest.raises(ValueError):
        decode(json.dumps(body).encode())
    with pytest.raises(ValueError):
        decode(b'{"success":false}')
