import pytest

from passagereel.lyon_map import path_part, traces


def test_separate_parts_and_remove_duplicate_vertices() -> None:
    a = [[4.1, 45.6], [4.1, 45.6], [4.2, 45.8]]
    b = [[4.3, 45.8], [4.5, 45.8]]
    assert traces([{"geometry": {"type": "MultiLineString", "coordinates": [a, b]}}]) == [
        [(4.1, 45.6), (4.2, 45.8)],
        [(4.3, 45.8), (4.5, 45.8)],
    ]
    assert traces([]) == []
    with pytest.raises(ValueError):
        path_part([[45.75, 4.9]])
