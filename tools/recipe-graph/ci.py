"""Shared recipe CI stages. Host-specific installation and scheduling stay outside."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from ci_profile import library, load

HERE = Path(__file__).resolve().parent


def step(script, *args, allowed=()):
    print(f"[recipe-ci] {script}", flush=True)
    result = subprocess.run([sys.executable, HERE / script, *args])
    if result.returncode and result.returncode not in allowed:
        raise SystemExit(result.returncode)
    return result.returncode


def collect(cfg, out, server, summary, compare):
    args = ["--strict", "--out", out]
    if server:
        jar = server / library(cfg) / f"neoforge-{cfg['neoforge']}-universal.jar"
        args.extend(["--mods", server / "mods", "--neoforge", jar])
        if compare:
            args.extend(["--runtime", server / "kubejs/exported/ubnh_recipes.json"])
    elif compare:
        raise ValueError("--compare 需要 --server")
    if summary:
        args.extend(["--github-summary", summary])
    step("collect.py", *args)


def render(cfg, out, summary=None):
    graph = out / "recipe_graph.json"
    args = ["--input", out / "ubnh_recipes.json", "--config", cfg["graph"], "--audit-config", cfg["audit"], "--out", out, "--strict"]
    if summary:
        args.extend(["--github-summary", summary])
    # A drop dependency is a gate failure. Still produce diagnostics before exiting.
    status = step("mobdrops.py", *args, allowed=(2,))
    view = ["--graph", graph, "--quests", out / "quest_report.json", "--out", out / "index.html"]
    if cfg["scenario"]:
        step("simulate.py", "--graph", graph, "--scenario", cfg["scenario"], "--out", out)
        view.extend(["--simulation", out / "simulation.json"])
    step("quest_check.py", "--out", out, "--rules", cfg["questRules"], "--audit-config", cfg["audit"],
         "--whitelist", cfg["whitelist"])
    step("visualize.py", *view)
    return status


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("static", "collect", "render"))
    p.add_argument("--server", type=Path)
    p.add_argument("--compare", action="store_true")
    p.add_argument("--out", type=Path, default=HERE / "out")
    p.add_argument("--summary", type=Path, default=os.getenv("GITHUB_STEP_SUMMARY"))
    args = p.parse_args()
    cfg = load()
    if args.stage != "collect" and (args.server or args.compare):
        p.error("--server 和 --compare 仅用于 collect")
    if args.stage in ("static", "collect"):
        collect(cfg, args.out, args.server, args.summary, args.compare)
    if args.stage != "collect":
        status = render(cfg, args.out, args.summary)
        if args.stage == "static":
            from cycle_gate import enforce
            status = enforce([args.out], args.summary) or status
        return status


if __name__ == "__main__":
    raise SystemExit(main())
