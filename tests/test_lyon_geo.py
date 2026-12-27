from passagereel.lyon_geo import Boundaries


def test_exclude_holes_and_ambiguous_points() -> None:
    bounds = Boundaries()
    outer = [(4, 45), (4.1, 45), (4.1, 45.1), (4, 45.1), (4, 45)]
    hole = [(4, 45), (4.01, 45), (4.01, 45.01), (4, 45.01), (4, 45)]
    bounds.add("a", {"type": "MultiPolygon", "coordinates": [[outer, hole]]})
    assert bounds.locate(4.005, 45.005) is None
    assert bounds.locate(4.05, 45.05) == "a"
    bounds.add("b", {"type": "Polygon", "coordinates": [outer]})
    assert bounds.locate(4.05, 45.05) is None
