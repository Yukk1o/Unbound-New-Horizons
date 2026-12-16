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
out=$tool/out
live=$out/live
ln -s /libraries "$server/libraries"
export JAVA_TOOL_OPTIONS="-Duser.home=/tmp -Djava.awt.headless=true"
stage() { printf '\n[%s] %s\n' "$(date -u +%T)" "$*"; }
finish() {
  local status=$?
  set +e
  for f in "$server"/{logs/latest.log,logs/kubejs/server.log,compat.json,kubejs/exported/ubnh_recipes.json,kubejs/exported/interaction_probe.json} \
           "$out"/{runtime_diff.json,runtime_trend.json,server_errors.json,collect_report.md}; do
    if [[ -f "$f" ]]; then cp "$f" /result/; fi
  done
  for f in index.html cycle_report.json cycle_report.md audit_report.json normalization_coverage.json mob_drops_report.md quest_report.md; do
    if [[ -f "$out/$f" ]]; then cp "$out/$f" /result/static/; fi
    if [[ -f "$live/$f" ]]; then cp "$live/$f" /result/live/; fi
  done
  stage "exit=$status"
  exit "$status"
}
trap finish EXIT
stage "tests"
python -m unittest discover -s "$tool"
stage "prepare"
python "$tool/ci.py" run ci_server "$server" --prepare /release.zip
python "$tool/ci.py" run server_compat "$server"
stage "server and static collection"
python "$tool/ci.py" run ci_server "$server" > /result/console.log 2>&1 &
pid=$!
python "$tool/ci.py" collect --server "$server"
if ! wait "$pid"; then
  tail -60 /result/console.log
  python "$tool/ci.py" run server_log "$server" "$out" || true
  exit 1
fi
python "$tool/ci.py" run server_log "$server" "$out"
stage "runtime comparison"
cd "$tool"
python - <<'PY'
import json
from pathlib import Path
from recipe_graph.runtime.runtime_diff import report
out = Path("out")
message = report(json.loads((out / "ubnh_recipes.json").read_text()), Path("../../kubejs"),
                 out, Path("/work/server/kubejs/exported/ubnh_recipes.json"))
print(message)
with open("/result/summary.md", "a") as f:
    print(message, file=f)
if json.loads((out / "runtime_diff.json").read_text())["status"] != "compared":
    raise SystemExit(1)
PY
previous=()
if [[ -f /previous.json ]]; then previous=(--previous /previous.json --run "$BASELINE"); fi
python ci.py run runtime_trend out/runtime_diff.json "${previous[@]}" --summary "$GITHUB_STEP_SUMMARY"
python ci.py run runtime_graph "$server/kubejs/exported/ubnh_recipes.json"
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
stage "cycle gate"
python ci.py run cycle_gate "$out" "$live" --summary "$GITHUB_STEP_SUMMARY"
exit "$(( static_status || live_status ? 2 : 0 ))"
