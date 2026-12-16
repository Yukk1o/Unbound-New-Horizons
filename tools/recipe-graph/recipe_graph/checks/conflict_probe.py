"""Interpret server samples and replay a separate default-selection hypothesis."""
from collections import Counter

from recipe_graph.checks import first_source
from recipe_graph.checks.conflicts import sample
from recipe_graph.checks.cycle_gate import dependencies
from recipe_graph.graph.mobdrops import build_routes, index_graph


def execution(row, case):
    """Keep control experiments separate from a cold start and from gate decisions."""
    mmcr = case["method"] == "mmcr.search"
    result = {"mode": "plan" if mmcr else "ticks", "cache": [], "seeded": [], "repeat": []}
    if case.get("executionError"):
        result["error"] = case["executionError"]
    if case.get("block"):
        result["block"] = case["block"]
    if case.get("ports"):
        result["ports"] = case["ports"]

    def completed(run):
        if not run or run.get("id") not in case["matches"] or not run.get("outputs"):
            return False
        if mmcr:
            return run.get("inputs") is True and run.get("done") is True
        return (run.get("status") == "IDLE" and run.get("duration", 0) > 0
                and run.get("ticks") == run["duration"])

    def verified(run, rid):
        if rid not in row["recipes"] or not completed(run) or run["id"] != rid:
            return False
        expected = row["process"]["results"][row["recipes"].index(rid)]
        return sorted(map(tuple, run["outputs"])) == sorted(map(tuple, expected))

    cold = case.get("execution")
    if not completed(cold):
        result.setdefault("error", "未能核对空输出仓的加工结果")
        return result
    rid = cold["id"]
    if rid in row["recipes"] and not verified(cold, rid):
        result["error"] = "空输出仓的实际产物或数量与配方不符"
        return result
    result["cold"] = cold
    reverse = case.get("reversed")
    if (completed(reverse) and (reverse["id"] not in row["recipes"] or verified(reverse, reverse["id"]))):
        result["reversed"] = reverse
    if case.get("accessError"):
        result["accessError"] = case["accessError"]
    for access in case.get("outputAccess", []):
        sides = access.get("insert")
        if (access.get("item") in {x for x, _ in row["outputs"]}
                and type(access.get("guiInput")) is bool and isinstance(sides, list)
                and len(sides) == 6 and all(type(v) is bool for v in sides)):
            result.setdefault("outputAccess", {})[access["item"]] = {
                "guiInput": access["guiInput"], "insertingSides": sum(sides)}
    for trial in case.get("trials", []):
        target = trial.get("id") if mmcr else trial.get("requested")
        if target == rid or not verified(trial, target):
            continue
        if not mmcr:
            result["cache"].append(target)
        seeded = trial.get("seeded")
        if verified(seeded, target):
            result["seeded"].append(target)
            if not mmcr and verified(seeded.get("repeat"), target):
                result["repeat"].append(target)
    return result


def observation(row, checks, *, automated=False):
    expected = sample(row)
    if expected is None:
        return {"status": "UNVERIFIED", "reason": "仅核对配方输入，未实测机器选方或优先级"}
    found = [case for case in checks if all(case.get(k) == v for k, v in expected.items())]
    unknown = {"status": "UNVERIFIED"}
    if len(found) != 1:
        return dict(unknown, reason="缺少唯一的同输入服务端样本")
    case = found[0]
    if automated:
        case = dict(case.get("crafter", {}), matches=case.get("matches", []))
    if case.get("error"):
        return dict(unknown, reason=case["error"])
    if "process" in row:
        method = "mmcr.search" if row["domain"].startswith("mmcr:") else "mbd2.lookup"
        matches = case.get("matches", [])
        first = case.get("first")
        if (case.get("method") != method or not set(row["recipes"]).issubset(matches)
                or not first or first not in matches):
            return dict(unknown, reason="服务端未同时匹配两条配方或未返回首选候选", matches=matches)
        evidence = {"status": "MATCHED", "method": method, "matches": matches, "first": first,
                    "reason": "独立控制器的搜索首选" if method == "mmcr.search" else "运行时索引首选"}
        if "execution" in case or case.get("executionError"):
            evidence["execution"] = execution(row, case)
        else:
            evidence["reason"] += "，无加工记录"
        return evidence
    selected = case.get("selected")
    if not set(row["recipes"]).issubset(case.get("matches", [])) or selected not in row["recipes"]:
        return dict(unknown, reason="未同时匹配两条配方或默认选中了其他配方", selected=selected)
    pos = row["recipes"].index(selected)
    if case.get("output") != row["outputs"][pos]:
        return dict(unknown, reason="选中配方的实际产物与预期不符", selected=selected)
    return {"status": "CONFIRMED" if row["overlap"] == "exact" else "PARTIAL",
            "selected": selected, "other": row["recipes"][1 - pos], "output": case["output"]}


