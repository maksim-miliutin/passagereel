import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "deploy" / "fetch-figures.sh"

pytestmark = pytest.mark.skipif(
    os.name == "nt" or shutil.which("bash") is None,
    reason="the script runs on the Linux machine that builds the site",
)


def git(cwd: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def remote(tmp_path: Path) -> Path:
    bare = tmp_path / "remote.git"
    git(tmp_path, "init", "--quiet", "--bare", str(bare))
    return bare


@pytest.fixture
def clone(tmp_path: Path) -> Path:
    folder = tmp_path / "clone"
    folder.mkdir()
    git(folder, "init", "--quiet")
    return folder


def send_figures(tmp_path: Path, remote: Path, files: dict[str, str]) -> None:
    work = tmp_path / "server"
    work.mkdir()
    git(work, "init", "--quiet", "--initial-branch", "figures")
    for name, text in files.items():
        (work / name).parent.mkdir(parents=True, exist_ok=True)
        (work / name).write_text(text, encoding="utf-8")
    git(work, "add", "-A")
    git(work, "-c", "user.name=dev", "-c", "user.email=dev@localhost", "commit", "-qm", "figures")
    git(work, "push", "--quiet", str(remote), "figures")


def fetch(clone: Path, remote: Path, target: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", str(SCRIPT), str(remote), str(target)],
        cwd=clone,
        capture_output=True,
        text=True,
    )


def test_the_figures_land_in_the_folder_and_nothing_else_does(
    tmp_path: Path, remote: Path, clone: Path
) -> None:
    send_figures(
        tmp_path,
        remote,
        {
            "ilevia/network.json": "{}",
            "ilevia/lines/R-1.json": "{}",
            "index.html": "<script>",
        },
    )
    target = clone / "site" / "public" / "data"

    done = fetch(clone, remote, target)

    assert done.returncode == 0, done.stderr
    found = sorted(p.relative_to(target).as_posix() for p in target.rglob("*") if p.is_file())
    assert found == ["ilevia/lines/R-1.json", "ilevia/network.json"]


def test_before_the_first_night_the_site_goes_out_without_figures(
    remote: Path, clone: Path
) -> None:
    target = clone / "data"

    done = fetch(clone, remote, target)

    assert done.returncode == 0, done.stderr
    assert "no figures branch yet" in done.stdout
    assert not target.exists()


def test_a_remote_that_cannot_be_reached_stops_the_build(tmp_path: Path, clone: Path) -> None:
    # The bug this guards: a failed fetch read as "no figures yet" would publish an
    # empty site over the one that had figures.
    done = fetch(clone, tmp_path / "missing.git", clone / "data")

    assert done.returncode != 0
    assert not (clone / "data").exists()
