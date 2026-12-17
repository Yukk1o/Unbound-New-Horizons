#!/usr/bin/env bash
# Keep the reference on the pack side. Never adopt an artifact from a failing run.
set -euo pipefail
side=$1
[[ "$side" == static || "$side" == live ]] || exit 2
branch=${GITHUB_BASE_REF:-$GITHUB_REF_NAME}
name=recipe-graph-baseline-$side
root="$RUNNER_TEMP/gate-$side"
run=$(gh run list --workflow recipe-graph.yml --branch "$branch" --event push --status success \
  --limit 30 --json databaseId --jq "[.[] | select(.databaseId < $GITHUB_RUN_ID)][0].databaseId // empty")
if [[ -n "$run" ]]; then
  found=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/artifacts" --jq ".artifacts[] | select(.name==\"$name\") | .id")
  if [[ -n "$found" ]]; then
    gh run download "$run" --name "$name" --dir "$root"
    test -s "$root/ci_baseline.json"
    echo "GATE_DIR=$root" >> "$GITHUB_ENV"
    echo "GATE_RUN=$run" >> "$GITHUB_ENV"
    exit 0
  fi
fi
# First run or a pre-migration workflow without this artifact.
echo "GATE_DIR=${RECIPE_CI_BASELINE:?Set the profile baseline directory}/$side" >> "$GITHUB_ENV"
echo "GATE_RUN=profile seed" >> "$GITHUB_ENV"
