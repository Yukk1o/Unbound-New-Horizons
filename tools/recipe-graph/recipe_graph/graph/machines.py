"""Attach reusable workstations to normalized recipes before indexing."""
from recipe_graph.paths import MACHINES
from recipe_graph.packages.active import active as packages
from recipe_graph.extensions import for_type
from recipe_graph.extensions.kubejs import crafting_type
from collections import Counter, defaultdict
from fnmatch import fnmatchcase
import json
from functools import lru_cache


@lru_cache(maxsize=1)
def default_types():
    return crafting_types(json.loads(MACHINES.read_text("utf8")) if MACHINES.is_file() else {})


def crafting_types(rules):
    types = rules.get("craftingTypes", {})
    return (set(types.get("shaped", ["minecraft:crafting_shaped"])),
            set(types.get("shapeless", ["minecraft:crafting_shapeless"])))


def needs_table(record, types=None):
    shaped, shapeless = types or default_types()
    raw = record["json"]
    kind = crafting_type(record["type"])
    if kind in shapeless:
        return len(raw.get("ingredients", [])) > 4
    if kind not in shaped:
        return False
    pattern = raw.get("pattern", [])
    if isinstance(pattern, dict):
        pattern = pattern.get("pattern", [])
    if not isinstance(pattern, list) or not pattern:
        return True
    occupied = [(x, y) for y, row in enumerate(pattern) for x, char in enumerate(row) if char != " "]
    return any(max(axis) - min(axis) >= 2 for axis in zip(*occupied))


def attach_machines(recipes, records, rules=None):
    if rules is None:
        rules = json.loads(MACHINES.read_text("utf8"))
    requirements = packages().bind(rules.get("machinesByType", {}))
    types = crafting_types(rules)
    crafting = types[0] | types[1]
    raw = {r["id"]: r for r in records if isinstance(r.get("json"), dict)}
    disabled = {}
    for rid, record in raw.items():
        check = getattr(for_type(record.get("type")), "disabled_pool", None)
        if check and (pool := check(record, rules)):
            disabled[rid] = pool
    recipes[:] = [r for r in recipes if r.get("source", r["id"]) not in disabled]
    products = {x for r in recipes for x in r["outputs"]}
    equipment = set()
    missing = defaultdict(list)
    counts, unknown = Counter(), Counter()
    for r in recipes:
        rid, typ = r["id"], r["type"]
        record = raw.get(r.get("source", rid))
        if typ == "recipe_graph:build" or r.get("machineState") == "hand":
            continue
        required = list(requirements.get(typ, []))
        if r.get("toolStations") and not required:
            required.append(r["toolStations"])
        unwrap = getattr(for_type(typ), "crafting_record", None)
        if record and unwrap:
            record = unwrap(record)
        craft = bool(record and crafting_type(record["type"]) in crafting)
        if craft and record and needs_table(record, types):
            required.append("minecraft:crafting_table")
        for pattern, parts in rules.get("machinesByRecipe", {}).items():
            if fnmatchcase(rid, pattern):
                required.extend(parts)
        for part in required:
            choices = part if isinstance(part, list) else [part]
            if not choices or not all(isinstance(x, str) and x for x in choices):
                raise ValueError(f"无效设备条件 {rid} {part}")
            r["inputs"].append({"alts": choices, "raw": choices, "machine": True})
        slots = [s for s in r["inputs"] if s.get("machine")]
        if slots:
            state = "structure" if r.get("structure") else "machine"
            for slot in slots:
                equipment.update(slot["alts"])
                if not products.intersection(slot["alts"]):
                    missing[" | ".join(slot["alts"])].append(rid)
        elif craft:
            state = "hand"
        else:
            state = "unknown"
            unknown[typ] += 1
        r["machineState"] = state
        counts[state] += 1
    return {"counts": dict(counts), "unknownTypes": dict(unknown.most_common()),
            "withoutRecipe": sorted(equipment - products), "missingMachines": dict(missing),
            "disabledRecipes": disabled}

def check_access(recipes, producers, routes):
    """Find a short blocked path back to a machine, first following its uses."""
    from collections import deque
    dependents = defaultdict(list)
    users = defaultdict(list)
    blocked = {}
    for r in recipes:
        if r.get("blockedReason"):
            continue
        for slot in r["inputs"]:
            choices = slot["alts"]
            if not choices or any(x in routes for x in choices):
                continue
            if slot.get("machine"):
                blocked.setdefault(r["id"], []).append(choices)
            for x in choices:
                for out in r["outputs"]:
                    if out not in routes:
                        edge = (out, r["id"])
                        dependents[x].append(edge)
                        if slot.get("machine"):
                            users[x].append(edge)
    cycles = {}
    for machine, starts in users.items():
        if machine not in producers:
            continue
        queue = deque((out, [(machine, rid, out)]) for out, rid in starts)
        seen = set()
        while queue:
            current, path = queue.popleft()
            if current == machine:
                cycles[machine] = [{"input": x, "recipe": r, "output": y} for x, r, y in path]
                break
            if current in seen:
                continue
            seen.add(current)
            for out, rid in dependents[current]:
                if out not in seen:
                    queue.append((out, path + [(current, rid, out)]))
    return {"blockedRecipes": blocked, "possibleCycles": cycles}
