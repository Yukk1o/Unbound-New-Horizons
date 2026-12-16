"""Find recipe paths that can supply a quest item before a direct prerequisite."""
from collections import defaultdict, deque
import hashlib
import json

from recipe_graph.graph.mobdrops import index_graph, pat_match
from recipe_graph.graph.simulate import prepare, trace
from recipe_graph.graph.machines import needs_table
from recipe_graph.checks.trade_access import by_output, check_offer, coverage, purchase_proofs, trial_summary


def earlier(book, key):
    todo = list(book[key]["parents"])
    seen = set()
    while todo:
        p = todo.pop()
        if p not in seen and p in book:
            seen.add(p)
            todo.extend(book[p]["parents"])
    return seen


def reachable(seeds, blocked, consumers):
    """Sparse forward closure. Never add the target itself, even via recycling."""
    routes = {x: (0, None, ()) for x in sorted(seeds - blocked)}
    queue = deque(routes)
    picked = defaultdict(dict)
    # Finish deterministic recipes before admitting another layer of mob drops.
    deferred = []
    while queue or deferred:
        if not queue:
            for out, rid, inputs in deferred:
                if out not in routes:
                    routes[out] = (0, rid, inputs)
                    queue.append(out)
            deferred.clear()
            if not queue:
                break
        res = queue.popleft()
        for r, slot in consumers.get(res, ()):
            row = picked[r["id"]]
            if slot in row:
                continue
            row[slot] = res
            if len(row) != len(r["inputs"]):
                continue
            inputs = [row[i] for i in range(len(row))]
            for out in r["outputs"]:
                if out not in routes and out not in blocked:
                    if r["id"].startswith(("@drop/", "@salvage/")):
                        deferred.append((out, r["id"], inputs))
                        continue
                    routes[out] = (0, r["id"], inputs)
                    queue.append(out)
    return routes


def reference_gate(target, parent, routes, producers, bypass):
    """Look for an actual dependency, including a competing direct recipe."""
    normal = trace(target, routes, {})
    used = parent.intersection(normal)
    # A different accepted ingredient in the same slots (coal vs charcoal)
    # does not on its own establish an alternative production process.
    if used and any(x in bypass and step["recipe"] != bypass[x]["recipe"]
                    for x, step in normal.items() if step["recipe"]):
        return sorted(used)
    # The first path may be the shortcut itself. Check direct alternatives
    # without allowing a recycling recipe to bootstrap the target.
    for r in producers[target]:
        if bypass[target]["recipe"] == r["id"]:
            continue
        direct = set()
        for slot in r["inputs"]:
            gates = parent.intersection(slot["alts"])
            if gates:
                direct.update(gates)
            elif not any(x in routes and target not in trace(x, routes, {}) for x in slot["alts"]):
                break
        else:
            if direct:
                return sorted(direct)
    return []


def assess_paths(rows, book):
    """Require a gated reference path and evidence for all item objectives."""
    covered = defaultdict(set)
    for row in rows:
        reasons = row["reviewReasons"]
        if row["ungatedTypes"]:
            reasons.append("设备条件未知")
        if row["tagOutput"]:
            reasons.append("标签产物未确认")
        if not reasons:
            covered[row["quest"], row["parent"]].add(row["item"])
    for row in rows:
        available = covered[row["quest"], row["parent"]] | set(row.pop("priorItems"))
        for task in book[row["quest"]]["tasks"]:
            if task.get("components") and not (task.get("item") or "").startswith("#"):
                row["reviewReasons"].append("物品组件未验证")
                break
            if not available.intersection(task.get("members", [])):
                if not row["reviewReasons"]:
                    row["reviewReasons"].append("未覆盖全部任务要求")
                break


def world_rules(book, cfg):
    """Each possible spawn dimension is an alternative, each entry cost is required."""
    rules = {}
    for dim, config in cfg.get("dimensions", {}).items():
        requirements = [[x] for x in config.get("requires", [])]
        quests = []
        for k, q in book.items():
            if not any(t.get("type") == "dimension" and t.get("value") == dim for t in q["tasks"]):
                continue
            quests.append(k)
            for parent in q["parents"]:
                for task in book.get(parent, {}).get("tasks", []):
                    if task.get("members") and task["members"] not in requirements:
                        requirements.append(task["members"])
                    if task.get("type") == "dimension":
                        requirements.append(["@dim/" + task["value"]])
        rules[dim] = {**config, "requirements": requirements, "quests": quests}
    return rules


def world_edges(graph, rules):
    edges = []
    roots = set()
    drops = defaultdict(list)
    for item, mobs in graph.get("lootSources", graph.get("mobSources", {})).items():
        for mob in mobs:
            drops[mob].append(item)
    for dim, rule in rules.items():
        token = "@dim/" + dim
        if rule.get("start"):
            roots.add(token)
        elif rule["requirements"]:
            edges.append({"id": token, "inputs": [{"alts": a} for a in rule["requirements"]],
                          "outputs": [token]})
        for mob in rule["mobs"]:
            if drops[mob]:
                edges.append({"id": "@drop/" + mob + "/" + dim, "inputs": [{"alts": [token]}],
                              "outputs": drops[mob]})
    return roots, edges


