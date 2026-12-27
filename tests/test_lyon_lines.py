from typing import Any

from passagereel.lyon_lines import line


def test_variants_keep_one_label_and_distinct_destinations() -> None:
    def route(name: str) -> dict[str, Any]:
        return {
            "properties": {
                "nom_destination": name,
                "couleur_hex": "#123456",
                "famille_transport": "BUS",
                "nom_type_ligne": None,
                "type_trace": None,
            }
        }

    rows = [route("Bron"), route("Bron."), route("Lyon")]
    assert line("JD700", rows)["mode"] == "Transport scolaire"
    assert line("C1", rows)["ends"] == ["Bron", "Lyon"]
    assert line("RX", [])["mode"] == "Autre"
