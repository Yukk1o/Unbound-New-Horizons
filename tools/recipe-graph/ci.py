"""Shared recipe CI stages. Host-specific installation and scheduling stay outside."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import runpy

from recipe_graph.paths import OUT_DIR, TOOL_DIR

COMMANDS = {
    "ci_profile": "recipe_graph.ci_profile",
    "ci_server": "recipe_graph.server.ci_server",
    "collect": "recipe_graph.collection.collect",
    "mcp": "recipe_graph.reporting.mcp_server",
    "diagnose": "recipe_graph.reporting.diagnose",
    "cycle_gate": "recipe_graph.checks.cycle_gate",
    "installer_check": "recipe_graph.server.installer_check",
    "mining": "recipe_graph.sources.mining",
    "mobdrops": "recipe_graph.graph.mobdrops",
    "quest_check": "recipe_graph.checks.quest_check",
    "quests": "recipe_graph.collection.quests",
    "resource_names": "recipe_graph.collection.resource_names",
    "graph_diff": "recipe_graph.runtime.graph_diff",
    "game_resources": "recipe_graph.reporting.game_resources",
    "runtime_diff": "recipe_graph.runtime.runtime_diff",
    "runtime_graph": "recipe_graph.runtime.runtime_graph",
    "runtime_trend": "recipe_graph.runtime.runtime_trend",
    "server_compat": "recipe_graph.server.server_compat",
    "server_log": "recipe_graph.server.server_log",
    "simulate": "recipe_graph.graph.simulate",
    "solidifier": "recipe_graph.adapters.ubnh.solidifier",
    "spawns": "recipe_graph.sources.spawns",
    "structure_loot": "recipe_graph.sources.structure_loot",
    "forestry": "recipe_graph.extensions.forestry",
    "structures": "recipe_graph.graph.structures",
    "visualize": "recipe_graph.reporting.visualize",
}


def step(script, *args, allowed=()):
    print(f"[recipe-ci] {script}", flush=True)
    result = subprocess.run([sys.executable, TOOL_DIR / "ci.py", "run", script, *args])
    if result.returncode and result.returncode not in allowed:
        raise SystemExit(result.returncode)
    return result.returncode


def collect(cfg, out, server, summary, compare):
    from recipe_graph.ci_profile import library
    args = ["--strict", "--out", out]
    if server:
        jar = server / library(cfg) / f"neoforge-{cfg['neoforge']}-universal.jar"
        args.extend(["--mods", server / "mods", "--neoforge", jar])
        if compare:
            args.extend(["--runtime", server / "kubejs/exported" / cfg["exportFile"]])
    elif compare:
        raise ValueError("--compare 需要 --server")
    if summary:
        args.extend(["--github-summary", summary])
    step("collect", *args)


def render(cfg, out, summary=None, *, resources=None):
    graph = out / "recipe_graph.json"
    args = ["--input", out / cfg["exportFile"], "--config", cfg["graph"], "--audit-config", cfg["audit"], "--out", out, "--strict"]
    if summary:
        args.extend(["--github-summary", summary])
    # A drop dependency is a gate failure. Still produce diagnostics before exiting.
    status = step("mobdrops", *args, allowed=(2,))
    view = ["--graph", graph, "--quests", out / "quest_report.json", "--out", out / "index.html", "--strict-drops"]
    view.extend(resources or [])
    if cfg["scenario"]:
        step("simulate", "--graph", graph, "--scenario", cfg["scenario"], "--out", out)
        view.extend(["--simulation", out / "simulation.json"])
    step("quest_check", "--out", out, "--rules", cfg["questRules"], "--audit-config", cfg["audit"],
         "--whitelist", cfg["whitelist"])
    step("visualize", *view)
    return status


def main():
    if sys.argv[1:2] == ["run"]:
        parser = argparse.ArgumentParser(prog=f"{sys.argv[0]} run", description="单独运行检查步骤")
        parser.add_argument("command", choices=COMMANDS)
        name = parser.parse_args(sys.argv[2:3]).command
        sys.argv = [f"{sys.argv[0]} run {name}", *sys.argv[3:]]
        runpy.run_module(COMMANDS[name], run_name="__main__")
        return
    p = argparse.ArgumentParser(description=__doc__, epilog="使用 ci.py run --help 查看单步命令")
    p.add_argument("stage", choices=("static", "collect", "render"))
    p.add_argument("--server", type=Path)
    p.add_argument("--compare", action="store_true")
    p.add_argument("--out", type=Path, default=OUT_DIR)
    p.add_argument("--summary", type=Path, default=os.getenv("GITHUB_STEP_SUMMARY"))
    p.add_argument("--mode", choices=("strict", "incremental"), default="strict")
    p.add_argument("--baseline", type=Path)
    p.add_argument("--baseline-run")
    p.add_argument("--previous", type=Path, help="上次完成的静态报告，仅作趋势对照")
    p.add_argument("--run", help="上次完成的静态报告标识")
    from recipe_graph.reporting import game_resources
    game_resources.options(p)
    args = p.parse_args()
    if args.stage != "static" and (args.mode != "strict" or args.baseline or args.baseline_run or args.previous or args.run):
        p.error("增量参数仅用于 static")
    from recipe_graph.ci_profile import load
    cfg = load()
    if args.stage != "collect" and (args.server or args.compare):
        p.error("--server 和 --compare 仅用于 collect")
    resources = game_resources.forward(args)
    if args.stage == "collect" and resources:
        p.error("游戏资源选项仅用于 static 或 render 导出")
    if args.stage in ("static", "collect"):
        collect(cfg, args.out, args.server, args.summary, args.compare)
    if args.stage != "collect":
        status = render(cfg, args.out, args.summary, resources=resources)
        if args.stage == "static":
            from recipe_graph.checks.cycle_gate import enforce
            status = enforce([args.out], args.summary, args.previous, args.run, mode=args.mode, reference=args.baseline,
                             reference_run=args.baseline_run) or status
        return status


if __name__ == "__main__":
    raise SystemExit(main())
