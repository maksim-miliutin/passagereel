#!/usr/bin/env bash
# Only a successful run of the dedicated main workflow can supply the archive.
set -euo pipefail
case "${1:?archive}" in
    zou-history|zou-site) ;;
    *) exit 2 ;;
esac
run=$(gh run list --workflow zou.yml --branch main --status success --limit 100 \
    --json databaseId,displayTitle,event \
    --jq '[.[] | select(.displayTitle == "ZOU daily figures" and (.event == "schedule" or .event == "workflow_dispatch"))][0].databaseId // empty')
if [[ -z "$run" ]]; then
    echo "No previous completed ZOU report"
    exit 0
fi
gh run download "$run" --name "$1" --dir "${2:?destination}"
