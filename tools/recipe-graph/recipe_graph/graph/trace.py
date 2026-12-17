"""Explain producer chains, inspect missing prerequisites and replay alternatives."""
from recipe_graph.graph.recipes import resolve_tags
from recipe_graph.graph.routes import build_routes, index_graph


def trial_routes(spec, recipes, routes, seeds, tags):
    """Test extra routes in isolation. Keep the original producer and all other slots."""
    if not spec:
        return {}
    targets = spec["targets"]
    changes = spec["alternatives"]
    result = {"alternatives": changes, "targets": targets}
    additions = []
    for i, change in enumerate(changes):
        item = change["output"]
        matches = [(r, j) for r in recipes if r["outputs"] == [item] and r["type"] == change["type"]
                   for j, slot in enumerate(r["inputs"]) if slot.get("raw") == [change["from"]]
                   and bool(slot.get("machine")) == change.get("machine", False)]
        if len(matches) != 1:
            return dict(result, skipped=f"{item} 匹配到 {len(matches)} 个槽位，请复核配置")
        original, j = matches[0]
        slots = list(original["inputs"])
        replacement = dict(slots[j], raw=[change["to"]])
        resolve_tags([{"inputs": [replacement], "outputs": []}], tags)
        if not replacement["alts"]:
            return dict(result, skipped=f"{item} 候选前置为空")
        slots[j] = replacement
        additions.append(dict(original, id=f"@trial/{i}/{original['id']}", inputs=slots))

    def evaluate(label, extra):
        rows = recipes + extra
        trial = build_routes(rows, index_graph(rows)[1], *seeds)
        return {"label": label, "added": len(trial.keys() - routes.keys()),
                "unlocked": [x for x in targets if x not in routes and x in trial],
                "missing": [x for x in targets if x not in trial]}

    cases = [evaluate("全部候选", additions)]
    if len(additions) > 1:
        cases.extend(evaluate("去掉 " + change["output"], additions[:i] + additions[i+1:])
                     for i, change in enumerate(changes))
    return dict(result, cases=cases)


def route_roots(target, routes):
    stack = [(target, None)]
    seen = set()
    roots = []
    while stack:
        res, via = stack.pop()
        phase, recipe, inputs = routes[res]
        if phase == 0:
            continue
        if recipe is None:
            roots.append({"res": res, "via": via})
            stack.extend((a, via) for a in inputs)
        elif res not in seen:
            seen.add(res)
            stack.extend((a, recipe) for a in inputs)
    return roots


def explain(target, reach, producers, max_depth=12, max_candidates=4, max_alt_expand=3, max_nodes=2500):
    """按「缺口最少的候选配方」展开成解释图（DAG：同一资源只展开一次；节点数设上限，防爆炸）。"""
    memo = {}
    visiting = set()
    created = [0]

    def rec(res, depth):
        if res in reach:
            return None
        prods = producers.get(res) or []
        if not prods:
            return {"res": res, "reason": "NO_RECIPE"}
        if res in visiting:
            return {"res": res, "reason": "CYCLE"}
        if res in memo:
            return memo[res]
        if depth >= max_depth:
            return {"res": res, "reason": "DEPTH_LIMIT"}
        if created[0] >= max_nodes:
            return {"res": res, "reason": "BUDGET"}
        created[0] += 1
        cands = []
        for r in prods:
            failing = [s for s in r["inputs"] if not s["alts"] or not any(a in reach for a in s["alts"])]
            if not failing:
                continue
            cands.append((len(failing), len(r["inputs"]), r["id"], r, failing))
        if not cands:
            return {"res": res, "reason": "NO_RECIPE"}
        cands.sort(key=lambda x: (x[0], x[1], x[2]))
        best = cands[0][0]
        chosen = [c for c in cands if c[0] == best][:max_candidates]
        node = {"res": res, "reason": None, "recipes": []}
        visiting.add(res)
        for _nf, _ni, _rid, r, failing in chosen:
            rnode = {"id": r["id"], "type": r["type"], "missing": []}
            for slot in failing:
                alts = slot["alts"]
                if not alts:
                    rnode["missing"].append({"alts": slot["raw"], "unresolved_tag": True, "children": []})
                    continue
                pick = sorted(alts, key=lambda a: (0 if producers.get(a) else 1, a))[:max_alt_expand]
                kids = []
                for a in pick:
                    child = rec(a, depth + 1)
                    if child:
                        kids.append(child)
                rnode["missing"].append({"alts": alts, "shown": pick, "children": kids})
            node["recipes"].append(rnode)
        visiting.discard(res)
        memo[res] = node
        return node

    return rec(target, 0)


def collect_leaves(node, via, out, seen=None, path=()):
    """收集解释图里的叶子（无配方 / 标签未解析），DAG 共享节点只走一次。"""
    if not node:
        return
    if seen is None:
        seen = set()
    key = (id(node), via)
    if key in seen:
        return
    seen.add(key)
    if not node.get("recipes"):
        leaf = {"path": path, "res": node.get("res"), "reason": node.get("reason"), "via": via[0] if via else None, "via_type": via[1] if via else None}
        out.append(leaf)
        return
    for r in node["recipes"]:
        for m in r["missing"]:
            if m.get("unresolved_tag"):
                for tag in m["alts"] or ["?"]:
                    out.append({"res": None, "reason": "TAG_UNRESOLVED", "tag": tag,
                                "path": path + (r["id"],), "via": r["id"], "via_type": r["type"]})
            for c in m["children"]:
                collect_leaves(c, (r["id"], r["type"]), out, seen, path + (r["id"],))
