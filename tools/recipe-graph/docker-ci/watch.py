"""Poll the trusted fork from cron. Run checked-out code only in disposable Docker workers."""
import argparse
import datetime
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parent
RESULTS = ROOT / "results"
# Deployment settings are owned by the host, never read from the checked-out commit.
HOST = json.loads((ROOT / "host.json").read_text("utf8"))
REMOTE = HOST["remote"]
BRANCH = HOST["branch"]
IMAGE = HOST["image"]
NAME = HOST["container"]
PROFILE = HOST["profile"]
if not re.fullmatch(r"profiles/[\w-]+/[\w.-]+\.json", PROFILE):
    raise ValueError("Invalid profile path")
GIT = ["git", "--git-dir=" + str(ROOT / "repo.git")]


def publish(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    temp.replace(path)


def point(name, dest):
    temp = ROOT / (name + ".next")
    temp.unlink(missing_ok=True)
    temp.symlink_to(dest.relative_to(ROOT))
    temp.replace(ROOT / name)


def revision(offline):
    if not offline:
        head = subprocess.check_output(["git", "ls-remote", "--exit-code", REMOTE, BRANCH],
                                       text=True, timeout=45).split()[0]
        last = ROOT / "status.json"
        if last.exists() and json.loads(last.read_text()).get("commit") == head:
            return head
        subprocess.run(GIT + ["fetch", "--quiet", "--depth=1", REMOTE, "+" + BRANCH + ":refs/heads/build"],
                       check=True, timeout=300)
    return subprocess.check_output(GIT + ["rev-parse", "refs/heads/build"], text=True).strip()


def run(commit):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    result = RESULTS / (stamp + "-" + commit[:12])
    result.mkdir()
    started = time.monotonic()
    state = dict(branch=BRANCH, remote=REMOTE, profile=PROFILE, commit=commit, started=stamp, result=result.name, status="running")
    publish(ROOT / "status.json", state)
    point("latest", result)
    try:
        with tempfile.TemporaryDirectory(dir=ROOT, prefix="job-") as tmp, (result / "job.log").open("w") as log:
            archive = Path(tmp) / "source.tar"
            subprocess.run(GIT + ["archive", "--format=tar", "--output=" + str(archive), commit], check=True)
            command = ["docker", "run", "--rm", "--name", NAME, "--pull=never",
                       "--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
                       "--user", f"{os.getuid()}:{os.getgid()}", "--memory=12g", "--cpus=6", "--pids-limit=1024",
                       "--tmpfs", "/tmp:exec,size=1g", "--tmpfs", "/work:exec,size=4g,mode=1777",
                       "--log-driver=none", "--env", "MINECRAFT_EULA=true",
                       "--env", "RECIPE_CI_PROFILE=/work/src/tools/recipe-graph/" + PROFILE]
            for path, target in [(ROOT / "runtime", "/opt/ci"), (ROOT / "cache/release.zip", "/release.zip"),
                                 (ROOT / "cache/base/libraries", "/libraries"), (archive, "/source.tar"),
                                 (ROOT / "worker.sh", "/worker.sh")]:
                if not path.exists():
                    raise FileNotFoundError(path)
                command.extend(["-v", f"{path}:{target}:ro"])
            # Strict gates can stay red for many commits. Compare against the latest complete pair.
            for prior in sorted(RESULTS.iterdir(), reverse=True):
                if prior == result or not re.fullmatch(r"\d{8}T\d{6}Z-[a-f0-9]{12}", prior.name) or prior.is_symlink():
                    continue
                files = [prior / mode / "cycle_report.json" for mode in ("static", "live")]
                if all(f.is_file() and f.resolve().is_relative_to(prior.resolve()) for f in files):
                    for f in files:
                        command.extend(["-v", f"{f}:/cycles/{f.parent.name}/cycle_report.json:ro"])
                    command.extend(["--env", "CYCLE_BASELINE=" + prior.name])
                    break
            mode = HOST.get("gateMode", "incremental")
            if mode not in ("strict", "incremental"):
                raise ValueError("Invalid gateMode")
            command.extend(["--env", "RECIPE_GATE_MODE=" + mode])
            good = (ROOT / "last-good").resolve()
            if mode == "incremental" and (good / "status.json").is_file():
                metadata = json.loads((good / "status.json").read_text("utf8"))
                if (metadata.get("status") == "success"
                        and all(metadata.get(k) == state[k] for k in ("remote", "branch", "profile"))):
                    for side in ("static", "live"):
                        file = good / side / "ci_baseline.json"
                        if not file.is_file() or not file.resolve().is_relative_to(good):
                            raise ValueError("Missing CI baseline for " + side)
                        command.extend(["-v", f"{file}:/baseline/{side}/ci_baseline.json:ro"])
                    command.extend(["--env", "GATE_BASELINE=" + good.name])
            previous = ROOT / "last-good/runtime_diff.json"
            if previous.is_file():
                command.extend(["-v", f"{previous.resolve()}:/previous.json:ro",
                                "--env", "BASELINE=" + previous.resolve().parent.name])
            command.extend(["-v", f"{result}:/result", IMAGE, "bash", "/worker.sh"])
            try:
                code = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, timeout=1500).returncode
            except subprocess.TimeoutExpired:
                subprocess.run(["docker", "stop", "-t", "10", NAME], timeout=45)
                raise
            state["exitCode"] = code
            manifest = result / "export-name.txt"
            export = manifest.read_text().strip() if manifest.is_file() else ""
            if code == 0 and re.fullmatch(r"[A-Za-z0-9_-]+\.json", export) and all((result / f).is_file() for f in
                                 ["runtime_diff.json", "live/index.html", "static/index.html", export,
                                  "live/ci_baseline.json", "static/ci_baseline.json"]):
                state["status"] = "success"
                point("last-good", result)
    finally:
        if state["status"] != "success":
            state["status"] = "failure"
        state["seconds"] = round(time.monotonic() - started, 1)
        publish(ROOT / "status.json", state)
        publish(result / "status.json", state)
        print(json.dumps(state), flush=True)
    # Own only timestamped job directories. Preserve the last successful baseline.
    jobs = sorted(p for p in RESULTS.iterdir() if re.fullmatch(r"\d{8}T\d{6}Z-[a-f0-9]{12}", p.name)
                  and not p.is_symlink() and p.is_dir())
    for old in jobs[:-5]:
        if old.resolve() != (ROOT / "last-good").resolve():
            shutil.rmtree(old)
    return state["status"] == "success"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="rerun the current branch head")
    parser.add_argument("--offline", action="store_true", help="use the last fetched commit")
    args = parser.parse_args()
    os.umask(0o077)
    os.environ["GIT_TERMINAL_PROMPT"] = "0"
    if not (ROOT / "eula.accepted").is_file():
        raise SystemExit("Missing local Minecraft EULA acceptance")
    RESULTS.mkdir(exist_ok=True)
    with (ROOT / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("CI already running")
            return
        sha = revision(args.offline)
        path = ROOT / "status.json"
        state = json.loads(path.read_text()) if path.exists() else {}
        if not args.force and state.get("commit") == sha and state.get("status") in ("success", "failure"):
            return
        if not run(sha):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
