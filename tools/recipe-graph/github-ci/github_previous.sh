#!/usr/bin/env bash
# The last completed pack run supplies diagnostics only, including when its gate failed.
set -euo pipefail
case "$1" in
  static) artifact=recipe-graph-cycles-static ;;
  live) artifact=recipe-graph-cycles ;;
  *) exit 2 ;;
esac
branch=${GITHUB_BASE_REF:-$GITHUB_REF_NAME}
previous=$(gh run list --workflow recipe-graph.yml --branch "$branch" --status completed \
  --event push --limit 10 --json databaseId --jq "[.[] | select(.databaseId < $GITHUB_RUN_ID)][0].databaseId // empty" || true)
if [[ -n "$previous" ]] && gh run download "$previous" -n "$artifact" -D "$RUNNER_TEMP/cycles"; then
  echo "CYCLE_BASELINE=$previous" >> "$GITHUB_ENV"
fi
