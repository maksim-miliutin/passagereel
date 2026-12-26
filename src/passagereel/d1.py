"""Export a fixed window of the ZOU buffer, in ascending minute order."""

import argparse
import json
import os
import re
import sqlite3
import time
import tomllib
from collections.abc import Callable, Iterator
from contextlib import closing
from http.client import HTTPSConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

from passagereel.web import FETCH_ERRORS

# Even a full page of maximum-size blobs fits in a 5 MiB JSON response.
PAGE = 12
SQL = """
SELECT minute, received_at, hex(payload) AS gz FROM snapshot_gzip
WHERE minute > ? AND minute <= ? AND payload IS NOT NULL
ORDER BY minute LIMIT ?
"""
Row = tuple[int, int, bytes]
Fetch = Callable[[int, int], list[Row]]


def decode(raw: bytes) -> list[Row]:
    body = json.loads(raw)
    if body.get("success") is not True:
        raise ValueError("D1 rejected the request")
    (result,) = body["result"]
    if result.get("success") is not True or len(result["results"]) > PAGE:
        raise ValueError("Invalid D1 page")
    rows = []
    for item in result["results"]:
        minute, received = item["minute"], item["received_at"]
        if type(minute) is not int or type(received) is not int or received // 60 != minute:
            raise ValueError("Invalid D1 timestamp")
        payload = bytes.fromhex(item["gz"])
        if not payload.startswith(b"\x1f\x8b") or len(payload) > 204800:
            raise ValueError("Invalid compressed snapshot")
        rows.append((minute, received, payload))
    return rows


def client(config: Path) -> Fetch:
    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    token = os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch("[0-9a-fA-F]{32}", account) or not token:
        raise ValueError("Check Cloudflare credentials")
    database = UUID(tomllib.loads(config.read_text("utf-8"))["d1_databases"][0]["database_id"])
    path = f"/client/v4/accounts/{account}/d1/database/{database}/query"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    def fetch(after: int, end: int) -> list[Row]:
        body = json.dumps({"sql": SQL, "params": [after, end, PAGE]})
        for attempt in range(4):
            try:
                with closing(HTTPSConnection("api.cloudflare.com", timeout=45)) as conn:
                    conn.request("POST", path, body, headers)
                    response = conn.getresponse()
                    if response.status == 200:
                        return decode(response.read(5 * 1024 * 1024))
                    if response.status != 429 and response.status < 500:
                        raise ValueError(f"D1 query failed (HTTP {response.status})")
            except FETCH_ERRORS:
                if attempt == 3:
                    raise
            if attempt < 3:
                time.sleep(2**attempt)
        raise RuntimeError("D1 unavailable after four attempts")

    return fetch


def snapshots(fetch: Fetch, end: int) -> Iterator[Row]:
    cursor = end - 36 * 60
    while cursor < end:
        rows = fetch(cursor, end)
        for minute, received, payload in rows:
            if not cursor < minute <= end:
                raise ValueError("D1 returned an out-of-order minute")
            yield minute, received, payload
            cursor = minute
        if len(rows) < PAGE:
            break


def export(target: Path, fetch: Fetch, now: int) -> int:
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as folder:
        temp = Path(folder) / "d1.sqlite"
        with closing(sqlite3.connect(temp)) as db:
            db.execute(
                "CREATE TABLE snapshot_gzip(minute INTEGER PRIMARY KEY, "
                "received_at INTEGER NOT NULL, payload BLOB NOT NULL)"
            )
            count = db.executemany(
                "INSERT INTO snapshot_gzip VALUES (?,?,?)", snapshots(fetch, now // 60 - 1)
            ).rowcount
            if not count:
                raise ValueError("No ZOU snapshots in D1")
            db.commit()
        temp.replace(target)
    return count


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    print(
        export(args.target, client(Path("deploy/worker/wrangler.toml")), int(time.time())),
        "snapshots exported",
    )
