"""Assess first copies of direct conflict outputs separately from downstream losses."""
from collections import Counter, defaultdict


def candidates(rows):
    """Keep only observed losers. A win on another input is counterevidence."""
    losers, winners = defaultdict(list), set()
    for row in rows:
        probe = row["probe"]
        test = probe.get("execution", {})
        for obs in (probe, row.get("crafter", {})):
            if obs.get("status") in ("CONFIRMED", "PARTIAL"):
                winners.add(obs["selected"])
        for key in ("cold", "reversed"):
            if key in test:
                winners.add(test[key]["id"])
        if row["overlap"] != "exact":
            continue
        if probe["status"] == "CONFIRMED":
            losers[probe["other"]].append(row)
        elif test.get("cold"):
            for rid in row["recipes"]:
                if rid != test["cold"]["id"]:
                    losers[rid].append(row)
    return {rid: pairs for rid, pairs in losers.items() if rid not in winners}


def gaps(row, item):
    probe = row["probe"]
    if row["domain"] == "minecraft:crafting":
        auto = row.get("crafter", {})
        if auto.get("status") != "CONFIRMED" or auto.get("selected") != probe["selected"]:
            return ["工作台与原版合成器未共同验证同一结果"]
        return []
    if row["domain"] == "mekanism:crushing":
        return ["仅验证粉碎配方匹配，未完成机器加工"]
    test = probe["execution"]
    if test["mode"] != "ticks":
        return ["仅验证输入输出计划，未完成整机加工"]
    reasons = []
    if test.get("error") or test.get("accessError"):
        reasons.append("机器实验未完整执行")
    if test.get("ports"):
        reasons.append("多方块使用临时接口")
    if test.get("reversed", {}).get("outputs") != test["cold"]["outputs"]:
        reasons.append("反序投料未复现空仓结果")
    access = test.get("outputAccess", {}).get(item)
    if not access or access["guiInput"] or access["insertingSides"]:
        reasons.append("未排除通过输出槽切换的可能")
    return reasons


def assess(graph, losers, trial, checks):
    """Only an observed loss of an initially reachable item can be high risk."""
    by_item = defaultdict(dict)
    for rid, pairs in losers.items():
        for row in pairs:
            pos = row["recipes"].index(rid)
            results = row.get("process", {}).get("results")
            outputs = results[pos] if results else [row["outputs"][pos]]
            for item, _ in outputs:
                by_item[item][rid] = pairs
    findings = {}
    inactive = set(graph["solver"].get("inactive", []))
    for item, recipes in sorted(by_item.items()):
        evidence = checks[item]
        reasons = []
        producers = set(graph.get("producers", {}).get(item, [])) - inactive
        if not producers or producers != set(recipes):
            reasons.append("仍有其他生产配方或生产索引不完整")
        if not evidence.get("tables") or evidence.get("failedTables") or evidence.get("unknownTags"):
            reasons.append("战利品表、标签或任务奖励未完整核对")
        if evidence.get("loot") or evidence.get("rewards"):
            reasons.append("存在战利品或任务奖励线索")
        if evidence.get("tradeIncomplete"):
            reasons.append("村民或流浪商人交易取样不完整")
        if evidence.get("trades"):
            reasons.append("发现出售该物品的交易，商人和支付条件待核实")
        actions = evidence.get("actions", [])
        if evidence.get("error") or any(a.get("error") or not a.get("after") for a in actions):
            reasons.append("交互测试不完整")
        if any(item == a.get("after") or item in a.get("items", []) or item in a.get("drops", []) for a in actions):
            reasons.append("交互测试发现目标物品")
        for rid, pairs in recipes.items():
            if any(len(slot["alts"]) != 1 for slot in graph.get("recipes", {}).get(rid, {}).get("inputs", [])):
                reasons.append("未穷举替代原料或机器")
            for row in pairs:
                reasons.extend(gaps(row, item))
        if "lost" not in trial or trial.get("error") or item not in graph.get("routes", {}):
            reasons.append("缺少可信的原始可达路线或试算结果")
            status = "review"
        elif item not in trial["lost"]:
            status = "retained"
        else:
            status = "review" if reasons else "high"
        findings[item] = {
            "status": status, "recipes": sorted(recipes), "producers": sorted(producers),
            "pairs": sorted({r["id"] for pairs in recipes.values() for r in pairs}),
            "reasons": list(dict.fromkeys(reasons)), "evidence": evidence,
            "quests": sorted({q["quest"] for q in trial.get("quests", []) if item in q["items"]})}
    return {"counts": dict(Counter(x["status"] for x in findings.values())), "items": findings,
            "excluded": sorted(losers), "error": trial.get("error")}
