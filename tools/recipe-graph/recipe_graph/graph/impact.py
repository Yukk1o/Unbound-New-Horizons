"""Replay a frozen report with explicit, temporary recipe changes."""
from recipe_graph.graph.mobdrops import build_routes, index_graph


def impact(report, changes, *, focus=None):
    solver = report.info.get("solver")
    if not solver:
        raise ValueError("报告缺少求解快照，请用新版 ci.py 重新生成")
    if not isinstance(changes, list) or not 1 <= len(changes) <= 32:
        raise ValueError("需要 1 到 32 个变更组成的数组")
    inactive = set(solver["inactive"])
    recipes, tags = {}, {}
    for rid, (kind, inputs, outputs, *_) in report.recipes.items():
        slots = []
        for alts, raw, *_ in inputs:
            if len(raw) == 1 and raw[0].startswith("#") and alts:
                tags.setdefault(raw[0], set()).add(tuple(sorted(alts)))
            slots.append({"alts": alts, "raw": raw})
        if rid not in inactive:
            recipes[rid] = {"id": rid, "type": kind, "inputs": slots, "outputs": outputs}

    def solve():
        rows = list(recipes.values())
        return build_routes(rows, index_graph(rows)[1], *solver["roots"], solver["gates"])

    before = solve()
    if before.keys() != report.routes.keys() or any(
        route[0] != report.info["phases"].get(item) for item, route in before.items()
    ):
        raise ValueError("快照复算与原图不一致，停止试算")

    def slot(key):
        if not isinstance(key, str):
            raise ValueError("每个槽位需要资源 ID 或标签")
        if key in tags and len(tags[key]) == 1:
            return {"alts": list(next(iter(tags[key]))), "raw": [key]}
        if key not in report.items or key.startswith("#"):
            raise ValueError("未知资源或无法唯一展开的标签 " + key)
        return {"alts": [key], "raw": [key]}

    applied = []
    for i, change in enumerate(changes):
        if not isinstance(change, dict):
            raise ValueError("变更必须为对象")
        op = change.get("op")
        new_id = f"@impact/{i}"
        if new_id in report.recipes:
            raise ValueError("试算 ID 已占用")
        if op == "add":
            inputs, output = change.get("inputs"), change.get("output")
            if (set(change) != {"op", "inputs", "output"} or not isinstance(inputs, list)
                    or not 1 <= len(inputs) <= 32 or not isinstance(output, str) or output not in report.items):
                raise ValueError("add 需要已知产物和 1 到 32 个输入槽位")
            recipes[new_id] = {"id": new_id, "type": "@impact", "inputs": [slot(x) for x in inputs],
                               "outputs": [output]}
            applied.append(dict(change, effectiveId=new_id))
            continue
        if op not in ("disable", "replace", "alternative"):
            raise ValueError("op 仅支持 disable、replace、alternative、add")
        selector = {"recipe"} if "recipe" in change else {"type", "output"}
        fields = {"op"} | selector
        if op != "disable":
            fields.update(("from", "to"))
        if set(change) != fields or not all(isinstance(v, str) for v in change.values()):
            raise ValueError("请指定 recipe 或 type 和 output，替换槽位还需 from 和 to")
        if "recipe" in change:
            rid = change["recipe"]
        else:
            matches = [key for key, row in recipes.items() if row["type"] == change["type"]
                       and row["outputs"] == [change["output"]]]
            if len(matches) != 1:
                raise ValueError(f"匹配到 {len(matches)} 条有效配方，请核对 recipe ID")
            rid = matches[0]
        if rid not in recipes:
            raise ValueError("配方缺失、已停用或被阻断 " + rid)
        if op == "disable":
            del recipes[rid]
            applied.append(dict(change, effectiveId=rid))
            continue
        row = recipes[rid]
        slots = list(row["inputs"])
        matches = [j for j, s in enumerate(slots) if s["raw"] == [change["from"]]]
        if len(matches) != 1:
            raise ValueError(f"{rid} 匹配到 {len(matches)} 个输入槽，无法唯一替换")
        slots[matches[0]] = slot(change["to"])
        key = rid if op == "replace" else new_id
        recipes[key] = dict(row, id=key, inputs=slots)
        applied.append(dict(change, recipe=rid, effectiveId=key))

    after = solve()
    gained, lost = after.keys() - before.keys(), before.keys() - after.keys()
    changed = sorted(x for x in after.keys() & before.keys() if after[x][0] != before[x][0])
    quests = []
    for key, quest in report.book.get("quests", {}).items():
        for task in quest["tasks"]:
            if not task.get("item"):
                continue
            options = task.get("members", [task["item"]])
            old, new = any(x in before for x in options), any(x in after for x in options)
            if old != new:
                quests.append({"quest": key, "title": quest.get("title"), "item": task["item"],
                               "before": old, "after": new})
    targets = {x: {"before": x in before, "after": x in after} for x in report.health.get("targets", {})}
    if focus is not None:
        targets[focus] = {"before": focus in before, "after": focus in after,
                          "phase": after[focus][0] if focus in after else None,
                          "via": after[focus][1] if focus in after else None}
    return {"simulation": True, "applied": applied, "targets": targets,
            "before": len(before), "after": len(after), "gained": report.page(sorted(gained)),
            "lost": report.page(sorted(lost)), "questItemChanges": report.page(quests),
            "phaseChanges": report.page([{"id": x, "before": before[x][0], "after": after[x][0]} for x in changed]),
            "scope": "仅计算资源可达性和任务物品条件，未验证机器兼容性、数量、供电或任务完成状态。"}