def annotate_sources(path):
    tools = {}
    for item, step in path.items():
        rid = step["recipe"] or ""
        if rid.startswith("@harvest/"):
            tools[item] = step["inputs"][0]
            step.update(recipe=None, harvest=True)
        elif rid.startswith("@drop/"):
            step.update(recipe=None, mobs=[rid.split("/", 2)[1]], dimension=step["inputs"][0][5:])
        elif rid.startswith("@dim/"):
            step.update(recipe=None, travel=rid[5:])
    return tools


def scan_progression(graph, book, cfg):
    pool, gates, _ = prepare(graph, cfg)
    pool = [r for r in pool if r["inputs"] and r["type"] != "recipe_graph:travel" and (r.get("machineState") in ("machine", "hand", "structure") or r["type"] == "recipe_graph:build"
                                      or pat_match(r["type"], cfg.get("types", "*")))]
    for r in pool:
        if not r.get("machineState") and r["id"] in cfg.get("tableRecipes", ()):
            r["inputs"] = r["inputs"] + [{"alts": ["minecraft:crafting_table"], "machine": True}]
    rules = world_rules(book, cfg)
    start, world = world_edges(graph, rules)
    roots = set(cfg.get("sources", [])) | start
    harvest = [{"id": "@harvest/" + tool, "inputs": [{"alts": [tool]}], "outputs": drops}
               for tool, drops in cfg.get("sourcesAfter", {}).items()]
    producers, consumers = index_graph(pool + world + harvest)
    known = {k: {x for t in q["tasks"] for x in t.get("members", [])}
             for k, q in book.items()}
    for k, q in book.items():
        known[k].update("@dim/" + t["value"] for t in q["tasks"]
                        if t.get("type") == "dimension" and t.get("value") in rules)
    # An earlier tag task does not guarantee ownership of every accepted item.
    obtained = {k: {t["item"] for t in q["tasks"] + q.get("rewards", []) if t.get("item") and not t["item"].startswith("#")
                    and not t.get("components")} for k, q in book.items()}
    findings = []
    stats = {"quests": len(book), "testedEdges": 0, "skippedEdges": 0}
    scan = graph.get("health", {}).get("interactions", {}).get("server", {}).get("trades", {})
    sales = by_output(scan) if cfg.get("checkTrades", True) else {}
    villages = graph.get("mining", {}).get("villages", [])
    stats["tradeChecks"] = []
    stats["tradeTrials"] = trial_summary(scan)
    stats["tradeMaterials"] = scan.get("materials", {})
    stats["skipReasons"] = {}
    def skip(reason):
        stats["skippedEdges"] += 1
        counts = stats["skipReasons"]
        counts[reason] = counts.get(reason, 0) + 1

    for key, q in book.items():
        for parent in q["parents"]:
            if parent not in book or not known[parent] or not known[key] or key in earlier(book, parent):
                skip("缺少物品任务或依赖异常")
                continue
            prior = earlier(book, parent)
            seeds = roots.copy()
            for p in prior:
                seeds.update(obtained[p])
            seeds.difference_update(known[parent])
            reference = None
            trade_reference = None
            targets = {x for x in known[key] - roots - known[parent] if not x.startswith("@dim/")}
            if not targets:
                skip("前置或目标已在已知来源中")
                continue
            stats["testedEdges"] += 1
            edge_checks = []
            for target in sorted(targets):
                if target not in producers and target not in sales:
                    continue
                blocked = known[parent] | {target}
                proven = reachable(roots, blocked, consumers)
                if sales.get(target):
                    # Compare identical roots with and without the prerequisite. A
                    # recipe accepting one blocked tag member may also accept others.
                    alternative = next((r["id"] for r in producers.get(target, [])
                                        if r["inputs"] and not r.get("blockedReason") and all(
                                            any(x in proven for x in slot["alts"]) for slot in r["inputs"])), None)
                    if trade_reference is None:
                        trade_reference = reachable(roots | known[parent], set(), consumers)
                    used = sorted(known[parent].intersection(trace(target, trade_reference, {}))) if not alternative else []
                for offer in sales.get(target, []):
                    check = check_offer(scan, offer, villages, proven)
                    count = sum((t.get("count") or 1) for t in q["tasks"] if target in t.get("members", []))
                    check["required"] = count
                    check["proofs"] = purchase_proofs(scan, check, count, villages, proven)
                    payments = set(check["costs"])
                    for proof in check["proofs"]:
                        payments.update(proof["stock"])
                    path = {}
                    for item in [*sorted(payments), check.get("station")]:
                        if item in proven:
                            path.update(trace(item, proven, {}))
                    annotate_sources(path)
                    status = "blocked" if check["issues"] else "candidate" if used else "independent"
                    edge_checks.append(dict(check, quest=key, parent=parent, item=target,
                        status=status, referenceGate=used, alternative=alternative, path=path))
                fallback = None
                for r in producers.get(target, []):
                    if r["id"].startswith("@harvest/"):
                        continue
                    routes = proven
                    if not all(any(x in proven for x in slot["alts"]) for slot in r["inputs"]):
                        if fallback is None:
                            fallback = reachable(seeds, blocked, consumers)
                        routes = fallback
                    inputs = [next((x for x in slot["alts"] if x in routes), None) for slot in r["inputs"]]
                    if None in inputs:
                        continue
                    routes[target] = (0, r["id"], inputs)
                    path = trace(target, routes, {})
                    del routes[target]
                    missing = sorted(x for x, step in path.items() if not step["recipe"] and x not in roots)
                    for x in missing:
                        if x in proven:
                            path.update(trace(x, proven, {}))
                    missing = sorted(set(missing) - proven.keys())
                    tools = annotate_sources(path)
                    recipe_ids = [step["recipe"] for step in path.values() if step["recipe"]]
                    if r["id"].startswith("@drop/"):
                        recipe_ids.insert(0, r["id"])
                    if reference is None:
                        reference = reachable(seeds | known[parent], set(), consumers)
                    used = reference_gate(target, known[parent], reference, producers, path)
                    reasons = []
                    if any(rid.startswith("@salvage/") for rid in recipe_ids):
                        reasons.append("依赖遗迹生成与拆取")
                    if any(rid.startswith(("@breed/", "@apiary/")) or "/forestry:" in rid and rid.startswith("@mine/")
                           for rid in recipe_ids):
                        reasons.append("需核实蜂巢生成、温湿度和养殖条件")
                    if missing:
                        reasons.append("前置来源未证实")
                    if any(step["mobs"] for step in path.values()):
                        reasons.append("生物生成与掉落条件待核对")
                    if not used:
                        reasons.append("常规路线未使用该前置")
                    if any(step["recipe"] and graph["recipes"][step["recipe"]].get("outputChances", {}).get(item, 1) < 1
                           for item, step in path.items()):
                        reasons.append("概率产物")
                    findings.append({"referenceGate": used, "reviewReasons": reasons, "priorItems": sorted(roots & known[key]),
                                     "kind": "bypass", "quest": key, "parent": parent, "item": target,
                                     "blocked": sorted(known[parent]), "recipes": recipe_ids, "path": path,
                                     "sourceTools": tools, "unproven": missing,
                                     "sources": sorted((roots - start).intersection(path)),
                                     "tagOutput": any(step["recipe"] and graph["recipes"][step["recipe"]].get("rawOutputs")
                                                      and item not in graph["recipes"][step["recipe"]]["rawOutputs"]
                                                      for item, step in path.items()),
                                     "ungatedTypes": sorted({graph["recipes"][rid]["type"] for rid in recipe_ids
                                          if rid in graph["recipes"] and rid not in gates
                                          and graph["recipes"][rid].get("machineState") not in ("machine", "hand", "structure")
                                          and graph["recipes"][rid]["type"] not in
                                          ("recipe_graph:build", "minecraft:crafting_shaped", "minecraft:crafting_shapeless",
                                           "immersiveengineering:shaped_fluid", "immersiveengineering:shapeless_fluid")})})
            if edge_checks:
                purchased = {r["item"] for r in edge_checks if r.get("station") and any(
                    p["village"] and not p["missing"] for p in r["proofs"])}
                if purchased:
                    available = reachable(roots | purchased, known[parent], consumers)
                    missing = coverage(q["tasks"], set(available))
                    for row in edge_checks:
                        row["afterPurchases"] = {"items": sorted(purchased), "missing": missing}
                        if missing and row["status"] == "candidate" and row["item"] in purchased:
                            row["status"] = "partial"
                stats["tradeChecks"].extend(edge_checks)
    return findings, stats


