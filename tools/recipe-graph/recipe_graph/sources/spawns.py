"""Extract static biome spawn evidence, keeping unresolved rules out of reachability."""
from recipe_graph.adapters import ACTIVE
from recipe_graph.paths import DATA_DIR, REPO_ROOT
import argparse
import gzip
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path

CACHE = DATA_DIR / "spawns.json.gz"
PATH = re.compile(r"data/([^/]+)/(worldgen/biome|tags/worldgen/biome|neoforge/biome_modifier|loot_table/entities|dimension)/(.+)\.json$")
BASE = {"minecraft:overworld": "#minecraft:is_overworld", "minecraft:the_nether": "#minecraft:is_nether",
        "minecraft:the_end": "#minecraft:is_end"}


def loot_hints(table):
    """Show only restrictions shared by every direct pool yielding this item."""
    hints = {}
    for pool in table.get("pools", []):
        todo = [(e, pool.get("conditions", [])) for e in pool.get("entries", [])]
        while todo:
            entry, inherited = todo.pop()
            conditions = inherited + entry.get("conditions", [])
            todo.extend((child, conditions) for child in entry.get("children", []))
            if entry.get("type") != "minecraft:item" or not entry.get("name"):
                continue
            current = set()
            for condition in conditions:
                if condition.get("condition") == "minecraft:killed_by_player":
                    current.add("需玩家击杀")
                if condition.get("condition") == "minecraft:entity_properties" and condition.get("entity") == "this":
                    specific = condition.get("predicate", {}).get("type_specific", {})
                    if specific.get("type") in ("slime", "minecraft:slime") and isinstance(specific.get("size"), int):
                        current.add("史莱姆尺寸 " + str(specific["size"]))
            hints.setdefault(entry["name"], current.copy()).intersection_update(current)
    return {item: sorted(notes) for item, notes in hints.items() if notes}


def merge_world_tag(group, key, raw):
    """Keep removals ordered until referenced tags from all packs are available."""
    if raw.get("replace"):
        group[key] = []
    entries = group.setdefault(key, [])
    for field in ("values", "remove"):
        for value in raw.get(field, []):
            optional = isinstance(value, dict) and value.get("required") is False
            ref = value.get("id") if isinstance(value, dict) else value
            if not isinstance(ref, str):
                raise ValueError(f"无效的世界生成标签成员 {key} {value}")
            if field == "values" and not (optional and ref.startswith("#")):
                entries.append(ref)
            else:
                entries.append({"remove" if field == "remove" else "id": ref, "required": not optional})


def world_members(entries, resolve, *, partial=False):
    result = set()
    for entry in entries:
        op = entry if isinstance(entry, dict) else {}
        try:
            values = resolve(op.get("remove", op.get("id", entry)))
        except ValueError:
            # Never keep a broad source on the strength of an unresolved exclusion.
            if op.get("required") is not False and (not partial or "remove" in op):
                raise
            continue
        if "remove" in op:
            result.difference_update(values)
        else:
            result.update(values)
    return result


def ingest(data, name, raw):
    m = PATH.fullmatch(name)
    if not m:
        return
    ns, kind, key = m.groups()
    rid = ns + ":" + key
    group = data.setdefault(kind, {})
    if kind == "loot_table/entities":
        group[rid] = loot_hints(raw)
    elif kind == "tags/worldgen/biome":
        merge_world_tag(group, rid, raw)
    elif kind == "worldgen/biome":
        group[rid] = sorted({s["type"] for entries in raw.get("spawners", {}).values()
                             for s in entries if s.get("weight", 1) > 0})
    elif kind == "dimension":
        group[rid] = raw.get("generator", {}).get("biome_source", {})
    else:
        group[rid] = raw


def biome_index(data):
    tags = data.get("tags/worldgen/biome", {})
    biomes = data.get("worldgen/biome", {})
    unknown = {}
    def expand(value, seen=frozenset()):
        if isinstance(value, list):
            return set().union(*(expand(v, seen) for v in value))
        if isinstance(value, str):
            if not value.startswith("#"):
                return {value}
            if value in seen or value[1:] not in tags:
                raise ValueError(value)
            return world_members(tags[value[1:]], lambda member: expand(member, seen | {value}))
        if isinstance(value, dict):
            typ = value.get("type")
            parts = value.get("values", [])
            if typ == "neoforge:or":
                return expand(parts, seen)
            if typ == "neoforge:and" and parts:
                return set.intersection(*(expand(v, seen) for v in parts))
            if typ == "neoforge:not":
                return set(biomes) - expand(value["value"], seen)
        raise ValueError(str(value))

    dims = defaultdict(set)
    for dim, src in data.get("dimension", {}).items():
        if src.get("type") in ACTIVE.rings:
            for key in ("ice_biome", "ring_biome"):
                dims[src[key]].add(dim)
            src = src["base"]
        if src.get("type") == "minecraft:fixed":
            dims[src["biome"]].add(dim)
        elif isinstance(src.get("biomes"), list):
            for entry in src["biomes"]:
                dims[entry["biome"]].add(dim)
        else:
            unknown["dimension/" + dim] = "未识别群系来源"
    # is_overworld and similar tags also classify modded climates. They are
    # not proof that a biome assigned to a custom generator spawns in vanilla.
    # Preserve explicit shared generators, and use live memberships where present.
    generated = data.get("baseBiomes", {})
    for dim, tag in BASE.items():
        if dim in data.get("dimension", {}):
            continue
        if dim in generated:
            for biome in generated[dim]:
                dims[biome].add(dim)
        elif tag[1:] in tags:
            for biome in expand(tag):
                if biome.startswith("minecraft:") or not (dims.get(biome, set()) - BASE.keys()):
                    dims[biome].add(dim)
    return dims, expand, unknown


