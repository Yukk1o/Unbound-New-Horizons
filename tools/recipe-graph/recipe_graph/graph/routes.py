"""Recipe hypergraph indexes and four-phase forward reachability."""
from collections import defaultdict, deque


def index_graph(recipes, *, aliases=None):
    producers, consumers = defaultdict(list), defaultdict(list)
    aliases = aliases or {}
    for r in sorted(recipes, key=lambda r: (aliases.get(r["id"], r["id"]), r["id"])):
        for o in r["outputs"]:
            producers[o].append(r)
        if r.get("blockedReason"):
            continue
        for i, slot in enumerate(r["inputs"]):
            for alt in slot["alts"]:
                consumers[alt].append((r, i))
    return producers, consumers


def drop_gates(sources, dimensions):
    # 任一来源可满足。没有生成证据的生物保留宽松模式的未知来源语义。
    return {item: sorted({"@dim/" + dim for mob in mobs for dim in dimensions[mob]})
            for item, mobs in sources.items() if mobs and all(dimensions.get(m) for m in mobs)}


def build_routes(recipes, consumers, explicit, ordinary, accepted, pending, gates=None):
    """每阶段传播到不动点。只记录首次可达的来源，前驱必定先于产物入图。"""
    routes = {}
    queue = deque()
    choices = {r["id"]: [None] * len(r["inputs"]) for r in recipes}
    remaining = {rid: len(slots) for rid, slots in choices.items()}

    def discover(res, recipe=None, inputs=()):
        if res not in routes:
            routes[res] = (phase, recipe, inputs)
            queue.append(res)

    # Exploration is a fallback. Never let a template replace a proven crafting chain.
    salvage = []
    waiting = defaultdict(list)
    for phase, seeds in enumerate((explicit, ordinary, accepted, pending)):
        if phase == 1:
            for item, rid, inputs in salvage:
                discover(item, rid, inputs)
        for res in sorted(seeds):
            required = gates.get(res) if gates and phase >= 2 else None
            if not required:
                discover(res)
            else:
                for dim in required:
                    if dim in routes:
                        discover(res, inputs=[dim])
                        break
                    waiting[dim].append(res)
        if phase == 0:
            for r in sorted(recipes, key=lambda r: r["id"]):
                if not r["inputs"] and not r.get("blockedReason"):
                    for o in r["outputs"]:
                        discover(o, r["id"])
        while queue:
            res = queue.popleft()
            for drop in waiting.pop(res, ()):
                discover(drop, inputs=[res])
            for r, i in consumers.get(res, ()):
                rid = r["id"]
                if choices[rid][i] is not None:
                    continue
                choices[rid][i] = res
                remaining[rid] -= 1
                if not remaining[rid]:
                    for o in r["outputs"]:
                        if phase == 0 and rid.startswith("@salvage/"):
                            salvage.append((o, rid, choices[rid]))
                        else:
                            discover(o, rid, choices[rid])
    return routes
