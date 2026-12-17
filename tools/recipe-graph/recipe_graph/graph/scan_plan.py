"""Select unresolved cycle members and prerequisites for first-copy evidence."""
from collections import Counter, deque
import re


def is_item(key):
    return bool(re.fullmatch(r"[a-z0-9_.-]+:[a-z0-9_./-]+", key))


def build(graph, watched=()):
    """Walk all missing AND slots and all OR choices, without expanding satisfied slots.

    The witness kept for each node is the shortest discovery path. The original
    producers retain *every* branch, so a shared input is not mistaken for a
    necessary one. Neither this walk nor the server scan grants any resource.
    """
    from recipe_graph.checks.cycle_gate import dependencies

    watched = set(watched)
    groups = list(dependencies(graph))
    members = {x for group in groups for x in group["inputs"]}
    roots = members | (watched - graph["routes"].keys())
    inactive = set(graph.get("solver", {}).get("inactive", ()))
    todo = deque(sorted(roots))
    nodes = {key: dict(depth=0, role="cycle" if key in members else "watch") for key in todo}
    gaps = []
    while todo:
        item = todo.popleft()
        for rid in sorted(graph["producers"].get(item, ())):
            row = graph["recipes"][rid]
            if rid in inactive or row.get("blockedReason"):
                continue
            for idx, slot in enumerate(row["inputs"], 1):
                if any(x in graph["routes"] for x in slot["alts"]):
                    continue
                choices = sorted(set(slot["alts"]))
                if not choices:
                    gaps.append(dict(item=item, recipe=rid, slot=idx, raw=slot.get("raw", [])))
                for choice in choices:
                    if choice in nodes:
                        continue
                    role = ("machine" if slot.get("machine") else "tool" if slot.get("tool")
                            else "travel" if item.startswith("@dim/") else "input")
                    nodes[choice] = dict(depth=nodes[item]["depth"] + 1, via=item, recipe=rid,
                                         slot=idx, role=role, alternatives=len(choices))
                    todo.append(choice)
    return dict(groups=len(groups), members=sorted(members), nodes=nodes, gaps=gaps,
                targets=sorted(x for x in nodes.keys() | watched if is_item(x)))


def trace(plan, item):
    """Return a cycle-safe discovery path (independent of recipe witnesses)."""
    path = []
    seen = set()
    nodes = plan.get("nodes", {})
    while item in nodes and item not in seen:
        seen.add(item)
        step = nodes[item]
        path.append(dict(item=item, **step))
        item = step.get("via")
    return path[::-1]


def supplement(plan, server, bound):
    """Project only newly discovered items out of the server's same-snapshot indexes.

    The full indexes stay in the original sidecar, not in the graph, reports or HTML.
    Older, truncated or mismatched probes must never supply a negative observation.
    """
    loot, scan = server.get("loot", {}), server.get("structureScan", {})
    tables, templates = loot.pop("index", None), scan.pop("index", None)
    if not bound or not (tables or templates):
        return
    candidates = set(plan["targets"]) - (set(server.get("targets", [])) & set(scan.get("targets", [])))
    if not candidates:
        return
    for index, source in [(tables, loot), (templates, scan)]:
        if (not isinstance(index, dict) or index.get("version") != 1 or not source.get("checked")
                or index.get("checked") != source["checked"] or source.get("error") or source.get("failed")):
            server["indexWarning"] = "同次扫描索引缺失或不完整，未补查"
            return
    names = templates.get("templates")
    if (not all(isinstance(x, list) for x in (server.get("targets"), scan.get("targets"),
                                              scan.get("hits"), loot.get("hits")))
            or not isinstance(names, list) or len(names) != scan["checked"] or not all(isinstance(v, str) for v in names)
            or not all(isinstance(x, dict) for x in (tables.get("items"), templates.get("block"),
                                                     templates.get("inventory")))):
        server["indexWarning"] = "同次扫描索引格式无效，未补查"
        return
    extra, boxes = [], []
    for item in sorted(candidates):
        if item not in server["targets"]:
            ids = tables["items"].get(item, [])
            if not isinstance(ids, list) or not all(isinstance(x, str) for x in ids):
                server["indexWarning"] = "战利品表索引无效，未补查"
                return
            extra.extend(dict(item=item, table=rid) for rid in ids)
        if item not in scan["targets"]:
            for kind in ("block", "inventory"):
                indexes = templates[kind].get(item, [])
                # Array indexes from Rhino can arrive as integral JSON doubles.
                if not isinstance(indexes, list) or not all(
                        type(i) in (int, float) and 0 <= i < len(names) and int(i) == i for i in indexes):
                    server["indexWarning"] = "模板索引无效，未补查"
                    return
                boxes.extend(dict(item=item, kind=kind, template=names[int(i)]) for i in indexes)
    loot["hits"].extend(extra)
    scan["hits"].extend(boxes)
    for owner in (server, scan):
        owner["targets"].extend(sorted(candidates - set(owner["targets"])))
    server["supplemented"] = sorted(candidates)


def overview(plan, server, groups, checks=None):
    """Measure the final graph, including any cycles that only appeared at runtime."""
    items = {x for g in groups if g["kind"] == "dependency" for x in g["inputs"] if is_item(x)}
    loot = server.get("loot", {})
    structures = server.get("structureScan", {})
    direct = set(server.get("targets", [])) if loot.get("checked") else set()
    templates = set(structures.get("targets", [])) if structures.get("checked") else set()
    scanned = direct & templates
    selected = set(plan.get("targets", []))
    preflight = server.get("scanPlan") or {}
    planned = set(preflight.get("targets", []))
    checks = checks or {}
    statuses = {x: row["sourceScan"]["status"] for x, row in checks.items() if row.get("sourceScan")}
    return dict(cycleItems=len(items), targeted=len(items & scanned), missing=sorted(items - scanned),
                hasServer=bool(server),
                statusCounts=dict(Counter(statuses.values())),
                cycleStatusCounts=dict(Counter(statuses.get(x, "UNSCANNED") for x in items)),
                supplemented=server.get("supplemented", []), indexWarning=server.get("indexWarning"),
                lootMissing=sorted(items - direct), structureMissing=sorted(items - templates),
                automatic=len(selected), unscanned=sorted(selected - scanned),
                gaps=len(plan.get("gaps", [])), maxDepth=max((r["depth"] for r in plan.get("nodes", {}).values()), default=0),
                lootErrors=len(loot.get("failed", [])), structureErrors=len(structures.get("failed", [])),
                staticPlan=dict(groups=preflight.get("groups"), members=len(preflight.get("members", [])),
                                targets=len(planned), added=sorted(selected - planned),
                                removed=sorted(planned - selected)) if preflight else None)
