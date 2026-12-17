"""对同一份 recipe_graph.json 做掉落移除前后对照，不修改游戏或原图。"""
from recipe_graph.paths import OUT_DIR, rule_path
import argparse
import json
import sys
from pathlib import Path

from recipe_graph.graph.routes import build_routes, drop_gates, index_graph
from recipe_graph.graph.mobdrops import pat_match



def prepare(graph, cfg):
    recipes, gated, skipped = [], {}, []
    for r in graph["recipes"].values():
        if r.get("blockedReason"):
            skipped.append(r["id"])
            continue
        required = list(cfg.get("machinesByType", {}).get(r["type"], []))
        for pattern, parts in cfg.get("machinesByRecipe", {}).items():
            if pat_match(r["id"], pattern):
                required.extend(parts)
        if not required and not r["inputs"] and r["type"] not in cfg.get("allowZeroInputTypes", []):
            skipped.append(r["id"])
            continue
        slots = []
        for part in required:
            options = part if isinstance(part, list) else [part]
            alts = set()
            for pattern in options:
                if "*" in pattern:
                    alts.update(x for x in graph["producers"] if pat_match(x, pattern))
                else:
                    alts.add(pattern)
            slots.append({"alts": sorted(alts), "raw": options, "machine": True})
        if slots:
            gated[r["id"]] = slots
        recipes.append({**r, "inputs": r["inputs"] + slots})
    return recipes, gated, skipped


def trace(target, routes, drops):
    todo, steps = [target], {}
    while todo:
        res = todo.pop()
        if res in steps or res not in routes:
            continue
        phase, rid, inputs = routes[res]
        steps[res] = {"recipe": rid, "inputs": inputs,
                      "mobs": drops.get(res, []) if phase == 3 and rid is None else []}
        todo.extend(inputs)
    return steps


def simulate(graph, cfg, capture=None):
    recipes, gates, skipped = prepare(graph, cfg)
    if cfg.get("noSalvage"):
        recipes = [r for r in recipes if r["type"] != "recipe_graph:salvage"]
    rules = cfg["disableDrops"]
    if not rules or any(not r.get("mob") or not r.get("item") for r in rules):
        raise ValueError("disableDrops 每条都须指定 mob 和 item，可显式写 *")
    disabled = []
    before, after = {}, {}
    for item, mobs in graph["mobSources"].items():
        for mob in mobs:
            before.setdefault(item, []).append(mob)
            if any(pat_match(mob, r["mob"]) and pat_match(item, r["item"]) for r in rules):
                disabled.append({"item": item, "mob": mob})
            else:
                after.setdefault(item, []).append(mob)
    if not disabled:
        raise ValueError("没有匹配的掉落，请核对 ID 和输入图")
    seeds = set(cfg["earlySources"]) | set(graph.get("mining", {}).get("starts", []))
    machine_count = sum(any(s.get("machine") for s in r["inputs"]) for r in recipes)
    result = {"machineCount": machine_count, "disabled": disabled, "config": cfg, "machineSlots": gates,
              "skippedZeroInput": skipped, "stages": {}}
    for stage in ("early", "full"):
        pool = recipes if stage == "full" else [r for r in recipes if r["type"] in cfg["earlyTypes"]]
        _, consumers = index_graph(pool)
        sources = seeds if stage == "early" else seeds.union(cfg.get("lateSources", []))
        def available(table):
            return {item: allowed for item, mobs in table.items()
                    if (allowed := [m for m in mobs if stage == "full" or pat_match(m, cfg["earlyMobs"])])}
        old, new = available(before), available(after)
        def solve(drops):
            # 两轮共用显式来源，禁用的掉落绝不能回退为无配方的自由根。
            return build_routes(pool, consumers, sources, (), (), drops, drop_gates(drops, graph.get("mobDimensions", {})))
        baseline, changed, clean = solve(old), solve(new), solve({})
        if capture is not None:
            capture(stage, baseline, changed, clean)
        lost = sorted(baseline.keys() - changed.keys())
        targets = {}
        for t in cfg["targets"]:
            targets[t] = {"before": t in baseline, "after": t in changed,
                          "withoutMobs": t in clean, "remainingMobs": new.get(t, []),
                          "beforeRoute": trace(t, baseline, old), "afterRoute": trace(t, changed, new)}
        result["stages"][stage] = {"beforeCount": len(baseline), "afterCount": len(changed),
                                   "lost": lost, "targets": targets}
    result["delayed"] = sorted(set(result["stages"]["early"]["lost"]).intersection(changed))
    return result


def render(result):
    cfg = result["config"]
    lines = ["# 掉落禁用对照", "", "移除 " + "、".join(
        f"`{d['mob']}` → `{d['item']}`" for d in result["disabled"]),
        "", "开局额外物品 " + ("、".join(cfg["earlySources"]) or "无"),
        "遗迹拆取 " + ("禁用" if cfg.get("noSalvage") else "允许"),
        "仅计算来源和配方是否存在。采掘按已登记的生成位置和工具检查，未验证区块实际生成、燃料、供电、掉率或材料数量。",
        f"已检查设备前置 {result['machineCount']} 条，跳过缺少可靠前置的配方 {len(result['skippedZeroInput'])} 条。"]
    for stage, title in (("early", "开局"), ("full", "全部阶段")):
        data = result["stages"][stage]
        lines.extend(["", f"## {title} · 失去可达性 {len(data['lost'])} 项", "",
                      "|目标|禁用前|禁用后|禁用全部生物来源后|禁用后的首步配方或来源|",
                      "|---|---|---|---|---|"])
        for t, row in data["targets"].items():
            flags = ["可达" if row[k] else "不可达" for k in ("before", "after", "withoutMobs")]
            step = row["afterRoute"].get(t, {})
            source = step.get("recipe") or "、".join(step.get("mobs", [])) or ("假设可用" if step else "—")
            lines.append("|" + "|".join([t, *flags, source]) + "|")
        if data["lost"]:
            lines.append("\n失去可达性（前 30 项）：" + "、".join(data["lost"][:30]))
    lines.append(f"\n仅失去开局路线、后期仍可达 {len(result['delayed'])} 项。完整路径与清单见同名 JSON。")
    return "\n".join(lines) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--graph", type=Path, default=OUT_DIR / "recipe_graph.json")
    p.add_argument("--scenario", type=Path, default=rule_path("scenario"))
    p.add_argument("--out", type=Path, default=OUT_DIR)
    p.add_argument("--no-salvage", action="store_true")
    p.add_argument("--without-source", action="append", default=[])
    p.add_argument("--disable", action="append", help="覆盖配置，可重复传 mob=item")
    args = p.parse_args()
    if not args.scenario:
        p.error("当前配置未启用模拟场景，请指定 --scenario")
    cfg = json.loads(args.scenario.read_text(encoding="utf8"))
    if args.no_salvage:
        cfg["noSalvage"] = True
    if args.disable:
        cfg["disableDrops"] = [{"mob": s.partition("=")[0], "item": s.partition("=")[2]} for s in args.disable]
    for key in ("earlySources", "lateSources"):
        cfg[key] = [x for x in cfg.get(key, []) if x not in args.without_source]
    try:
        result = simulate(json.loads(args.graph.read_text(encoding="utf8")), cfg)
    except (ValueError, FileNotFoundError) as exc:
        p.error(str(exc))
    args.out.mkdir(parents=True, exist_ok=True)
    report = render(result)
    (args.out / "simulation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf8")
    (args.out / "simulation.md").write_text(report, encoding="utf8")
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(report)


if __name__ == "__main__":
    main()