def classify(rows, rules, *, identity_key=None):
    """A rule suppresses one finding, never a graph edge used by other checks."""
    allowed = {"id", "kind", "quest", "parent", "item", "recipe", "reason"}
    if not isinstance(rules, list):
        raise ValueError("白名单应为数组")
    for rule in rules:
        if (not isinstance(rule, dict) or set(rule) - allowed
                or not any(rule.get(k) for k in ("id", "quest", "item", "recipe"))
                or any(not (isinstance(v, str) and v or isinstance(v, list) and v and
                            all(isinstance(x, str) and x for x in v)) for k, v in rule.items() if k != "reason")):
            raise ValueError(f"白名单需指定 id、quest、item 或 recipe，检查字段名：{rule}")
    pending, ignored = [], []
    for row in rows:
        identity = {k: row.get(k) for k in ("kind", "quest", "parent", "item", "recipes", "inputs", "scenario", "rates")}
        if identity_key:
            identity = identity_key(row, identity)
        row["id"] = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()[:16]
        for rule in rules:
            if "recipe" in rule and not any(pat_match(rid, rule["recipe"]) for rid in row["recipes"]):
                continue
            if all(k in row and pat_match(row[k], v) for k, v in rule.items() if k not in ("recipe", "reason")):
                ignored.append({**row, "rule": rule})
                break
        else:
            pending.append(row)
    return pending, ignored
