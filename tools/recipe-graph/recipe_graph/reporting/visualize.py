"""Build one offline HTML file from the recipe graph and an optional simulation."""
from recipe_graph.paths import OUT_DIR, WEB_DIR, SETTINGS, PROFILE_DIR, rule_path
import argparse
import json
from pathlib import Path

from recipe_graph.graph.simulate import simulate
from recipe_graph.collection.resource_names import catalog, lookup
from recipe_graph.artifacts import offline
from recipe_graph.reporting import game_resources



def build(graph, scenario=None, quests=None, coverage=None, *, reports=None, game=None):
    stages = {}
    data = {"recipes": {}, "drops": graph["mobSources"], "views": stages}
    data["dropCounts"] = graph.get("dropCounts", {})
    data["inputCounts"] = {rid: {str(i): s["countByInput"] for i, s in enumerate(r["inputs"]) if "countByInput" in s}
                           for rid, r in graph["recipes"].items() if any("countByInput" in s for s in r["inputs"])}
    data["blockYields"] = {rid: r["blockYield"] for rid, r in graph["recipes"].items() if r.get("blockYield")}
    data["mobDimensions"] = graph.get("mobDimensions", {})
    data["mining"] = graph.get("mining", {})
    if "origins" in graph:
        data["diagnostics"] = {
            "snapshot": graph["snapshot"],
            "solver": graph.get("solver"),
            "origins": graph["origins"],
            "sources": {key: row["source"] for key, row in graph["recipes"].items()
                        if row.get("source", key) != key},
            "phases": {item: route["phase"] for item, route in graph["routes"].items()},
            "chosen": {item: route["inputs"] for item, route in graph["routes"].items() if route["inputs"]},
        }
    data["bees"] = {rid: r["bee"] for rid, r in graph["recipes"].items() if "bee" in r}
    data["health"] = graph.get("health")
    data["runtime"] = graph.get("runtime")
    data["machineCycles"] = graph.get("machines", {}).get("possibleCycles", {})
    data["unknownMachines"] = list(graph.get("machines", {}).get("unknownTypes", {}))
    data["structures"] = graph.get("structures", {})
    stages["graph"] = {k: v["recipe"] for k, v in graph["routes"].items()}
    if quests:
        data["questReport"] = quests
    if scenario:
        def capture(stage, before, after, clean):
            for suffix, routes in (("before", before), ("after", after), ("clean", clean)):
                stages[stage + suffix] = {k: v[1] for k, v in routes.items()}

        result = simulate(graph, scenario, capture=capture)
        data.update(config=scenario, disabled=result["disabled"], gates=result["machineSlots"],
                    skipped=result["skippedZeroInput"], lost={k: v["lost"] for k, v in result["stages"].items()})
    for rid, r in graph["recipes"].items():
        data["recipes"][rid] = [r["type"], [[s["alts"], s["raw"], s.get("count"), s.get("unit"), s.get("machine", False), s.get("tool", False)]
                                            for s in r["inputs"]], r["outputs"], r.get("outputChances", {}), r.get("fluidOutputs", {}), r.get("outputCount")]
    data["fluidTags"] = {s["raw"][0]: s["alts"] for r in graph["recipes"].values()
                         for s in r["inputs"] if len(s["raw"]) == 1 and s["raw"][0].startswith("#fluid:")}
    resources = set(stages["graph"]) | set(graph["mobSources"])
    mobs = {m for values in graph["mobSources"].values() for m in values}
    for r in graph["recipes"].values():
        resources.update(r["outputs"])
        if "mining" in r:
            resources.add(r["mining"]["block"])
        for slot in r["inputs"]:
            resources.update(slot["alts"])
            resources.update(slot["raw"])
    if quests:
        for q in quests["book"]["quests"].values():
            for t in q["tasks"] + q["rewards"]:
                if t.get("item"):
                    resources.add(t["item"])
                resources.update(t.get("members", ()))
    resources.update(x for routes in stages.values() for x in routes)
    types = {r["type"] for r in graph["recipes"].values()}
    data["names"] = lookup(catalog(), resources | mobs | types, mobs)
    if coverage is not None:
        nodes = {x for x in resources if not x.startswith("#")}
        coverage["total"] = len(nodes)
        for lang, labels in data["names"].items():
            missing = sorted(nodes - labels.keys())
            coverage[lang] = {"named": len(nodes) - len(missing), "missing": missing}
    data["pack"] = SETTINGS.get("name", PROFILE_DIR.name)
    assets = game_resources.load(data, **game) if game and any(game.values()) else {}
    return html_page(data, reports, assets)


