"""Cross-check FTB Quests against constrained recipe reachability."""
from recipe_graph.paths import EXPORT_FILE, DATA_DIR, OUT_DIR, rule_path, REPO_ROOT, SETTINGS
import argparse
import json
from pathlib import Path

from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.mobdrops import pat_match
from recipe_graph.graph import assumptions
from recipe_graph.collection.quests import load_book
from recipe_graph.checks.cycle_gate import write_reports, runtime_aliases
from recipe_graph.checks.conflict_probe import analyze as conflict_impact
from recipe_graph.sources.spawns import load_spawns
from recipe_graph.checks.progression import scan_progression, classify, needs_table, assess_paths, world_rules
from recipe_graph.checks.inventory import batch_lookup
from recipe_graph.checks.yield_check import yield_scan
from recipe_graph.checks.conflicts import scan as conflict_scan, identity as conflict_identity
from recipe_graph.graph.simulate import prepare, trace



def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def ancestors(book, key):
    todo, seen = list(book[key]["parents"]), set()
    while todo:
        parent = todo.pop()
        if parent in seen:
            continue
        seen.add(parent)
        if parent in book:
            todo.extend(book[parent]["parents"])
    return seen


def audit(graph, tags, book, config):
    quests = book["quests"]
    result = {"book": book, "issues": [], "scenarios": [], "unmapped": []}

    def members(key):
        return tags.get(key[1:], []) if key.startswith("#") else [key]

    for key, q in quests.items():
        if key in ancestors(quests, key):
            result["issues"].append({"quest": key, "cycle": True})
        for parent in q["parents"]:
            if parent not in quests:
                result["issues"].append({"quest": key, "missing": parent})
        for t in q["tasks"]:
            if not t.get("item"):
                continue
            items = members(t["item"])
            t["members"] = items
            t["reachable"] = any(x in graph["routes"] for x in items)
            if not any(x in graph["producers"] or x in graph["mobSources"] for x in items):
                result["unmapped"].append({"quest": key, "item": t["item"]})

    for rule in config["checks"]:
        key = rule["quest"]
        if key not in quests:
            result["issues"].append({"quest": key, "unknownRule": rule["name"]})
            continue
        q = quests[key]
        parents = ancestors(quests, key)
        blocked = set(rule.get("blockedItems", []))
        for parent in rule.get("before", q["parents"]):
            if parent not in parents or parent not in quests:
                raise ValueError(f"{parent} 不是 {key} 的有效前置任务")
            for t in quests[parent]["tasks"]:
                if t.get("item"):
                    blocked.update(members(t["item"]))
        goals = {x for t in q["tasks"] if t.get("item") for x in t["members"]}
        extra = {x for spec in rule.get("alsoCheck", []) for x in members(spec)}
        seeds = set(rule["sources"])
        if seeds & (goals | extra | blocked):
            raise ValueError(f"{key} 的来源包含目标或禁止资源")
        pool, gates, _ = prepare(graph, rule)
        recipes = []
        for r in pool:
            if not pat_match(r["type"], rule["types"]) or pat_match(r["id"], rule.get("excludeRecipes", [])):
                continue
            outputs = [o for o in r["outputs"] if o not in blocked]
            if outputs:
                recipes.append({**r, "outputs": outputs})
        _, consumers = index_graph(recipes)
        routes = build_routes(recipes, consumers, seeds, (), (), ())
        hits = []
        for item in sorted((goals | extra) & routes.keys()):
            path = trace(item, routes, {})
            tag_steps = {x: graph["recipes"][step["recipe"]]["rawOutputs"]
                         for x, step in path.items() if step["recipe"]
                         and "rawOutputs" in graph["recipes"][step["recipe"]]
                         and x not in graph["recipes"][step["recipe"]]["rawOutputs"]}
            hits.append({"tagSteps": tag_steps, "item": item, "exact": item in goals, "path": path,
                         "sources": sorted(x for x in path if x in seeds)})
        # 任务顺序只用于筛选线索，不把缺失的前置物品等同于任务被锁。
        leads = []
        for other, row in quests.items():
            missing = [p for p in row["parents"] if p in quests and any(
                t.get("members") and routes.keys().isdisjoint(t["members"])
                for t in quests[p]["tasks"])]
            for t in row["tasks"]:
                for item in t.get("members", []):
                    if missing and item in routes and item not in seeds:
                        leads.append({"quest": other, "item": item, "parents": missing})
        result["scenarios"].append({"rule": rule, "leads": leads,
                                    "allowed": [r["id"] for r in recipes], "blocked": sorted(blocked), "hits": hits,
                                    "available": {k: v[1] for k, v in routes.items()},
                                    "gates": {r["id"]: gates[r["id"]] for r in recipes if r["id"] in gates}})
    return result


