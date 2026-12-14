import re

import pytest

from passagereel.networks import NETWORKS, network


def test_every_network_has_a_distinct_id_fit_for_a_folder_name() -> None:
    ids = [n.id for n in NETWORKS]

    assert len(ids) == len(set(ids))
    assert all(re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", i) for i in ids)


def test_every_address_is_https() -> None:
    for n in NETWORKS:
        assert all(url.startswith("https://") for url in (n.schedule, n.feed, n.source)), n.id


def test_a_network_is_found_by_its_id() -> None:
    assert network("tbm").name == "TBM (Bordeaux)"


def test_an_unknown_network_names_the_known_ones() -> None:
    with pytest.raises(KeyError, match="ilevia"):
        network("lyon")


def test_every_network_names_where_its_schedule_copies_are_and_a_fair_interval() -> None:
    for n in NETWORKS:
        assert n.dataset is not None and re.fullmatch(r"[0-9a-f]{24}", n.dataset), n.id
        assert n.resource is not None and n.resource > 0, n.id
        assert 10 <= n.interval <= 120, n.id


def test_every_network_names_the_place_people_choose_it_by() -> None:
    places = [n.place for n in NETWORKS]

    assert all(p.strip() == p and p for p in places)
    assert len(places) == len(set(places))
