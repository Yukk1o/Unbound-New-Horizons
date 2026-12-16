"""Interpret server samples and replay a separate default-selection hypothesis."""
from collections import Counter

from recipe_graph.checks.conflicts import sample
from recipe_graph.checks.cycle_gate import dependencies
from recipe_graph.graph.mobdrops import build_routes, index_graph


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
        return {"status": "MATCHED", "method": method, "matches": matches, "first": first,
                "reason": ("独立控制器、临时总线和空输出仓下的搜索结果" if method == "mmcr.search"
                           else "按运行时索引和原料条件匹配的首条候选") + "，未验证整机执行"}
    selected = case.get("selected")
    if not set(row["recipes"]).issubset(case.get("matches", [])) or selected not in row["recipes"]:
        return dict(unknown, reason="未同时匹配两条配方或默认选中了其他配方", selected=selected)
    pos = row["recipes"].index(selected)
    if case.get("output") != row["outputs"][pos]:
        return dict(unknown, reason="选中配方的实际产物与预期不符", selected=selected)
    return {"status": "CONFIRMED" if row["overlap"] == "exact" else "PARTIAL",
            "selected": selected, "other": row["recipes"][1 - pos], "output": case["output"]}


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
