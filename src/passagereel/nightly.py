"""The nightly run: close every finished day, then rewrite the site's figures.

python -m passagereel.nightly --data data
"""

import argparse
import logging
import time
from pathlib import Path

from passagereel.days import close_finished
from passagereel.networks import NETWORKS, Network
from passagereel.store import Store
from passagereel.summary import summarize

log = logging.getLogger("passagereel.nightly")


def nightly(data: Path, networks: list[Network], now: int) -> list[Path]:
    """Close what is finished, then summarize every network; returns the files written."""
    store = Store(data / "live.sqlite")
    try:
        written = close_finished(data, store, [n.id for n in networks], now)
    finally:
        store.close()

    for network in networks:
        path = summarize(data, network, now)
        if path is not None:
            written.append(path)

    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.nightly",
        description="Close the finished days, then write the site's figures.",
    )
    parser.add_argument("--data", type=Path, default=Path("data"))
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    written = nightly(args.data, list(NETWORKS), int(time.time()))
    log.info("%d files written", len(written))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
