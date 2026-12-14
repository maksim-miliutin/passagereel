"""Fetching the open data files, with the errors a long run has to live through."""

import http.client
import json
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

AGENT = "passagereel (+https://github.com/maksim-miliutin/passagereel)"

# Everything a fetch can fail with that is the network's fault, not the code's.
FETCH_ERRORS = (OSError, http.client.HTTPException)

# transport.data.gouv.fr keeps a copy of every version of the files it lists.
COPIES = "https://transport.data.gouv.fr/api/datasets/{dataset}"

CHUNK = 64 * 1024


class Readable(Protocol):
    # read1 hands back what has come so far instead of waiting for a whole chunk,
    # so a trickling server cannot hold the deadline off by a chunk's worth of time.
    def read1(self, size: int = -1, /) -> bytes: ...


def get(url: str, timeout: float = 20, deadline: float = 25) -> bytes:
    """A whole answer, or TimeoutError when it takes longer than deadline seconds in all."""
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    parts: list[bytes] = []
    with urllib.request.urlopen(request, timeout=timeout) as response:
        copy(response, parts.append, deadline)

    return b"".join(parts)


def download(
    url: str, path: Path, timeout: float = 120, deadline: float = 300
) -> dict[str, object]:
    """Save a file and say where it came from, when it last changed and how big it is.

    A server that trickles the file is given up on after deadline seconds: the
    collector reads every feed in one loop, and must not stop for hours behind it.
    """
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response, path.open("wb") as file:
        copy(response, file.write, deadline)
        modified = response.headers.get("Last-Modified")

    return {"url": url, "last_modified": modified, "bytes": path.stat().st_size}


def copy(
    source: Readable,
    sink: Callable[[bytes], object],
    deadline: float,
    clock: Callable[[], float] = time.monotonic,
) -> None:
    end = clock() + deadline
    while chunk := source.read1(CHUNK):
        sink(chunk)
        if clock() > end:
            raise TimeoutError(f"still reading after {deadline:g} s")


def latest_copy(dataset: str, resource: int, fetch: Callable[[str], bytes]) -> str | None:
    """The address of the newest copy transport.data.gouv.fr keeps of a resource."""
    try:
        listing = json.loads(fetch(COPIES.format(dataset=dataset)))
        copies = [
            (item["payload"]["download_datetime"], item["payload"]["permanent_url"])
            for item in listing["history"]
            if item.get("resource_id") == resource
            and isinstance(item.get("payload"), dict)
            and item["payload"].get("permanent_url")
            and item["payload"].get("download_datetime")
        ]
    except (ValueError, KeyError, TypeError, AttributeError):
        return None

    return str(max(copies)[1]) if copies else None


def reason(error: Exception) -> str:
    if isinstance(error, urllib.error.HTTPError):
        return f"http {error.code}"

    return type(error).__name__
