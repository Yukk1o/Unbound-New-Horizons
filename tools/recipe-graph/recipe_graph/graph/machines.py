"""Attach reusable workstations to normalized recipes before indexing."""
from recipe_graph.paths import PROFILE_DIR
from collections import Counter, defaultdict
from fnmatch import fnmatchcase
import json
from pathlib import Path

SHAPED = {"minecraft:crafting_shaped", "immersiveengineering:shaped_fluid",
          "mekanism:mek_data", "hilt:crafting_shaped_retextured", "excessive_utilities:shaped_unstable",
          "excessive_utilities:keep_paintbrush", "modernfoundry:crafting_shaped_materials",
          "immersiveengineering:turn_and_copy", "enderio:shaped_entity_storage"}
SHAPELESS = {"minecraft:crafting_shapeless", "immersiveengineering:shapeless_fluid",
             "modernfoundry:crafting_shapeless_materials"}


def needs_table(record):
    raw = record["json"]
    if record["type"] in SHAPELESS:
        return len(raw.get("ingredients", [])) > 4
    if record["type"] not in SHAPED:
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
        rules = json.loads((PROFILE_DIR / "machines.json").read_text("utf8"))
    raw = {r["id"]: r for r in records if isinstance(r.get("json"), dict)}
    disabled = {rid: r["json"]["recipe_pool"] for rid, r in raw.items()
                if r.get("type") == "mmcr:machine_recipe"
                and r["json"].get("recipe_pool") in rules.get("disabledPools", [])}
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
        required = list(rules.get("machinesByType", {}).get(typ, []))
        if r.get("toolStations") and not required:
            required.append(r["toolStations"])
        if typ == "immersiveengineering:no_container_item" and record:
            base = record["json"].get("baseRecipe", {})
            record = {"json": base, "type": base.get("type")}
        craft = bool(record and record["type"] in SHAPED | SHAPELESS)
        if craft and record and needs_table(record):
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
