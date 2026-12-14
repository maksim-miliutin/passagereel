"""The nightly run: close every finished day, then rewrite the site's figures.

python -m passagereel.nightly --data data
"""

import argparse
import logging
import time
from datetime import UTC, datetime
from pathlib import Path

from passagereel.days import close_finished
from passagereel.networks import NETWORKS, Network
from passagereel.publish import PublishError, publish
from passagereel.store import Store
from passagereel.summary import index, summarize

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

    listing = index(data, networks)
    if listing is not None:
        written.append(listing)

    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m passagereel.nightly",
        description="Close the finished days, then write the site's figures.",
    )
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--publish", metavar="REMOTE", help="git remote for the figures branch")
    parser.add_argument("--key", type=Path, help="ssh key allowed to push to that remote")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    now = int(time.time())
    written = nightly(args.data, list(NETWORKS), now)
    log.info("%d files written", len(written))
    if args.publish is None:
        return 0

    day = datetime.fromtimestamp(now, UTC).date().isoformat()
    try:
        publish(args.data / "site", args.publish, f"figures {day}", args.key)
    except PublishError as error:
        log.error("figures not sent: %s", error)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
