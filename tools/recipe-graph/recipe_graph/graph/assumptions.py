"""Independent replays of source assumptions using the normal phased solver."""
from collections import Counter, deque


def removed_roots(doc, ordinary, explicit):
    """Only suppress implicit roots. A removal never vetoes another source."""
    return {item: rows for item, rows in doc.get("removedOutputs", {}).items()
            if item in ordinary and item not in explicit and rows}


def difference(before, after, targets):
    """Keep the changed portion of one witness per item, without claiming uniqueness."""
    changed = {item for item, route in before.items() if item not in after or after[item][0] > route[0]}
    items = {}
    for item in sorted(changed):
        phase, recipe, inputs = before[item]
        items[item] = dict(before=phase, after=after[item][0] if item in after else None,
                           recipe=recipe, inputs=sorted(changed.intersection(inputs)))
    return dict(lost=len(changed - after.keys()), delayed=len(changed & after.keys()),
                targets=sorted(changed.intersection(targets)), items=items)


def replay(active, routes, seeds, removed, targets, check_machines):
    from recipe_graph.graph.mobdrops import build_routes, index_graph
    result = {}
    if removed:
        explicit, ordinary, *rest = seeds
        old = build_routes(active, index_graph(active)[1], explicit, ordinary.union(removed), *rest)
        result["removedRoots"] = dict(count=len(removed), **difference(old, routes, targets))
    if check_machines:
        unknown = Counter(r["type"] for r in active if r.get("machineState") == "unknown")
        if unknown:
            known = [r for r in active if r.get("machineState") != "unknown"]
            # Freeze the original roots. Re-inferring them would turn lost products into free inputs.
            restricted = build_routes(known, index_graph(known)[1], *seeds)
            result["unknownMachines"] = dict(count=sum(unknown.values()), types=dict(sorted(unknown.items())),
                                             **difference(routes, restricted, targets))
    return result


def witness(items, start):
    """Return one changed chain from task item to a root or an unknown operation."""
    queue, seen = deque([[start]]), {start}
    while queue:
        path = queue.popleft()
        inputs = items[path[-1]]["inputs"]
        if not inputs:
            return path
        for x in inputs:
            if x not in seen:
                seen.add(x)
                queue.append([*path, x])
    return [start]


def quest_impact(checks, routes, quests):
    """A tagged task survives if any alternative remains available at the same phase."""
    result = {}
    for key, check in checks.items():
        items = check["items"]
        changes = []
        for qid, q in quests.items():
            for t in q["tasks"]:
                members = t.get("members", [])
                if not any(x in items for x in members):
                    continue
                def earliest(side):
                    phases = [items[x][side] if x in items else routes.get(x, {}).get("phase") for x in members]
                    return min((v for v in phases if v is not None), default=None)
                before, after = earliest("before"), earliest("after")
                if before != after:
                    starts = sorted(x for x in members if x in items and items[x]["before"] == before)
                    changes.append(dict(quest=qid, item=t["item"], title=q.get("title") or t["item"],
                                        before=before, after=after, witnesses=starts, path=witness(items, starts[0])))
        result[key] = {k: v for k, v in check.items() if k != "items"} | {"tasks": changes}
    return result


def describe(checks, limit):
    if not checks:
        return []
    lines = ["### 来源与设备敏感性", "", "保留原有维度与生物前置。标签任务按可选物品中的最早阶段计算。", ""]
    for key, check in checks.items():
        if key == "removedRoots":
            label = f"取消已删配方产物的默认来源假设（{check['count']} 项），已用于本图"
        else:
            label = (f"试停设备未知的 {check['count']} 条启用配方（{len(check['types'])} 类），"
                     "仅作独立试算，不参与门禁")
        lines.append(f"- {label}。失去来源 {check['lost']} 项，阶段推迟 {check['delayed']} 项，"
                     f"影响主线目标 {len(check['targets'])} 项、任务条件 {len(check['tasks'])} 项。")
        for t in check["tasks"][:limit]:
            change = "失去来源" if t["after"] is None else f"阶段 {t['before']} → {t['after']}"
            lines.append(f"  - {t['title']} `{t['quest']}` · `{t['item']}` · {change}")
            if len(t["path"]) > 1:
                lines.append("    - 原依赖示例 · " + " → ".join(f"`{x}`" for x in t["path"]))
    return lines + [""]