def html_page(data, reports=None, assets=None):
    from recipe_graph.packages.active import active as packages
    aliases = rule_path("aliases")
    if aliases is not None and "aliases" not in data:
        names = json.loads(aliases.read_text("utf-8-sig"))
        if not isinstance(names, dict) or any(not isinstance(value, str) for value in names.values()):
            raise ValueError("aliases 必须是资源 ID 到显示名的映射")
        data = {**data, "aliases": names}
    if packages().aliases:
        data = {**data, "aliases": {**packages().aliases, **data.get("aliases", {})}}
    template = (WEB_DIR / "viewer.html").read_text(encoding="utf8")
    template = template.replace("__STRUCTURE_JS__", (WEB_DIR / "structure_view.js").read_text(encoding="utf8"))
    for ext in ("css", "html", "js"):
        template = template.replace(f"__QUEST_{ext.upper()}__", (WEB_DIR / f"quest_map.{ext}").read_text(encoding="utf8"))
    for name in ("report.html", "report.css", "report.js", "findings.js", "evidence.js",
                 "inline.js", "branches.js", "branches.css", "assets.js", "assets.html", "assets.css",
                 "asset_index.js"):
        template = template.replace('__' + name.upper().replace('.', '_') + '__',
                                    (WEB_DIR / name).read_text('utf8'))
    extra = dict(reports or {}, snapshotSha256=(data.get("runtime") or {}).get("snapshotSha256"))
    extra.setdefault("minecraft", SETTINGS.get("minecraft"))
    extra.setdefault("assetIndex", SETTINGS.get("assetIndex"))
    # Only interpolate trusted template code before inserting untrusted JSON.
    head, tail = template.split('__GRAPH_DATA__')
    mid, tail = tail.split('__REPORT_DATA__')
    return head + offline.encode(data) + mid + offline.encode(extra) + tail.replace('__GAME_DATA__', offline.encode(assets or {}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=Path, default=OUT_DIR / "recipe_graph.json")
    parser.add_argument("--simulation", type=Path, help="使用指定 simulation.json 中的场景，重新计算可达性")
    parser.add_argument("--quests", type=Path, help="quest_report.json 路径")
    parser.add_argument("--out", type=Path, default=OUT_DIR / "index.html")
    parser.add_argument("--strict-drops", action="store_true", help="本次已按严格模式检查生物掉落")
    game_resources.options(parser)
    args = parser.parse_args()
    graph = json.loads(args.graph.read_text(encoding="utf8"))
    diff = args.graph.with_name("runtime_diff.json")
    if diff.is_file():
        graph["runtime"] = json.loads(diff.read_text("utf8"))
    cfg = json.loads(args.simulation.read_text(encoding="utf8"))["config"] if args.simulation else None
    coverage = {}
    reports = offline.initial(args.graph.parent, quests=args.quests, strict_drops=args.strict_drops)
    html = build(graph, cfg, json.loads(args.quests.read_text(encoding="utf8")) if args.quests else None, coverage,
                 reports=reports, game=game_resources.from_args(args))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf8")
    args.out.with_suffix(".names.json").write_text(json.dumps(coverage, ensure_ascii=False, indent=1), encoding="utf8")
    print(args.out)


if __name__ == "__main__":
    main()