def source_notes(item, evidence):
    """Shared human-readable text for the Markdown and offline graph."""
    notes = []
    for sample in evidence["machines"].values():
        reverse = sample["reversed"]
        if reverse:
            notes.append("反序投料与空仓结果一致" if reverse == sample["cold"] else
                         "反序投料结果不同 · " + "、".join(x for x, _ in reverse))
        if access := sample["access"]:
            gui = "允许" if access["guiInput"] else "禁止"
            notes.append(f"输出槽界面配置{gui}放入，六面中 {access['insertingSides']} 面接受插入")
    if "tables" in evidence:
        notes.append(f"直接任务奖励 {len(evidence['rewards'])} 条，{evidence['tables']} 张战利品表中物品或标签命中 "
                     f"{len(evidence['loot'])} 条")
        if evidence["failedTables"] or evidence["unknownTags"]:
            notes.append(f"未读取 {evidence['failedTables']} 张表，未解析标签 {evidence['unknownTags']} 条")
    notes.extend(row["note"] for row in evidence.get("selfDrops", {}).values())
    notes.extend(evidence.get("tradeNotes", []))
    actions = evidence.get("actions", [])
    valid = [a for a in actions if not a.get("error") and a.get("after")]
    if len(valid) != len(actions) or evidence.get("error"):
        notes.append("交互测试不完整，请查看原始记录")
    clicks = [a for a in valid if a["action"] == "use"]
    if clicks:
        changed = sum(a["after"] == item or item in a["items"] for a in clicks)
        notes.append(f"右键 {len(clicks)} 次，旋转 {sum(a['rotated'] for a in clicks)} 次，"
                     f"目标方块或背包物品命中 {changed} 次")
    for action in valid:
        if action["action"] == "mine":
            drops = action["drops"]
            if item in action["items"] or item in drops:
                notes.append("拆除后取得目标物品")
            elif drops == [action["block"]]:
                notes.append("拆除只掉落原方块")
            else:
                notes.append("拆除结果待核对")
    return list(dict.fromkeys(notes))


def classify_block_tables(item, evidence, owners, placements):
    """A mining drop requires an obtainable block. Never infer ownership from the table path."""
    remaining = []
    for table in evidence["loot"]:
        owner = owners.get(table, {})
        if owner.get("blocks") != [{"block": item, "item": item}] or owner.get("parents") != []:
            remaining.append(table)
            continue
        world = (placements or {}).get(item)
        if world is None:
            note = "自身掉落，缺少世界生成扫描记录"
        elif world["locations"]:
            note = "自身掉落，发现方块生成位置，需核对维度与采掘条件"
        elif world["references"]:
            note = "自身掉落，生成配置或结构模板含该方块，实际生成待核实"
        else:
            note = "仅掉落方块自身，未发现自然生成或遗迹来源，不计作首件途径"
        exclude = world is not None and not world["locations"] and not world["references"]
        evidence.setdefault("selfDrops", {})[table] = {
            "placement": world, "excluded": exclude, "note": note}
        if not exclude:
            remaining.append(table)
    evidence["loot"] = remaining