def resolve(data):
    dims, expand, unknown = biome_index(data)
    biomes = data.get("worldgen/biome", {})
    spawns = defaultdict(dict)
    for biome, mobs in biomes.items():
        spawns[biome].update(dict.fromkeys(mobs, "biome/" + biome))
    mods = data.get("neoforge/biome_modifier", {})
    for action in ("add_spawns", "remove_spawns"):
        for key, rule in mods.items():
            typ = rule.get("type", "")
            if not typ.endswith(":" + action):
                continue
            if typ != "neoforge:" + action or rule.get("neoforge:conditions"):
                unknown[key] = "未验证加载条件或加载器"
                continue
            try:
                where = expand(rule["biomes"])
                entries = rule["spawners" if action == "add_spawns" else "entity_types"]
                entries = entries if isinstance(entries, list) else [entries]
                for entry in entries:
                    if action == "add_spawns":
                        if entry.get("weight", 1) > 0:
                            for biome in where:
                                spawns[biome][entry["type"]] = key
                    elif isinstance(entry, str) and not entry.startswith("#"):
                        for biome in where:
                            spawns[biome].pop(entry, None)
                    else:
                        raise ValueError(str(entry))
            except (ValueError, KeyError, TypeError, AttributeError) as exc:
                unknown[key] = str(exc)
    evidence = defaultdict(lambda: defaultdict(list))
    for biome, mobs in spawns.items():
        if mobs and not dims[biome]:
            unknown["biome/" + biome] = "未知维度"
        for mob, source in mobs.items():
            for dim in sorted(dims[biome]):
                evidence[mob][dim].append({"biome": biome, "source": source})
    for mob, world in data.get("creatureWorlds", {}).items():
        if not ACTIVE.creatures:
            continue
        dim = {"nether": "minecraft:the_nether", "end": "minecraft:the_end"}.get(world, ACTIVE.creatures + ":" + world)
        if dim in data.get("dimension", {}) or dim in BASE:
            evidence[mob][dim].append({"source": f"assets/{ACTIVE.creatures}/creatures.json", "biome": None})
    return {"lootHints": {m: h for m, h in data.get("loot_table/entities", {}).items() if h},
            "dimensionBiomes": {d: sorted(b for b in dims if d in dims[b]) for d in set().union(*dims.values())},
            "evidence": dict(evidence), "unresolved": unknown, "biomes": len(biomes)}


def load_spawns(cache=CACHE, overrides=REPO_ROOT / "kubejs/data", *, base_biomes=None):
    with gzip.open(cache, "rt", encoding="utf8") as f:
        data = json.load(f)
    for path in sorted(overrides.rglob("*.json")):
        name = "data/" + path.relative_to(overrides).as_posix()
        if PATH.fullmatch(name):
            ingest(data, name, json.loads(path.read_text("utf-8-sig")))
    if base_biomes:
        data["baseBiomes"] = base_biomes
    return resolve(data)


def scan_jar(data, jar):
    from recipe_graph.artifacts.archives import load_json_text
    for name in sorted(jar.namelist()):
        if ACTIVE.creatures and name == f"assets/{ACTIVE.creatures}/creatures.json":
            for row in json.loads(jar.read(name))["creatures"]:
                world = row.get("world")
                if world and row.get("id"):
                    data.setdefault("creatureWorlds", {})[ACTIVE.creatures + ":" + row["id"]] = world
        elif PATH.fullmatch(name):
            ingest(data, name, load_json_text(jar.read(name).decode("utf-8-sig")))


def main():
    from recipe_graph.artifacts.archives import mod_archives
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--client", required=True)
    parser.add_argument("--mods", required=True)
    parser.add_argument("--out", type=Path, default=CACHE)
    args = parser.parse_args()
    data = {}
    with zipfile.ZipFile(args.client) as jar:
        if json.loads(jar.read("version.json"))["id"] != "1.21.1":
            raise ValueError("需要 Minecraft 1.21.1")
        scan_jar(data, jar)
    for jar in mod_archives(args.mods):
        scan_jar(data, jar)
    args.out.write_bytes(gzip.compress(json.dumps(data, sort_keys=True).encode(), mtime=0))
    print(args.out, len(resolve(data)["evidence"]), "mobs")


if __name__ == "__main__":
    main()
