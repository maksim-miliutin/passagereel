import json

import pytest

from passagereel.web import COPIES, copy, latest_copy


class Trickle:
    """A server answer that comes in small pieces, one clock tick apart."""

    def __init__(self, pieces: int, clock: list[float]) -> None:
        self.left = pieces
        self.clock = clock

    def read1(self, size: int = -1, /) -> bytes:
        self.clock[0] += 1
        if self.left == 0:
            return b""

        self.left -= 1
        return b"x"


def test_an_answer_read_within_the_deadline_is_kept_whole() -> None:
    now = [0.0]
    parts: list[bytes] = []

    copy(Trickle(3, now), parts.append, deadline=10, clock=lambda: now[0])

    assert b"".join(parts) == b"xxx"


def test_a_server_that_trickles_past_the_deadline_is_given_up_on() -> None:
    now = [0.0]

    with pytest.raises(TimeoutError):
        copy(Trickle(100, now), lambda _: None, deadline=5, clock=lambda: now[0])

    assert now[0] < 10


def listing(*items: tuple[int, str, str]) -> bytes:
    history = [
        {"resource_id": r, "payload": {"download_datetime": at, "permanent_url": url}}
        for r, at, url in items
    ]

    return json.dumps({"history": history}).encode()


def test_the_newest_copy_of_the_resource_is_chosen() -> None:
    answer = listing(
        (7, "2026-12-10T00:24:12Z", "https://copy.test/7-old.zip"),
        (8, "2026-12-12T06:00:00Z", "https://copy.test/8.zip"),
        (7, "2026-12-11T06:17:19Z", "https://copy.test/7-new.zip"),
    )
    asked: list[str] = []

    def fetch(url: str) -> bytes:
        asked.append(url)
        return answer

    assert latest_copy("abc", 7, fetch) == "https://copy.test/7-new.zip"
    assert asked == [COPIES.format(dataset="abc")]


@pytest.mark.parametrize(
    "answer",
    [
        b"<html>",
        b"{}",
        b'{"history": "none"}',
        b'{"history": [{"resource_id": 7}]}',
        b'{"history": [7]}',
        listing((8, "2026-12-12T06:00:00Z", "https://copy.test/8.zip")),
    ],
)
def test_an_answer_without_a_usable_copy_gives_none(answer: bytes) -> None:
    assert latest_copy("abc", 7, lambda _: answer) is None
