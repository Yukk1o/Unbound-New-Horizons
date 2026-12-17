#!/bin/bash
# Disposable, non-root worker. No credentials or Docker socket are mounted here.
set -euo pipefail
export HOME=/tmp PATH=/opt/ci/java/bin:/opt/ci/bin:$PATH LD_LIBRARY_PATH=/opt/ci/lib
export PYTHONUTF8=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
export GITHUB_STEP_SUMMARY=/result/summary.md
mkdir -p /work/src /work/server /result/static /result/live
cd /work/src
tar xf /source.tar
tool=$PWD/tools/recipe-graph
server=/work/server
export RECIPE_CI_ARCHIVE=/opt/ci/engines
export_file=$(python "$tool/ci.py" run ci_profile export)
out=$tool/out
live=$out/live
ln -s /libraries "$server/libraries"
export JAVA_TOOL_OPTIONS="-Duser.home=/tmp -Djava.awt.headless=true"
stage() { printf '\n[%s] %s\n' "$(date -u +%T)" "$*"; }
finish() {
  local status=$?
  set +e
  for f in "$server"/{logs/latest.log,logs/kubejs/server.log,compat.json,kubejs/exported/$export_file,kubejs/exported/interaction_probe.json} \
           "$out"/{graph_diff.json,graph_diff.md,runtime_diff.json,runtime_trend.json,server_errors.json,collect_report.md,probe_plan.json}; do
    if [[ -f "$f" ]]; then cp "$f" /result/; fi
  done
  for f in index.html gate.json cycle_report.json cycle_report.md cycle_trend.json ci_baseline.json ci_trend.json ci_trend.md audit_report.json audit_report.md normalization_coverage.json mob_drops_report.md quest_report.md; do
    if [[ -f "$out/$f" ]]; then cp "$out/$f" /result/static/; fi
    if [[ -f "$live/$f" ]]; then cp "$live/$f" /result/live/; fi
  done
  stage "exit=$status"
  exit "$status"
}
trap finish EXIT
stage "tests"
if [[ -f "$tool/scope_engine.py" ]]; then
  python "$tool/ci.py" test
else
  # Older commit archives contain the complete engine.
  env -u RECIPE_CI_PROFILE python -m unittest discover -s "$tool"
fi
stage "prepare"
python "$tool/ci.py" run ci_server "$server" --prepare /release.zip
python "$tool/ci.py" run server_compat "$server"
stage "static collection and conflict samples"
python "$tool/ci.py" collect --server "$server"
stage "server"
if ! python "$tool/ci.py" run ci_server "$server" --conflicts "$out" > /result/console.log 2>&1; then
  tail -60 /result/console.log
  python "$tool/ci.py" run server_log "$server" "$out" || true
  exit 1
fi
python "$tool/ci.py" run server_log "$server" "$out"
stage "runtime comparison"
cd "$tool"
snapshot="$server/kubejs/exported/$export_file"
python ci.py run runtime_diff "$snapshot" --summary "$GITHUB_STEP_SUMMARY"
previous=()
if [[ -f /previous.json ]]; then previous=(--previous /previous.json --run "$BASELINE"); fi
python ci.py run runtime_trend out/runtime_diff.json "${previous[@]}" --summary "$GITHUB_STEP_SUMMARY"
python ci.py run runtime_graph "$snapshot"
stage "static and live graphs"
python ci.py render > /result/static/check.log 2>&1 &
graph_pid=$!
live_status=0
python ci.py render --out "$live" || live_status=$?
static_status=0
wait "$graph_pid" || static_status=$?
if (( static_status )); then tail -40 /result/static/check.log; fi
if (( static_status && static_status != 2 )); then exit "$static_status"; fi
if (( live_status && live_status != 2 )); then exit "$live_status"; fi
printf '%s\n' "$export_file" > /result/export-name.txt
stage "paired graph reconciliation"
python ci.py run graph_diff "$out" --summary "$GITHUB_STEP_SUMMARY"
stage "regression gate"
mode=${RECIPE_GATE_MODE:-incremental}
baseline=()
if [[ "$mode" == incremental ]]; then
  if [[ -n "${GATE_BASELINE:-}" ]]; then
    baseline=(--baseline /baseline --baseline-run "$GATE_BASELINE")
  else
    baseline=(--baseline "$(dirname "$RECIPE_CI_PROFILE")/baseline" --baseline-run "profile seed")
  fi
fi
python ci.py run cycle_gate "$out" "$live" --summary "$GITHUB_STEP_SUMMARY" --previous /cycles --run "${CYCLE_BASELINE:-}" --mode "$mode" "${baseline[@]}"
exit "$(( static_status || live_status ? 2 : 0 ))"
