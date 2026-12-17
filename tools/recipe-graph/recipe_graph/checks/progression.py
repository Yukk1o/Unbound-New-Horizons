"""Find recipe paths that can supply a quest item before a direct prerequisite."""
from collections import defaultdict, deque
import hashlib
import json

from recipe_graph.checks.inventory import simulate_inventory
from recipe_graph.graph.routes import index_graph
from recipe_graph.graph.mobdrops import pat_match
from recipe_graph.graph.simulate import prepare, trace
from recipe_graph.graph.machines import needs_table
from recipe_graph.checks.trade_access import by_output, check_offer, purchase_stock, purchase_proofs, trial_summary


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


def quest_coverage(tasks, available, tentative=()):
    """Report objective coverage separately from inventory and component proof."""
    missing, quantities, components, uncertain = [], {}, [], []
    for task in tasks:
        name = task.get("item") or task.get("type", "?")
        choices = task.get("members", [])
        if name == "dimension" and task.get("value"):
            name = "@dim/" + task["value"]
            choices = [name]
        if task.get("components") and not name.startswith("#"):
            components.append(name)
        if not any(x in available for x in choices):
            (uncertain if any(x in tentative for x in choices) else missing).append(name)
        if task.get("item"):
            quantities[name] = quantities.get(name, 0) + (task.get("count") or 1)
    return {"total": len(tasks), "missing": missing, "uncertain": uncertain, "components": components,
            "quantities": {x: n for x, n in quantities.items() if n > 1}}


def assess_paths(rows, book, recipes=None, lookup=None, drop_counts=None):
    """Only independently supported paths under the same exclusion can count."""
    covered, tentative = defaultdict(set), defaultdict(set)
    paths = defaultdict(dict)
    for row in rows:
        reasons = row["reviewReasons"]
        if row["ungatedTypes"]:
            reasons.append("设备条件未知")
        if row["tagOutput"]:
            reasons.append("标签产物未确认")
        key = row["quest"], row["parent"]
        # A reliable independent source can satisfy a sibling objective without
        # itself being evidence that the normal route depends on the gate.
        paths[key].setdefault(row["item"], row["path"])
        if set(reasons) - {"常规路线未使用该前置"}:
            tentative[key].add(row["item"])
        else:
            covered[key].add(row["item"])
            paths[key][row["item"]] = row["path"]
    for row in rows:
        available = covered[row["quest"], row["parent"]] | set(row.pop("priorItems"))
        check = quest_coverage(book[row["quest"]]["tasks"], available, tentative[row["quest"], row["parent"]])
        row["questCoverage"] = check
        if recipes is not None:
            key = row["quest"], row["parent"]
            path = {x: {} for x in available if x not in paths[key]}
            for witness in paths[key].values():
                path.update(witness)
            path.update(row["path"])
            check["inventory"] = simulate_inventory(book[row["quest"]]["tasks"], path, recipes,
                                                    lookup=lookup, preferred=row["item"], drop_counts=drop_counts)
        for field, reason in (("missing", "未覆盖全部任务要求"), ("components", "物品组件未验证"),
                              ("uncertain", "任务来源待核实"), ("quantities", "任务数量未验证")):
            if check[field]:
                row["reviewReasons"].append(reason)


def world_rules(book, cfg):
    """Each possible spawn dimension is an alternative, each entry cost is required."""
    rules = {}
    for dim, config in cfg.get("dimensions", {}).items():
        requirements = [[x] for x in config.get("requires", [])]
        requirements.extend(config.get("requiresAny", []))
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


def purchase_samples(scan, trials):
    """Keep each observed sequence separate, including single-product witnesses."""
    for raw, trial in zip(scan["trials"], trials):
        if trial.get("error"):
            continue
        if trial.get("purchased"):
            initial, purchased = purchase_stock(raw["bundle"])
            yield dict(trial, stock=initial, purchased=purchased)
        for item, target in raw.get("targets", {}).items():
            sample = target.get("witness")
            if not sample or not sample["sales"] or any(x["result"][0] != item for x in sample["sales"]):
                continue
            initial, purchased = purchase_stock(sample)
            yield {"merchant": trial["merchant"], "variant": trial["variant"], "seed": sample["seed"],
                   "stock": initial, "purchased": purchased}


