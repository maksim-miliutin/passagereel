"""Sending the site's figures to GitHub, on a branch of their own.

The branch holds one commit, replaced every night: the figures are rebuilt from the
day files each time, so their history would only weigh on the repository.
"""

import logging
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

log = logging.getLogger("passagereel.publish")

BRANCH = "figures"
AUTHOR = ("-c", "user.name=PassageRéel", "-c", "user.email=passagereel@localhost")


class PublishError(Exception):
    """The figures did not reach the remote."""


def publish(site: Path, remote: str, message: str, key: Path | None = None) -> None:
    """Replace the remote's figures branch with the content of the site folder."""
    if not site.is_dir():
        raise PublishError(f"{site}: no figures to send")

    env = dict(os.environ)
    if key is not None:
        # accept-new: the first push from a fresh server would otherwise stop on an
        # unknown host key, with nobody there to answer.
        known = key.parent / "known_hosts"
        env["GIT_SSH_COMMAND"] = (
            f'ssh -i "{key}" -o IdentitiesOnly=yes '
            f'-o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="{known}"'
        )

    with tempfile.TemporaryDirectory(prefix="figures-") as folder:
        work = Path(folder)
        shutil.copytree(site, work, dirs_exist_ok=True)
        _git(work, env, "init", "-q", "-b", BRANCH)
        _git(work, env, "add", "-A")
        _git(work, env, *AUTHOR, "commit", "-q", "-m", message)
        _git(work, env, "push", "-q", "--force", remote, f"{BRANCH}:{BRANCH}")

    log.info("figures sent to %s", remote)


def _git(work: Path, env: dict[str, str], *args: str) -> None:
    try:
        subprocess.run(
            ["git", *args], cwd=work, env=env, check=True, capture_output=True, timeout=300
        )
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode("utf-8", "replace").strip()
        raise PublishError(f"git {' '.join(args)}: {detail}") from error
    except (OSError, subprocess.TimeoutExpired) as error:
        raise PublishError(f"git: {error}") from error