def report(result):
    book = result["book"]
    qs = book["quests"]
    lines = ["# FTB Quests · 工艺旁路检查", "",
             f"{len(book['chapters'])} 章，{len(qs)} 个任务，{len(result['issues'])} 个任务关系或规则问题，"
             f"{len(result['unmapped'])} 项物品要求没有生产配方或生物来源记录。", "",
             "仅检查给定来源和配方类型下的物品可达性。路径按资源种类列出。任务依赖决定任务顺序，无法据此推断制作被锁定。"
             "未验证数量、组件、世界生成、温度、燃料、任务完成或奖励发放。"]
    for check in result["scenarios"]:
        rule = check["rule"]
        q = qs[rule["quest"]]
        lines += ["", "## " + rule["name"], "",
                  f"{book['chapters'][q['chapter']]} / {q['title']} ({rule['quest']})", "",
                  "- 任务要求 " + "、".join(f"{t.get('item', t['type'])} × {t['count']}" for t in q["tasks"]),
                  "- 不允许获得 " + "、".join(check["blocked"]),
                  "- 假定已具备 " + "、".join(rule["sources"]), ""]
        if not check["hits"]:
            lines.append("该场景未找到可行路线。")
        for hit in check["hits"]:
            lines.append("### " + ("任务物品候选" if hit["exact"] else "同标签替代品") + " · " + hit["item"])
            lines.append("")
            if hit["tagSteps"]:
                lines.append("含标签产出，实际物品 ID 待游戏验证：" + "、".join(dict.fromkeys(x for tags in hit["tagSteps"].values() for x in tags if x.startswith("#"))))
            for x, step in reversed(list(hit["path"].items())):
                if step["recipe"]:
                    lines.append("- " + " + ".join(dict.fromkeys(step["inputs"])) + " → " + x + "  (`" + step["recipe"] + "`)")
            lines.append("")
        lines.append("同一场景的跨任务顺序线索（物品可制作，直接前置至少一个物品未推导出）")
        lines.extend(f"- {x['quest']} · {x['item']}，前置 {','.join(x['parents'])}" for x in check["leads"])
    lines.extend(assumptions.describe(result.get("assumptions", {}), None))
    lines += ["", "## 任务关系问题", ""] + [str(x) for x in result["issues"]]
    return "\n".join(lines) + "\n"


