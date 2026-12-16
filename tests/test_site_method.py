import re
from pathlib import Path

from passagereel import method

SITE = Path(__file__).parent.parent / "site" / "src" / "method.ts"


def test_the_site_explains_the_method_the_collector_applies() -> None:
    # The method page states these numbers to readers; a change on one side only
    # would make the page describe a method the figures were not made with.
    stated = {
        name: int(value)
        for name, value in re.findall(r"^export const ([A-Z]+) = (-?\d+);$", SITE.read_text(), re.M)
    }

    assert stated == {
        "EARLY": method.EARLY,
        "LATE": method.LATE,
        "GAP": method.GAP,
        "STALE": method.STALE,
        "FRESH": method.FRESH,
    }
