#!/usr/bin/env bash
# Puts the JSON files of the figures branch under a folder, for the site build.
#
#   bash deploy/fetch-figures.sh REMOTE FOLDER
#
# Run inside a clone. No figures branch yet (before the server's first night) is
# fine: the site goes out without figures and says so. Any other failure stops the
# build, so a failed fetch never replaces the published site with an empty one.
set -euo pipefail

remote="${1:?which remote}"
target="${2:?which folder}"

status=0
git ls-remote --exit-code --heads "$remote" figures > /dev/null || status=$?
if [ "$status" -eq 2 ]; then
	echo "no figures branch yet: the site goes out without figures"
	exit 0
fi
if [ "$status" -ne 0 ]; then
	echo "could not reach $remote" >&2
	exit "$status"
fi

git fetch --quiet --depth 1 "$remote" figures
mkdir -p "$target"
git archive FETCH_HEAD | tar -x -C "$target"

# The site serves figures and nothing else: any other file on the branch stays out.
find "$target" -type f ! -name '*.json' -delete
echo "$(find "$target" -type f | wc -l | tr -d ' ') figure files"