def source_checks(item, server, placements=None):
    loot = server.get("loot", {})
    checks = server.get("result", {})
    evidence = {}
    scan = server.get("trades", {})
    offers = scan.get("offers", [])
    sellers = {row["merchant"] for row in offers}
    trader = "minecraft:wandering_trader"
    if (server.get("tradeError") or not scan.get("complete") or scan.get("failed")
            or trader not in sellers or not sellers - {trader}
            or (item == "minecraft:filled_map" and scan.get("maps"))):
        evidence["tradeIncomplete"] = True
    for row in offers:
        if row["result"][0] != item or any(cost == item for cost, _ in row["costs"]):
            continue
        evidence.setdefault("trades", []).append(row)
        tier = "交易池" if row["merchant"] == trader else "等级"
        costs = " + ".join(f"{key} × {n:g}" for key, n in row["costs"])
        evidence.setdefault("tradeNotes", []).append(
            f"{row['merchant']} · {tier} {row['tier']} · {costs} → {item} × {row['result'][1]:g}")
    if item in server.get("targets", ()) and loot.get("checked") and "tagHits" in checks:
        evidence.update(tables=loot["checked"], failedTables=len(loot.get("failed", [])),
                        unknownTags=len(checks.get("unknownTags", [])),
                        loot=[x["table"] for x in loot.get("hits", []) + checks["tagHits"] if x["item"] == item],
                        rewards=[x["quest"] for x in checks["rewards"] if x["item"] == item])
        classify_block_tables(item, evidence, loot.get("owners", {}), placements)
    actions = [x for x in server.get("portClicks", []) if x["target"] == item]
    if actions:
        evidence["actions"] = actions
    if server.get("portError"):
        evidence["error"] = server["portError"]
    return evidence


def first_sources(trial, rows, server, placements=None):
    """Summarize witnesses without promoting a simulated inventory write to a player route."""
    sources = {}
    for item in trial.get("lost", []):
        machines = {}
        for row in rows:
            test = row["probe"].get("execution", {})
            if not test.get("cold") or item not in [x for x, _ in row.get("outputs", ())]:
                continue
            machines[row["id"]] = {
                "block": test.get("block"), "cold": test["cold"]["outputs"],
                "reversed": test.get("reversed", {}).get("outputs"),
                "access": test.get("outputAccess", {}).get(item)}
        if not machines:
            continue
        evidence = source_checks(item, server, placements)
        evidence["machines"] = machines
        evidence["notes"] = source_notes(item, evidence)
        sources[item] = evidence
    return sources


