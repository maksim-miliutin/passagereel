"""Fetching the open data files, with the errors a long run has to live through."""

import http.client
import shutil
import urllib.error
import urllib.request
from pathlib import Path

AGENT = "passagereel (+https://github.com/maksim-miliutin/passagereel)"

# Everything a fetch can fail with that is the network's fault, not the code's.
FETCH_ERRORS = (OSError, http.client.HTTPException)


def get(url: str, timeout: float = 20) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return bytes(response.read())


def download(url: str, path: Path, timeout: float = 120) -> dict[str, object]:
    """Save a file and say where it came from, when it last changed and how big it is."""
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response, path.open("wb") as file:
        shutil.copyfileobj(response, file)
        modified = response.headers.get("Last-Modified")

    return {"url": url, "last_modified": modified, "bytes": path.stat().st_size}


def reason(error: Exception) -> str:
    if isinstance(error, urllib.error.HTTPError):
        return f"http {error.code}"

    return type(error).__name__