def replay_trades(book, known, roots, consumers, scan, villages, stats, pool, lookup):
    """Compare closures with the same excluded gate. Never add offers to the real graph."""
    indirect = stats["indirectTrades"] = []
    stats["tradeComparisons"] = 0
    samples = list(purchase_samples(scan, stats["tradeTrials"]))
    if not samples:
        return
    recipes = {r["id"]: r for r in pool}
    machines = {x for r in pool for slot in r["inputs"] if slot.get("machine") for x in slot["alts"]}
    descendants = defaultdict(list)
    for key in book:
        parents = earlier(book, key)
        if key not in parents and known[key]:
            for parent in sorted(parents):
                if known[parent]:
                    descendants[parent].append(key)
    direct = defaultdict(list)
    for row in stats["tradeChecks"]:
        direct[row["parent"]].append(row)
    normal = reachable(roots, set(), consumers)
    witnesses = {x: set(trace(x, normal, {})) for t in samples for x in t["purchased"] if x in normal}

    def score(result):
        inv = result["inventory"]
        return (len(result["missing"]), bool(inv["unknown"]), sum(inv["shortage"].values()))

    for parent, children in descendants.items():
        blocked = known[parent]
        # A surviving witness proves that removing this gate cannot make the purchase useful.
        if not direct[parent] and all(x in witnesses and blocked.isdisjoint(witnesses[x])
                                      for t in samples for x in t["purchased"]):
            continue
        before = reachable(roots, blocked, consumers)
        targets = defaultdict(list)
        for key in children:
            for item in known[key].difference(before, blocked):
                targets[item].append(key)
        seen, closures = set(), {}
        for sample in samples:
            merchant, bought = sample["merchant"], sample["purchased"]
            extra = bought.keys() - before.keys()
            if not extra or blocked.intersection(bought) or not sample["stock"].keys() <= before.keys():
                continue
            station = next((x for x in scan.get("stations", {}).get(merchant, []) if x in before), None)
            village = next((v for v in villages if v["variant"] == sample["variant"]
                            and "@dim/" + v["dimension"] in before), None)
            if not station or not village:
                continue
            keyset = frozenset(extra)
            if keyset not in closures:
                closures[keyset] = reachable(roots | extra, blocked, consumers)
                stats["tradeComparisons"] += 1
            after = closures[keyset]

            def inventory(tasks, preferred):
                # Reusable pre-trade sources stay conditional. Only the purchased
                # stacks have a measured limit. Keep the selected downstream path.
                path = {x: {} for x in after if x.startswith("@dim/")}
                for task in tasks:
                    for x in task.get("members", []):
                        if x in after:
                            path.update(trace(x, after, {}))
                for x in path.keys() & before.keys():
                    path[x] = {}
                return simulate_inventory(tasks, path, recipes, bought, lookup, preferred)

            for row in direct[parent]:
                if (row["offer"]["merchant"] != merchant or row["issues"] or
                        bought.get(row["item"], 0) < row["required"] or not any(
                            p["village"] and not p["missing"] and p["variant"] == sample["variant"]
                            for p in row["proofs"])):
                    continue
                check = quest_coverage(book[row["quest"]]["tasks"], after)
                check["inventory"] = inventory(book[row["quest"]]["tasks"], row["item"])
                previous = row.get("afterPurchases")
                if not previous or score(check) < score(previous):
                    row["afterPurchases"] = dict(check, items=sorted(bought), seed=sample["seed"])
                    if row["referenceGate"]:
                        row["status"] = ("partial" if check["missing"] or check["components"] or
                                         check["inventory"]["shortage"] else "candidate")
            for item in sorted((after.keys() - before.keys() - extra) & (targets.keys() | machines)):
                if item in seen or item.startswith("@"):
                    continue
                path = trace(item, after, {})
                used = sorted(extra.intersection(path))
                if not used:
                    continue
                seen.add(item)
                annotate_sources(path)
                for key in targets.get(item, [None]):
                    tasks = book[key]["tasks"] if key else [{"members": [item], "item": item}]
                    check = quest_coverage(tasks, after)
                    check["inventory"] = inventory(tasks, item)
                    indirect.append(dict(parent=parent, quest=key, item=item, machine=item in machines,
                        merchant=merchant, seed=sample["seed"], village=village, station=station,
                        stock=sample["stock"], purchased=bought, used=used, path=path,
                        questCoverage=check))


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
    # Equal-depth witnesses must not depend on codec ordering or generated recipe IDs.
    ordered = [dict(r, outputs=sorted(r["outputs"])) for r in pool + world + harvest]
    producers, consumers = index_graph(ordered, aliases=cfg.get("recipeAliases"))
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
                    inputs = [min((x for x in slot["alts"] if x in routes), default=None) for slot in r["inputs"]]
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
                    findings.append({"referenceGate": used, "reviewReasons": reasons, "priorItems": sorted((roots - known[parent]) & known[key]),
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
            stats["tradeChecks"].extend(edge_checks)
    if sales and stats["tradeTrials"]:
        replay_trades(book, known, roots, consumers, scan, villages, stats, pool, cfg.get("batchLookup"))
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