def analyze(graph, audit, quests):
    rows = [row for group in ("active", "ignored") for row in audit[group] if row["kind"] == "conflict"]
    if not rows:
        return {}
    live = graph.get("snapshot", {}).get("source") == "runtime"
    server = graph.get("health", {}).get("interactions", {}).get("server", {}) if live else {}
    checks = server.get("conflicts", [])
    selectors = server.get("conflictSelectors", [])
    for row in rows:
        row["probe"] = observation(row, checks)
        if row["domain"] == "minecraft:crafting":
            row["crafter"] = observation(row, checks, automated=True)
            if selectors:
                row["probe"].update(status="UNVERIFIED", reason="检测到切换模组，未验证玩家选择 " + ", ".join(selectors))
    summary = {"counts": dict(Counter(r["probe"]["status"] for r in rows)),
               "scope": "仅实测样本的默认匹配。假设完全重叠中未选中的配方始终不可用，独立试算，不改变主图或 CI 判定。"}
    summary["selectors"] = selectors
    summary["channels"] = {}
    combined = set()
    for name, key in (("manual", "probe"), ("machine", "probe"), ("crafter", "crafter")):
        observations = [r[key] for r in rows if (r["domain"] == "minecraft:crafting") == (name != "machine")]
        winners = {(case.get("crafter", {}) if name == "crafter" else case).get("selected") for case in checks}
        excluded = {o["other"] for o in observations if o["status"] == "CONFIRMED"} - winners
        if name != "crafter":
            combined.update(excluded)
        summary["channels"][name] = {"counts": dict(Counter(o["status"] for o in observations)),
                                     "excluded": sorted(excluded)}
    if not graph.get("solver") or not live:
        return summary
    # Separate counterfactual. Seeding cannot establish a first source.
    placements = graph.get("mining", {}).get("placements")
    cold_ids, competitors = set(), set()
    for row in rows:
        run = row["probe"].get("execution", {}).get("cold")
        if run:
            cold_ids.add(run["id"])
            competitors.update(row["recipes"])
    if competitors:
        trial = replay(graph, quests, competitors - cold_ids)
        trial["scope"] = "只保留常规投料下的空仓选方。反序投料、样板和切换操作不计入本次试算。"
        trial["firstSources"] = first_sources(trial, rows, server, placements)
        summary["coldStart"] = trial
    cache = {}
    for channel in summary["channels"].values():
        key = tuple(channel["excluded"])
        if key and key not in cache:
            cache[key] = replay(graph, quests, set(key))
        if key:
            channel.update(cache[key])
    if combined:
        key = tuple(sorted(combined))
        summary.update(cache[key] if key in cache else replay(graph, quests, combined))
    active = [r for r in audit["active"] if r["kind"] == "conflict"]
    losers = first_source.candidates(active)
    if losers:
        trial = replay(graph, quests, set(losers))
        checks = {item: source_checks(item, server, placements) for pairs in losers.values() for row in pairs
                  for group in row.get("process", {}).get("results", [row["outputs"]]) for item, _ in group}
        summary["firstSource"] = first_source.assess(graph, losers, trial, checks)
        scan = server.get("trades", {})
        summary["firstSource"]["tradeCoverage"] = {
            "listings": scan.get("listings", 0), "offers": len(scan.get("offers", [])),
            "failed": scan.get("failed", 0), "maps": scan.get("maps", 0),
            "incomplete": any(e.get("tradeIncomplete") for e in checks.values())}
    return summary


def replay(graph, quests, excluded):
    summary = {}
    solver = graph["solver"]
    excluded = excluded.intersection(graph["recipes"]).difference(solver["inactive"])
    if not excluded:
        return summary
    inactive = set(solver["inactive"])
    active = [r for rid, r in graph["recipes"].items() if rid not in inactive]

    def solve(recipes):
        return build_routes(recipes, index_graph(recipes)[1], *solver["roots"], solver["gates"])

    before = graph["routes"]
    if {x: v[0] for x, v in solve(active).items()} != {x: v["phase"] for x, v in before.items()}:
        return dict(summary, error="基线复算不一致，已跳过试算")
    after = solve([r for r in active if r["id"] not in excluded])
    lost = before.keys() - after.keys()
    machines = {x for r in active for slot in r["inputs"] if slot.get("machine") for x in slot["alts"]}
    hits = []
    for qid, quest in quests.items():
        for task in quest["tasks"]:
            options = set(task.get("members") or [task.get("item")])
            if task.get("type") == "dimension" and task.get("value"):
                options = {"@dim/" + task["value"]}
            if options & lost and not options.intersection(after):
                hits.append({"quest": qid, "title": quest.get("title"), "items": sorted(options & lost)})
    producers = {x: [r for r in ids if r not in excluded] for x, ids in graph["producers"].items()}
    simulated = dict(graph, routes=after, producers=producers)

    def groups(view):
        return {tuple(sorted(row["inputs"])) for row in dependencies(view)}

    original, trial = groups(graph), groups(simulated)
    # Follow baseline witnesses only. A lost resource may have multiple upstream causes.
    causes = {}
    for x in sorted(lost):
        todo, seen, reasons = [x], set(), set()
        while todo:
            node = todo.pop()
            if node in seen:
                continue
            seen.add(node)
            step = before[node]
            if step["recipe"] in excluded:
                reasons.add(step["recipe"])
            todo.extend(v for v in step["inputs"] if v in lost)
        causes[x] = sorted(reasons)
    return dict(summary, excluded=sorted(excluded), before=len(before), after=len(after),
                lost=sorted(lost), causes=causes, quests=hits, machines=sorted(machines & lost),
                dimensions=sorted(x for x in lost if x.startswith("@dim/")),
                newGroups=sorted(trial - original), removedGroups=sorted(original - trial))
