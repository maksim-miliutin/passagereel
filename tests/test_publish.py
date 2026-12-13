import subprocess
from pathlib import Path

import pytest

from passagereel.publish import PublishError, publish


def git(folder: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=folder, check=True, capture_output=True, text=True)

    return done.stdout


@pytest.fixture
def remote(tmp_path: Path) -> Path:
    bare = tmp_path / "remote.git"
    bare.mkdir()
    git(bare, "init", "-q", "--bare")

    return bare


def files_on_branch(remote: Path) -> list[str]:
    return sorted(git(remote, "ls-tree", "-r", "--name-only", "figures").split())


def test_the_figures_arrive_on_their_own_branch(tmp_path: Path, remote: Path) -> None:
    site = tmp_path / "site"
    (site / "ilevia" / "lines").mkdir(parents=True)
    (site / "ilevia" / "network.json").write_text("{}", encoding="utf-8")
    (site / "ilevia" / "lines" / "C3.json").write_text("{}", encoding="utf-8")

    publish(site, str(remote), "figures 2026-12-12")

    assert files_on_branch(remote) == ["ilevia/lines/C3.json", "ilevia/network.json"]
    assert git(remote, "log", "--format=%s", "figures").split("\n")[0] == "figures 2026-12-12"


def test_each_night_replaces_the_branch_with_one_commit(tmp_path: Path, remote: Path) -> None:
    site = tmp_path / "site"
    site.mkdir()
    (site / "old.json").write_text("{}", encoding="utf-8")
    publish(site, str(remote), "figures 2026-12-12")

    (site / "old.json").unlink()
    (site / "new.json").write_text("{}", encoding="utf-8")
    publish(site, str(remote), "figures 2026-12-13")

    assert files_on_branch(remote) == ["new.json"]
    assert git(remote, "rev-list", "--count", "figures").strip() == "1"


def test_a_remote_that_refuses_is_reported(tmp_path: Path) -> None:
    site = tmp_path / "site"
    site.mkdir()
    (site / "a.json").write_text("{}", encoding="utf-8")

    with pytest.raises(PublishError, match="push"):
        publish(site, str(tmp_path / "nowhere.git"), "figures 2026-12-12")


def test_nothing_to_send_is_reported(tmp_path: Path, remote: Path) -> None:
    with pytest.raises(PublishError, match="no figures"):
        publish(tmp_path / "site", str(remote), "figures 2026-12-12")