def run_audit(result, graph, records, tags, config, whitelist, aliases=None):
    from recipe_graph.extensions import activate
    pending = []
    cfg = dict(config["progression"], recipeAliases=aliases or {})
    enabled = graph.get("health", {}).get("extensions")
    activate(enabled or (), graph.get("health", {}).get("plugins"))
    cfg["batchLookup"] = batch_lookup(records, tags, enabled=enabled)
    if not graph.get("machines"):
        cfg["tableRecipes"] = {r["id"] for r in records if needs_table(r)}
    if graph.get("snapshot", {}).get("input") == "datapacks":
        from recipe_graph.sources.spawns import resolve
        spawn = {**resolve({}), "scanned": False}
    else:
        spawn = load_spawns(base_biomes=graph.get("mining", {}).get("baseBiomes"))
    from recipe_graph.sources.special_sources import inherit_dimensions
    inherit_dimensions(spawn["evidence"], graph.get("health", {}).get("specialSources", {}).get("parents", {}))
    all_mobs = {m for mobs in graph.get("lootSources", graph.get("mobSources", {})).values() for m in mobs}
    configured = {**graph.get("mining", {}).get("travelRules", {}), **cfg.get("dimensions", {})}
    cfg["dimensions"] = {}
    mapped = set()
    for dim, rule in configured.items():
        auto = {m for m in all_mobs if dim in spawn["evidence"].get(m, {})}
        manual = set(rule.get("mobs", []))
        mobs = (manual | auto) - set(rule.get("excludeMobs", []))
        mapped.update(mobs)
        cfg["dimensions"][dim] = {**rule, "mobs": sorted(mobs), "automatic": sorted(auto & mobs),
                                  "biomes": spawn["dimensionBiomes"].get(dim, [])}
    spawn["unknownMobs"] = sorted(all_mobs - mapped)
    spawn["mappedMobs"] = len(mapped & all_mobs)
    spawn["totalMobs"] = len(all_mobs)
    result["spawnReport"] = spawn
    result["lootHints"] = spawn["lootHints"]
    result["dimensions"] = world_rules(result["book"]["quests"], cfg)
    # Prefer a witness whose machines have known prerequisites. Retain other mod types as leads.
    rows, stats = scan_progression(graph, result["book"]["quests"], cfg)
    pending.extend(rows)
    if cfg.get("includeOtherTypes"):
        loose, _ = scan_progression(graph, result["book"]["quests"], {**cfg, "types": "*", "checkTrades": False})
        def key(row):
            return row["quest"], row["parent"], row["item"], row["recipes"][0]
        found = {key(r) for r in rows}
        pending.extend(r for r in loose if key(r) not in found)
    assess_paths(pending, result["book"]["quests"], graph["recipes"], cfg["batchLookup"], graph.get("dropCounts"))
    retired = graph.get("machines", {}).get("disabledRecipes", {})
    effective = [r for r in records if r["id"] not in retired]
    ratios, coverage = yield_scan(effective, tags, config["yield"], enabled=enabled, aliases=aliases)
    conflicts, conflict_stats = conflict_scan(
        effective, tags["item"], aliases, registries=tags, enabled=graph.get("health", {}).get("extensions", ()))
    stats["ungated"] = sum(bool(r["ungatedTypes"]) for r in pending)
    stats["candidateQuests"] = len({r["quest"] for r in pending})
    pending.extend(ratios)
    pending.extend(conflicts)
    for scenario in result["scenarios"]:
        rule = scenario["rule"]
        for hit in scenario["hits"]:
            pending.append({"kind": "scenario", "quest": rule["quest"], "scenario": rule["name"],
                            "item": hit["item"], "recipes": [s["recipe"] for s in hit["path"].values() if s["recipe"]]})
    def identity(row, base):
        return conflict_identity(row, base, aliases or {})

    active, ignored = classify(pending, whitelist, identity_key=identity)
    policy = config.get("conflicts", {}).get("failOn", "none")
    if policy not in ("none", "exact", "all"):
        raise ValueError("conflicts.failOn 仅支持 none、exact 或 all")
    hits = [r for r in active if r["kind"] == "conflict"]
    conflict_stats.update(exact=sum(r["overlap"] == "exact" for r in hits),
                          partial=sum(r["overlap"] == "partial" for r in hits), failOn=policy,
                          blocking=[r["id"] for r in hits if policy in ("all", r["overlap"])])
    review = [r for r in active if r.get("reviewReasons")]
    active = [r for r in active if not r.get("reviewReasons")]
    result["audit"] = {"stats": stats, "conflicts": conflict_stats, "dimensions": result["dimensions"], "review": review, "coverage": coverage, "active": active, "ignored": ignored,
                       "whitelist": whitelist, "threshold": config["yield"].get("minMultiplier", 2)}
    for s in result["scenarios"]:
        for hit in s["hits"]:
            hit["auditId"] = next(r["id"] for r in pending if r["kind"] == "scenario"
                                  and r["scenario"] == s["rule"]["name"] and r["quest"] == s["rule"]["quest"]
                                  and r["item"] == hit["item"])


