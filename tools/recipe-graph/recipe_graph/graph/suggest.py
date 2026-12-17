"""Find small sets of additional production routes within pack-defined rules."""
from collections import defaultdict, deque
from fnmatch import fnmatchcase
from itertools import combinations, islice
from math import comb

from recipe_graph.graph.impact import impact

SEARCH_LIMIT = 4096
REPLAY_LIMIT = 12


def validate(rules):
    if not isinstance(rules, list) or not 1 <= len(rules) <= 32:
        raise ValueError("需要 1 到 32 条替换规则，请配置 repairRules 或传入 rules")
    fields = {"type", "output", "from", "to"}
    for rule in rules:
        if (not isinstance(rule, dict) or not fields <= rule.keys() <= fields | {"machine"}
                or not all(isinstance(rule[k], str) and rule[k] for k in fields)
                or not isinstance(rule.get("machine", False), bool)):
            raise ValueError("规则需要 type、output、from、to 和可选布尔值 machine")


def slice_graph(report, target, rules, solver):
    """Only missing slots matter for monotone additions. A tag remains one OR slot."""
    available = report.routes
    inactive = set(solver["inactive"])
    drops = set(solver["roots"][2]) | set(solver["roots"][3])
    tags = defaultdict(set)
    for row in report.recipes.values():
        for alts, raw, *_ in row[1]:
            if len(raw) == 1 and raw[0].startswith("#") and alts:
                tags[raw[0]].add(tuple(sorted(alts)))
    usable = []
    skipped = []
    for rule in rules:
        dest = rule["to"]
        options = tags[dest] if dest.startswith("#") else {(dest,)}
        if len(options) == 1 and any(x in available for x in next(iter(options))):
            usable.append(rule)
        else:
            skipped.append(dest)

    todo, seen = [target], set()
    edges, candidates = [], {}
    while todo:
        item = todo.pop()
        if item in seen or item in available:
            continue
        seen.add(item)
        if item in drops and (gates := solver["gates"].get(item)):
            edges.append((item, [gates], None))
            todo.extend(gates)
        for key in sorted(report.producers.get(item, set()) - inactive):
            kind, slots, outputs = report.recipes[key][:3]
            missing = [s for s in slots if not any(x in available for x in s[0])]
            edges.append((item, [s[0] for s in missing], None))
            for s in missing:
                todo.extend(s[0])
            if len(outputs) != 1 or key.startswith("@"):
                continue
            for rule in usable:
                if kind != rule["type"] or not fnmatchcase(item, rule["output"]):
                    continue
                matches = [s for s in slots if s[1] == [rule["from"]]]
                if len(matches) != 1 or matches[0] not in missing:
                    continue
                slot = matches[0]
                if bool(slot[4]) != rule.get("machine", False) or slot[5]:
                    continue
                identity = (key, rule["from"], rule["to"])
                if identity not in candidates:
                    candidates[identity] = {"op": "alternative", "recipe": key,
                                            "from": rule["from"], "to": rule["to"]}
                    edges.append((item, [s[0] for s in missing if s is not slot], identity))
    return edges, candidates, sorted(set(skipped))


def unlocks(edges, batch, target):
    """Bit i means reachable in combination i. Propagate OR within slots and AND across them."""
    mask = (1 << len(batch)) - 1
    enabled = defaultdict(int)
    for i, keys in enumerate(batch):
        for key in keys:
            enabled[key] |= 1 << i
    consumers = defaultdict(set)
    for i, (_, slots, _) in enumerate(edges):
        for choices in slots:
            for item in choices:
                consumers[item].add(i)
    reach = defaultdict(int)
    queue = deque(i for i, (_, slots, _) in enumerate(edges) if not slots)
    while queue:
        item, slots, candidate = edges[queue.popleft()]
        possible = enabled[candidate] if candidate else mask
        for choices in slots:
            options = 0
            for x in choices:
                options |= reach[x]
            possible &= options
            if not possible:
                break
        if possible & ~reach[item]:
            reach[item] |= possible
            queue.extend(consumers[item])
    return [keys for i, keys in enumerate(batch) if reach[target] & (1 << i)]


def suggest(report, target, rules=None, max_changes=4):
    if target not in report.items:
        raise KeyError(target)
    if type(max_changes) is not int or not 1 <= max_changes <= 8:
        raise ValueError("max_changes 必须为 1 到 8")
    result = {"simulation": True, "target": target, "plans": report.page([]),
              "scope": "只搜索允许的单槽附加路线。按改动数、任务物品变化数、新增资源数、阶段变化数排序。"
                       "结果不能证明实际机器兼容或排除未扫描来源。"}
    if target in report.routes:
        return dict(result, status="already_reachable", route=report.state(target))
    solver = report.info.get("solver")
    if not solver:
        raise ValueError("报告缺少求解快照，请用新版 ci.py 重新生成")
    if rules is None:
        rules = report.health.get("repairRules")
    validate(rules)
    edges, candidates, skipped = slice_graph(report, target, rules, solver)
    keys = sorted(candidates)
    search = {"candidateCount": len(keys), "maxChanges": max_changes, "tested": 0,
              "replayed": 0, "truncated": False, "unavailableOrAmbiguous": skipped}
    search["rules"] = rules
    result["search"] = search
    plans = []
    for size in range(1, min(max_changes, len(keys)) + 1):
        batch = list(islice(combinations(keys, size), SEARCH_LIMIT - search["tested"]))
        search["tested"] += len(batch)
        search["truncated"] = len(batch) < comb(len(keys), size)
        wins = unlocks(edges, batch, target)
        if len(wins) > REPLAY_LIMIT:
            search["truncated"] = True
        for selected in wins[:REPLAY_LIMIT]:
            changes = [candidates[k] for k in selected]
            checked = impact(report, changes, focus=target, compare_cycles=False)
            search["replayed"] += 1
            if not checked["targets"][target]["after"] or checked["lost"]["total"]:
                raise ValueError("候选与完整图谱复算不一致，停止推荐")
            evidence = []
            for rid, _, _ in selected:
                source = report.info.get("sources", {}).get(rid, rid)
                evidence.append({"recipe": rid, "output": report.recipes[rid][2][0],
                                 "origin": report.info.get("origins", {}).get(source)})
            plans.append({"changes": changes, "evidence": evidence, "targets": checked["targets"],
                          "impact": {k: checked[k]["total"] for k in
                                     ("gained", "lost", "questItemChanges", "phaseChanges")}})
        if plans or search["truncated"]:
            break
    plans.sort(key=lambda p: (len(p["changes"]), p["impact"]["questItemChanges"],
                              p["impact"]["gained"], p["impact"]["phaseChanges"]))
    result["plans"] = report.page(plans)
    result["status"] = "found" if plans else "no_plan_in_search"
    return result
