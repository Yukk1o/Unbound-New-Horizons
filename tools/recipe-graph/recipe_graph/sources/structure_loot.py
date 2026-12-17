"""Dimension-gated exploration rewards from active structures and positive loot rolls."""
import argparse
from fnmatch import fnmatchcase
import gzip
import json
import zipfile

from recipe_graph.paths import DATA_DIR
from recipe_graph.graph.structures import read_nbt

CACHE = DATA_DIR / "structure_loot.json.gz"

# These vanilla pieces assign their chest tables in code, outside structure NBT.
PIECES = {
    "minecraft:shipwreck": ("shipwreck_supply", "shipwreck_treasure", "shipwreck_map"),
    "minecraft:desert_pyramid": ("desert_pyramid",),
    "minecraft:jungle_temple": ("jungle_temple",),
    "minecraft:stronghold": ("stronghold_corridor", "stronghold_library"),
    "minecraft:nether_fortress": ("nether_bridge",),
    "minecraft:fortress": ("nether_bridge",),
    "minecraft:end_city": ("end_city_treasure",),
    "minecraft:woodland_mansion": ("woodland_mansion",),
}


def containers(root):
    return sorted({b["nbt"]["LootTable"] for b in root.get("blocks", [])
                   if b.get("nbt", {}).get("LootTable")})


def snapshot(client):
    from recipe_graph.sources.containers import template_boxes
    tables, templates, processors, boxes = {}, {}, {}, {}
    with zipfile.ZipFile(client) as jar:
        if json.loads(jar.read("version.json"))["id"] != "1.21.1":
            raise ValueError("需要 Minecraft 1.21.1")
        for name in sorted(jar.namelist()):
            path = name.removeprefix("data/minecraft/")
            if path.startswith(("loot_table/chests/", "loot_table/archaeology/")) and path.endswith(".json"):
                tables["minecraft:" + path[11:-5]] = json.loads(jar.read(name))
            elif path.startswith("structure/") and path.endswith(".nbt"):
                root = read_nbt(jar.read(name))
                key = "minecraft:" + path[10:-4]
                values = containers(root)
                if values:
                    templates[key] = values
                if rows := template_boxes(root, key):
                    boxes[key] = rows
            elif path.startswith("worldgen/processor_list/trail_ruins_") and path.endswith(".json"):
                processors["minecraft:" + path.split("/")[-1][:-5]] = json.loads(jar.read(name))
    doc = dict(tables=tables, templates=templates, processors=processors, chestTemplates=boxes)
    CACHE.write_bytes(gzip.compress(json.dumps(doc, sort_keys=True, separators=(",", ":")).encode(), mtime=0))


def positive(value):
    if isinstance(value, dict) and value.get("type") == "minecraft:uniform":
        if type(value.get("min", 0)) not in (int, float) or type(value.get("max")) not in (int, float):
            return False
        if value.get("min", 0) > value["max"]:
            return False
        value = value.get("max")
    return type(value) in (int, float) and value >= 1


def allowed(obj):
    return (isinstance(obj, dict) and not obj.get("neoforge:conditions")
            and isinstance(obj.get("conditions", []), list) and isinstance(obj.get("functions", []), list)
            and all(isinstance(c, dict) and c.get("condition") == "minecraft:random_chance"
                    and type(c.get("chance")) in (int, float) and 0 < c["chance"] <= 1
                    for c in obj.get("conditions", []))
            and all(isinstance(f, dict) and f.get("function") == "minecraft:set_count" and positive(f.get("count"))
                    for f in obj.get("functions", [])))


def drops(tables, key, seen=(), *, tags=None):
    if key in seen or len(seen) >= 16:
        return
    table = tables.get(key, {})
    if not allowed(table) or not isinstance(table.get("pools"), list):
        return
    for pool in table.get("pools", []):
        if (not allowed(pool) or not positive(pool.get("rolls")) or pool.get("bonus_rolls", 0) != 0
                or not isinstance(pool.get("entries"), list)):
            continue
        for entry in pool.get("entries", []):
            if not allowed(entry) or type(entry.get("weight", 1)) is not int or entry.get("weight", 1) <= 0:
                continue
            if entry.get("type") == "minecraft:item" and isinstance(entry.get("name"), str) and entry["name"]:
                yield entry["name"], seen + (key,)
            if entry.get("type") == "minecraft:tag" and tags and isinstance(entry.get("name"), str):
                for item in tags.get(entry.get("name"), ()):
                    yield item, seen + (key,)
            if entry.get("type") == "minecraft:loot_table" and isinstance(entry.get("value"), str):
                yield from drops(tables, entry["value"], seen + (key,), tags=tags)


def rewards(data, structures, patterns):
    if not patterns:
        return
    doc = json.loads(gzip.decompress(CACHE.read_bytes()))
    tables = doc["tables"]
    tables.update(data.get("worldLoot", {}).get("chestTables", {}))
    for (dim, key), (used, processors) in sorted(structures.items()):
        obj = data["worldgen/structure"][key]
        if obj.get("neoforge:conditions"):
            continue
        roots = {"minecraft:chests/" + name: obj["type"] for name in PIECES.get(obj.get("type"), ())}
        for template in sorted(used):
            info = data["structure"][template]
            for table in info.get("loot", doc["templates"].get(template, [])):
                roots.setdefault(table, template)
        if key == "minecraft:trail_ruins" and used:
            processor = "minecraft:trail_ruins_houses_archaeology"
            rule = data.get("worldgen/processor_list", {}).get(processor, doc["processors"].get(processor))
            if processor in processors and any(
                    p.get("limit", 0) and positive(p["limit"])
                    and r.get("block_entity_modifier") == {"type": "minecraft:append_loot",
                                                          "loot_table": "minecraft:archaeology/trail_ruins_rare"}
                    and r.get("output_state", {}).get("Name") == "minecraft:suspicious_gravel"
                    for p in rule.get("processors", []) for r in p.get("delegate", {}).get("rules", [])):
                roots["minecraft:archaeology/trail_ruins_rare"] = processor
        for root, evidence in sorted(roots.items()):
            # Trial vaults are not ordinary chests. Leave them unresolved until key acquisition is proven.
            if root.startswith("minecraft:chests/trial_chambers/reward"):
                continue
            brush = root == "minecraft:archaeology/trail_ruins_rare"
            if not brush and not root.startswith("minecraft:chests/"):
                continue
            for item, chain in sorted(set(drops(tables, root))):
                if not any(fnmatchcase(item, pattern) for pattern in patterns):
                    continue
                inputs = [{"raw": ["@dim/" + dim], "alts": ["@dim/" + dim]}]
                if brush:
                    inputs.append({"raw": ["minecraft:brush"], "alts": ["minecraft:brush"], "tool": True})
                yield {"id": f"@salvage/{dim}/loot/{key}/{'/'.join(chain)}/{item}",
                       "type": "recipe_graph:salvage", "machineState": "hand", "ok": True,
                       "inputs": inputs, "outputs": [item],
                       "mining": {"dimension": dim, "block": "minecraft:suspicious_gravel" if brush else "minecraft:chest",
                                  "sources": {key: evidence, "战利品表": " → ".join(chain)},
                                  "conditions": ["刷取可疑沙砾 · 概率产出" if brush else "探索遗迹宝箱 · 概率产出"]}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--client", required=True)
    snapshot(parser.parse_args().client)
