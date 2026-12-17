"""Build one offline HTML file from the recipe graph and an optional simulation."""
from recipe_graph.paths import OUT_DIR, WEB_DIR, SETTINGS, PROFILE_DIR
import argparse
import json
from pathlib import Path

from recipe_graph.graph.simulate import simulate
from recipe_graph.collection.resource_names import catalog, lookup



def build(graph, scenario=None, quests=None, coverage=None):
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
    template = (WEB_DIR / "viewer.html").read_text(encoding="utf8")
    template = template.replace("__STRUCTURE_JS__", (WEB_DIR / "structure_view.js").read_text(encoding="utf8"))
    for ext in ("css", "html", "js"):
        template = template.replace(f"__QUEST_{ext.upper()}__", (WEB_DIR / f"quest_map.{ext}").read_text(encoding="utf8"))
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return template.replace("__GRAPH_DATA__", payload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=Path, default=OUT_DIR / "recipe_graph.json")
    parser.add_argument("--simulation", type=Path, help="使用指定 simulation.json 中的场景，重新计算可达性")
    parser.add_argument("--quests", type=Path, help="quest_report.json 路径")
    parser.add_argument("--out", type=Path, default=OUT_DIR / "index.html")
    args = parser.parse_args()
    graph = json.loads(args.graph.read_text(encoding="utf8"))
    diff = args.graph.with_name("runtime_diff.json")
    if diff.is_file():
        graph["runtime"] = json.loads(diff.read_text("utf8"))
    cfg = json.loads(args.simulation.read_text(encoding="utf8"))["config"] if args.simulation else None
    coverage = {}
    html = build(graph, cfg, json.loads(args.quests.read_text(encoding="utf8")) if args.quests else None, coverage)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf8")
    args.out.with_suffix(".names.json").write_text(json.dumps(coverage, ensure_ascii=False, indent=1), encoding="utf8")
    print(args.out)


if __name__ == "__main__":
    main()
