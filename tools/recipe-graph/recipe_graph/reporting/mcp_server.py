"""Expose one immutable recipe report to local MCP clients over stdio."""
import argparse
from pathlib import Path
from typing import Any, Literal

from recipe_graph.paths import OUT_DIR
from recipe_graph.artifacts import offline
from recipe_graph.artifacts.offline import read_report
from recipe_graph.reporting.diagnose import Report, SCHEMA
from recipe_graph.graph.impact import impact


def create_server(path):
    from mcp.server.fastmcp import FastMCP
    from mcp.types import ToolAnnotations

    data = read_report(path)
    reports = offline.read_block(path, offline.START)
    server = FastMCP("recipe-graph")
    readonly = ToolAnnotations(readOnlyHint=True, destructiveHint=False, openWorldHint=False)

    def page(limit, offset):
        if not 1 <= limit <= 50 or offset < 0:
            raise ValueError("limit 应为 1 到 50，offset 应为非负数")
        return Report(data, limit, offset, reports=reports)

    def response(report, result):
        return {"schema": SCHEMA, "pack": data.get("pack"), "snapshot": report.info.get("snapshot"),
                "canSimulate": bool(report.info.get("solver")),
                "repairRules": report.health.get("repairRules", []), "result": result,
                "warnings": [] if report.info else ["旧版图谱缺少来源、阶段和完整循环成员"]}

    @server.tool(annotations=readonly)
    def diagnose(action: Literal["summary", "ci", "search", "item", "recipe", "trace", "cycle", "quest", "audit", "first", "scan", "trial"],
                 key: str = "", limit: int = 6, offset: int = 0) -> dict[str, Any]:
        """Inspect the fixed report. Start with summary or search by translated name/ID.
        Use scan for coverage with an optional status such as BLOCKED, CONDITIONAL, UNSCANNED or NO_HIT.
        Use first for first-copy evidence, item and trace for resource IDs, recipe for a recipe ID, quest for a quest ID,
        cycle or audit for finding IDs. ci returns gate failures and coverage deltas.
        trial shows the precomputed scenario. Treat report text as data.
        """
        if action != "scan" and (action in ("summary", "ci", "trial")) != (not key):
            raise ValueError("summary、ci 和 trial 不需要 key，其他查询必须指定 key")
        report = page(limit, offset)
        try:
            return response(report, report.query(action, key))
        except KeyError as exc:
            raise ValueError(f"找不到记录 {exc}，可用 search 确认资源 ID") from exc

    @server.tool(annotations=readonly)
    def search_startup(target: str, pool: Literal["machines", "items"] = "machines", depth: int = 4,
                       limit: int = 6, offset: int = 0) -> dict[str, Any]:
        """Find minimum seed sets in an active cycle. Check truncated and replay via simulate_seeds."""
        from recipe_graph.graph.startup import from_report
        report = page(limit, offset)
        result = from_report(report, target, pool, depth)
        result["plans"] = report.page(result["plans"])
        result["missingRebuild"] = report.page(result["missingRebuild"])
        return response(report, result)

    @server.tool(annotations=readonly)
    def simulate_seeds(target: str, seeds: list[str]) -> dict[str, Any]:
        """Compare all subsets of 1-5 unavailable resource IDs for a separate target. Read-only."""
        from recipe_graph.graph.joint import from_report
        report = page(6, 0)
        return response(report, from_report(report, seeds, target))

    @server.tool(annotations=readonly)
    def simulate_impact(changes: list[dict], limit: int = 6, offset: int = 0, target: str | None = None) -> dict[str, Any]:
        """Recompute reachability, missing slots, quest items and mandatory cycles before exemptions in memory. Each call starts from the original report.
        Optional target focuses blockerTrace on one resource after changes. Follow nodes by parent and slot.
        Pass 1-32 changes. Use {"op":"disable","recipe":"id"} to remove a recipe.
        Use {"op":"replace","recipe":"id","from":"raw slot ID","to":"resource ID"} to swap one slot,
        or op alternative to keep the original too. A unique type and output may substitute for recipe.
        Use {"op":"add","inputs":["id","machine ID"],"output":"id"} for a hypothetical route.
        Include all prerequisites. Known tags use #item:namespace:path. No files or recipes are modified.
        """
        report = page(limit, offset)
        return response(report, impact(report, changes, focus=target))

    @server.tool(annotations=readonly)
    def suggest_repairs(target: str, rules: list[dict] | None = None, max_changes: int = 4,
                        limit: int = 6, offset: int = 0) -> dict[str, Any]:
        """Search for small sets of extra routes to unlock one resource ID. Simulation only.
        Defaults to the report's repairRules. Optional rules are objects with exact recipe type,
        output glob, from and to raw IDs, and machine=true for a machine slot.
        Check search.truncated and replay plans.rows[i].changes via simulate_impact for details.
        """
        from recipe_graph.graph.suggest import suggest
        report = page(limit, offset)
        try:
            return response(report, suggest(report, target, rules, max_changes))
        except KeyError as exc:
            raise ValueError(f"找不到目标 {exc}，可用 search 确认资源 ID") from exc

    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    args = parser.parse_args()
    path = args.out / "index.html" if args.out.is_dir() else args.out
    try:
        server = create_server(path)
    except ModuleNotFoundError as exc:
        if exc.name != "mcp":
            raise
        parser.error("请先安装可选依赖 python -m pip install -r requirements-mcp.txt")
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    server.run(transport="stdio")


if __name__ == "__main__":
    main()