def inventory_note(check):
    inv = (check or {}).get("inventory")
    if not inv:
        return []
    labels = {"covered": "样本库存足够", "short": "库存或来源不足", "unknown": "用量待核实", "conditional": "来源或材料有条件"}
    notes = [labels[inv["status"]]]
    for field, title in (("missing", "无路线"), ("shortage", "库存还缺"), ("external", "另备")):
        if inv[field]:
            notes.append(title + " " + "、".join(f"{k} × {n}" for k, n in inv[field].items()))
    return ["  - 整项库存试算 · " + " · ".join(notes)]


def audit_report(audit):
    rows = audit["active"]
    stats, coverage = audit["stats"], audit["coverage"]
    lines = ["# 自动检查", "",
             f"扫描 {stats['quests']} 个任务，检查 {stats['testedEdges']} 条前置关系，跳过 {stats['skippedEdges']} 条。"
             f"解析产量 {coverage.get('parsed', 0)} / {coverage['total']} 条。白名单已忽略 {len(audit['ignored'])} 项。",
             "跳过原因 " + "、".join(f"{k} {n} 条" for k, n in stats["skipReasons"].items()),
             f"白名单过滤前涉及 {stats['candidateQuests']} 个候选任务，其中 {stats['ungated']} 条路径需要核对设备。",
             "", "前置任务之前已取得的物品与配置来源视为可用，禁止产出被检查的前置物品。仅判断种类可达。"
             "比率按单位投入的期望产量计算，不折算能耗、工具耐久和其他副产物价值。", ""]
    if reasons := coverage.get("skipReasons"):
        lines += ["产量核算已分类的跳过原因 · " + "、".join(f"{k} {n} 条" for k, n in sorted(reasons.items())), ""]
    inventories = [r["questCoverage"]["inventory"] for group in (rows, audit.get("review", [])) for r in group
                   if r.get("questCoverage", {}).get("inventory")]
    if inventories:
        lines += ["## 配方绕行库存试算", "", f"共 {len(inventories)} 条路线，" + "，".join(
            f"{title} {sum(inv['status'] == key for inv in inventories)} 条" for key, title in
            (("unknown", "用量待核实"), ("conditional", "来源或材料有条件"),
             ("short", "库存或来源不足"), ("covered", "样本库存足够"))) + "。",
            "掉落数量仅适用于选中对应条目时，不保证每次击杀获得。拆取数量未验证遗迹的实际储量。", ""]
    if counts := audit.get("conflicts", {}).get("extensions"):
        lines += ["冲突检查扩展解析条数 · " + "、".join(f"{k} {n}" for k, n in sorted(counts.items())),
                  "机器输入重叠仅为候选，A 和 B 分别显示各自用量。流体以 mB 计，矿石熔炼量为倍率调整前的基础值。", ""]
    trial = audit.get("conflictImpact", {})
    if risk := trial.get("firstSource"):
        lines += ["## 首件风险", "", "只统计实测未选中配方的直接产物，按物品去重。高风险仍需游戏内确认，不参与阻断。", ""]
        if trades := risk.get("tradeCoverage"):
            lines += [f"交易取样 · 注册 {trades['listings']} 条，去重报价 {trades['offers']} 条，"
                      f"跳过地图 {trades['maps']} 条，失败 {trades['failed']} 次。随机报价未穷举。", ""]
        for key, title in (("high", "高风险"), ("review", "待核实"), ("retained", "试算仍可达")):
            lines.append(f"### {title}（{risk['counts'].get(key, 0)}）")
            for item, entry in risk["items"].items():
                if entry["status"] != key:
                    continue
                lines.append(f"- `{item}` · " + "、".join(entry["recipes"]))
                lines.extend("  - " + note for note in entry["evidence"].get("tradeNotes", []))
                for table, drop in entry["evidence"].get("selfDrops", {}).items():
                    lines.append(f"  - `{table}` · {drop['note']}")
                if entry["reasons"]:
                    lines.append("  - " + "、".join(entry["reasons"]))
            lines.append("")
    if trial:
        lines.extend(["## 默认匹配试算", "", trial["scope"], str(trial["counts"]), ""])
        if trial.get("error"):
            lines.append(trial["error"])
        if "lost" in trial:
            lines.extend([f"假设 {len(trial['excluded'])} 条配方无法使用，可达资源 {trial['before']} → {trial['after']}，"
                          f"失去来源 {len(trial['lost'])} 项，涉及 {len(trial['quests'])} 个任务条件、"
                          f"{len(trial['machines'])} 台机器、{len(trial['dimensions'])} 个维度。"
                          f"依赖循环组新增 {len(trial['newGroups'])}，移出 {len(trial['removedGroups'])}。", ""])
            for x, why in trial["causes"].items():
                lines.append(f"- `{x}` · 原路线涉及 " + "、".join(why))
        if cold := trial.get("coldStart"):
            lines += ["", "## 机器空仓试算", "", cold["scope"], ""]
            if cold.get("error"):
                lines.append(cold["error"])
            if "lost" in cold:
                lines.append(f"失去来源 {len(cold['lost'])} 项，涉及 {len(cold['quests'])} 个任务条件。")
                for x in cold["lost"]:
                    lines.append(f"- `{x}`")
                    evidence = cold.get("firstSources", {}).get(x, {})
                    lines.extend("  - " + note for note in evidence.get("notes", []))
    for kind, title in [("conflict", "配方冲突"), ("cycle", "往返净增殖"), ("ratio", "同投入产出倍率差异"),
                        ("bypass", "可能提前制作"), ("scenario", "专项场景")]:
        group = [r for r in rows if r["kind"] == kind]
        lines += [f"## {title}（{len(group)}）", ""]
        for r in group:
            lines.append(f"### `{r['item']}` · `{r['id']}`")
            if kind == "conflict":
                label = "完全相同" if r["overlap"] == "exact" else "部分重叠"
                lines.append(f"- {r['domain']} · {label} · 示例输入（空格为 —）")
                if obs := r.get("probe"):
                    lines.append(f"- {obs['status']} · " + (obs.get("reason") or "默认选中 " + obs["selected"]))
                    if test := obs.get("execution"):
                        if run := test.get("cold"):
                            mode = "单次收支模拟" if test["mode"] == "plan" else f"空仓加工 {run['ticks']} tick"
                            lines.append(f"- {mode} · `{run['id']}` · {run['outputs']}")
                            if test.get("ports"):
                                lines.append("- 使用临时接口，未验证完整结构")
                        for key, note in (("cache", "模拟缓存"), ("seeded", "直接写入内部输出仓的对照实验"), ("repeat", "清空后继续加工")):
                            if test[key]:
                                lines.append(f"- {note} · " + "、".join(test[key]))
                        if test.get("error"):
                            lines.append(f"- 加工待核实 · {test['error']}")
                if process := r.get("process"):
                    for item, role, amounts in zip(r["inputs"], process["roles"], process["amounts"]):
                        lines.append(f"  - `{item}` · A {role[0]} ×{amounts[0]} / B {role[1]} ×{amounts[1]}")
                    for i, rid in enumerate(r["recipes"]):
                        outputs = " + ".join(f"`{x}` ×{n}" for x, n in process["results"][i])
                        lines.append(f"- {'AB'[i]} `{rid}` → {outputs} · {process['conditions'][i]}")
                    continue
                width = r["width"] or len(r["inputs"])
                for i in range(0, len(r["inputs"]), width):
                    lines.append("  - " + " | ".join(x or "—" for x in r["inputs"][i:i + width]))
                for rid, n, (out, count) in zip(r["recipes"], r["counts"], r["outputs"]):
                    lines.append(f"- `{rid}` · 每槽 ×{n} → `{out}` ×{count}")
            elif kind in ("cycle", "ratio"):
                inputs = " → ".join(r["inputs"]) if kind == "cycle" else " + ".join(
                    f"{x['count']} × {' / '.join(x['alts'])}" for x in r["inputs"])
                lines.append(f"- {inputs} · {r['factor']:.5g} 倍" + ("（含概率或标签产出）" if r["uncertain"] else ""))
                lines.extend(f"- `{rid}` · 单位产出 {rate}" for rid, rate in zip(r["recipes"], r["rates"]))
            elif kind == "bypass":
                lines += [f"- 任务 {r['quest']}，绕过前置 {r['parent']}，排除 " + "、".join(r["blocked"]),
                          "- 假定已取得 " + "、".join(r["sources"])]
                lines.extend(inventory_note(r.get("questCoverage")))
                for x, tool in r["sourceTools"].items():
                    lines.append(f"- 采集假设 · 有 `{tool}` 后可取得 `{x}`")
                if r["ungatedTypes"]:
                    lines.append("- 未配置机器前置 " + "、".join(r["ungatedTypes"]))
                if r["tagOutput"]:
                    lines.append("- 产出标签的实际物品待确认")
                for item, step in r["path"].items():
                    if step["recipe"]:
                        lines.append("- " + " + ".join(dict.fromkeys(step["inputs"])) + f" → {item} (`{step['recipe']}`)")
            else:
                lines.append("- " + r["scenario"] + " · " + "、".join(r["recipes"]))
            lines.append("")
    if "tradeComparisons" in stats:
        lines += [f"交易前后对照 {stats['tradeComparisons']} 组，新增后续任务物品或设备路线 {len(stats['indirectTrades'])} 条。", ""]
    if indirect := stats.get("indirectTrades"):
        lines += ["## 交易后新增路线（仅供复核）", "", "同一前置禁用条件下对比交易前后，按所选路线试算用量。", ""]
        for row in indirect:
            check = row["questCoverage"]
            lines.append(f"- 排除 {row['parent']} · {row['merchant']} 样本 {row['seed']} · "
                         + "、".join(row["used"]) + f" → {row['item']} · " + (row["quest"] or "设备"))
            lines.extend(inventory_note(check))
            if check and check["missing"]:
                lines.append("  - 仍缺 " + "、".join(check["missing"]))
    if trades := audit["stats"].get("tradeChecks"):
        lines += ["## 交易与任务前置", "", "实测使用临时村民和模拟付款。实际村庄生成和材料储量仍需复核。", ""]
        def price(stock):
            return " + ".join(f"{k} × {n:g}" for k, n in stock.items())
        for trial in stats.get("tradeTrials", []):
            lines.append(f"- {trial['merchant']} · 测试 {trial['tested']} 名，逐级到达人数 {trial['reached']}")
            if trial.get("error"):
                lines.append("  - 实测失败 " + trial["error"])
            if trial.get("purchased"):
                lines.append(f"  - 同一村民连续购买 {price(trial['purchased'])} · 起始库存 {price(trial['stock'])}")
        for item, sample in stats.get("tradeMaterials", {}).items():
            lines.append(f"- 掉落取样 {sample['block']} × {sample['samples']} → {item} × {sample['output']:g}")
        for row in trades:
            offer = row["offer"]
            costs = " + ".join(f"{k} × {n}" for k, n in row["costs"].items())
            reason = "、".join(row["issues"]) or ("可能绕过前置" if row["referenceGate"] else "未证实常规路线依赖前置")
            if row["status"] == "partial":
                reason = "单项可买够，整项仍缺材料或需核实组件"
            lines.append(f"- {row['quest']} ← {row['parent']} · {row['item']} · {offer['merchant']} "
                         f"· 等级或交易池 {offer['tier']} · {reason} · 单次购买含升级毛投入 {costs}")
            lines.extend(inventory_note(row.get("afterPurchases")))
            for proof in row.get("proofs", []):
                lines.append(f"  - 需求 {row['required']} · 实购 {proof['bought']} · 起始库存 {price(proof['stock'])}")
    lines += ["## 维度入口（任务检查）", ""]
    for dim, rule in audit.get("dimensions", {}).items():
        requirements = " + ".join(" / ".join(a) for a in rule["requirements"])
        lines.append(f"- {dim} · " + ("起始维度" if rule.get("start") else requirements or "入口未知"))
    lines += [f"## 待核对（{len(audit['review'])}）", ""]
    for r in audit["review"]:
        for item, step in r["path"].items():
            if step.get("dimension"):
                lines.append(f"- {step['dimension']} · {step['mobs'][0]} → {item}")
        if r["unproven"]:
            lines.append("- 未证实来源 · " + "、".join(r["unproven"]))
        lines.append(f"- {r['quest']} ← {r['parent']} · `{r['item']}` · " +
                     "、".join(r["reviewReasons"]) + " · " + "、".join(r["recipes"]))
    lines += ["", "## 白名单命中", ""]
    lines.extend(f"- {r['id']} · {r['item']} · {r['rule'].get('reason', '未备注')}" for r in audit["ignored"])
    return "\n".join(lines) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    local = REPO_ROOT / "config/ftbquests/quests"
    p.add_argument("--quests", type=Path, default=local if (local / "chapters").is_dir() else DATA_DIR / "quests.json")
    p.add_argument("--rules", type=Path, default=rule_path("questRules"))
    p.add_argument("--out", type=Path, default=OUT_DIR)
    p.add_argument("--audit-config", type=Path, default=rule_path("audit"))
    p.add_argument("--whitelist", type=Path, default=rule_path("whitelist"))
    p.add_argument("--strict", action="store_true")
    args = p.parse_args()
    if (SETTINGS.get("input") == "datapacks" and args.quests == DATA_DIR / "quests.json"
            and not args.quests.exists()):
        book = {"quests": {}, "chapters": {}}
    else:
        book = load(args.quests) if args.quests.suffix == ".json" else load_book(args.quests)
    out = args.out
    print("FTB Quests:", args.quests)
    graph = load(out / "recipe_graph.json")
    tags = load(out / "tags_final.json")
    result = audit(graph, tags["item"], book, load(args.rules))
    records = load(out / EXPORT_FILE)["recipes"]
    if isinstance(records, dict):
        records = [{"id": k, **v} for k, v in records.items()]
    rules = load(args.whitelist)
    run_audit(result, graph, records, tags, load(args.audit_config), rules, runtime_aliases(out)[0])
    probe = graph.get("health", {}).get("interactions", {}).get("server")
    from recipe_graph.adapters import PROBE
    if probe and PROBE:
        probe["result"] = PROBE.summarize(probe, tags["item"], result["book"]["quests"])
        result["serverProbe"] = probe
    impact = conflict_impact(graph, result["audit"], result["book"]["quests"])
    result["audit"]["conflictImpact"] = impact
    cycles = write_reports(out, graph, result, rules, records)
    print("CI 循环检查待核对", len(cycles["active"]), "组")
    checks = result["audit"]
    spawn = result.pop("spawnReport")
    (out / "spawn_report.json").write_text(json.dumps(spawn, ensure_ascii=False, indent=1), encoding="utf8")
    print("Spawn coverage:", spawn["mappedMobs"], "/", spawn["totalMobs"])
    (out / "audit_report.md").write_text(audit_report(checks), encoding="utf8")
    (out / "audit_report.json").write_text(json.dumps(checks, ensure_ascii=False, indent=1), encoding="utf8")
    print("Pending:", len(checks["active"]), "Review:", len(checks["review"]), "Whitelisted:", len(checks["ignored"]))
    (out / "quest_report.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf8")
    (out / "quest_report.md").write_text(report(result), encoding="utf8")
    print(out / "quest_report.md")
    if args.strict and (result["issues"] or checks["active"] or cycles["active"]):
        raise SystemExit(4)


if __name__ == "__main__":
    main()
