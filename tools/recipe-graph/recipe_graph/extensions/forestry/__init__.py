"""Forestry 3.0.0-alpha9. Wild drops, breeding and normal products are distinct paths."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import tomllib
import zipfile

from recipe_graph.graph.balance_shapes import Unsupported, shaped, shapeless
from recipe_graph.paths import DATA_DIR
from recipe_graph.sources.spawns import biome_index

CACHE = DATA_DIR / "forestry.json"


def describe(out):
    out.name("recipe_graph:hive", "采集野生蜂巢", "Harvest a wild hive")
    out.name("recipe_graph:bee_mutation", "蜜蜂杂交", "Bee breeding")
    out.name("recipe_graph:apiary", "蜂箱养殖", "Apiary production")
    for key, species in out.matching("@bee/"):
        out.name(key, ["蜂种 · ", out.ref(species)], ["Bee species · ", out.ref(species)])
    for kind in ("recipe_graph:bee_mutation", "recipe_graph:apiary"):
        out.process(kind, note=(
            "需要合适温湿度、花源与可繁殖蜂种。未模拟基因遗传和生产速度。",
            "Requires a suitable climate, flowers and fertile bees. Genetics and production speed were not simulated."))
    for rid, bee in out.data.get("bees", {}).items():
        chance = f"{bee['chance']:.1%}"
        out.detail(rid, "基础概率 " + chance, "Base chance " + chance,
                   code=bee.get("recipe") or bee.get("species"))
    state = out.mining.get("extensions", {}).get("forestry", {})
    if "stock" in state:
        stock = len(state["stock"])
        breeding = state["counts"].get("recipe_graph:bee_mutation", 0)
        apiary = state["counts"].get("recipe_graph:apiary", 0)
        skipped = state["skipped"].get("conditionalOrUnsupported", 0)
        missing = state["missingParents"]
        out.fact(f"林业 · 蜂种 {stock} · 杂交路线 {breeding} · 养殖路线 {apiary} · 条件未解析 {skipped} · 缺少亲本 {missing}",
                 f"Forestry · Species {stock} · Breeding routes {breeding} · Apiary routes {apiary} · Unresolved conditions {skipped} · Missing parents {missing}")


JAR = "forestry-1.21.1-3.0.0-alpha9.jar"
SHA = "ca8ff93615afc4b2c087c72f07e4996ac7fc59768c6a44f80a366f79dba0d11f"
# ApicultureForestryPlugin.addDrop, HiveDefinition and BlockBeeHive.getDrops.
# One representative habitat for each supported wild type, not a list of all possible biomes.
HIVES = {
    "forest": ("forest", "forest", "honey"),
    "meadows": ("plains", "meadows", "honey"),
    "modest": ("desert", "modest", "parched"),
    "tropical": ("jungle", "tropical", "silky"),
    "wintry": ("snowy_plains", "wintry", "frozen"),
    "marshy": ("swamp", "marshy", "mossy"),
    "aquatic": ("warm_ocean", "aquatic", "spongy"),
    "ender": ("end_highlands", "ended", "mysterious"),
    "nether": ("nether_wastes", "embittered", "simmering"),
}


def snapshot(jar):
    if hashlib.sha256(jar.read_bytes()).hexdigest() != SHA:
        raise ValueError("Forestry 版本变化，请复核蜂巢注册和采集规则")
    with zipfile.ZipFile(jar) as archive:
        data = {key[14:-5]: json.loads(archive.read(key)) for key in archive.namelist()
                if key.startswith(("data/forestry/bee_species/", "data/forestry/taxon/",
                                   "data/forestry/flower_type/")) and key.endswith(".json")}
    # Store only fields used by the scanner.
    fields = {"species", "genus", "temperature", "humidity", "products", "parent", "type", "flowers"}
    for key, obj in data.items():
        row = {k: v for k, v in obj.items() if k in fields}
        for name in ("alleles", "genome"):
            if "forestry:flower_type" in obj.get(name, {}):
                row[name] = {"forestry:flower_type": obj[name]["forestry:flower_type"]}
        data[key] = row
    CACHE.write_text(json.dumps({"sha256": SHA, "data": data}, sort_keys=True, indent=2) + "\n", "utf8")


def world_data(l0, kubejs, config):
    mod = l0["mods"]["forestry"]
    if mod.get("jar") != JAR or mod.get("sha256", SHA) != SHA or not CACHE.is_file():
        return {"skip": "未匹配已验证的 Forestry 快照"}
    path = config / "forestry-server.toml"
    settings = tomllib.loads(path.read_text("utf-8-sig")) if path.exists() else {}
    rate = settings.get("bees", {}).get("wild_hive_spawn_rate", 1.0)
    root = kubejs / "data/forestry"
    overrides = dict(l0.get("worldLoot", {}).get("beeOverrides", {}))
    for folder in ("bee_species", "taxon", "flower_type"):
        for file in sorted((root / folder).rglob("*.json")):
            overrides[file.relative_to(root).as_posix()[:-5]] = json.loads(file.read_text("utf-8-sig"))
    return {"rate": rate, "overrides": overrides, "sha256": SHA}


def flower_tag(definitions, species):
    row = definitions.get("bee_species/" + species, {})
    allele = row.get("genome", {}).get("forestry:flower_type")
    parent = row.get("genus")
    seen = set()
    while parent and not allele:
        if parent in seen or "taxon/" + parent not in definitions:
            return
        seen.add(parent)
        node = definitions["taxon/" + parent]
        if node.get("neoforge:conditions"):
            return
        allele = node.get("alleles", {}).get("forestry:flower_type")
        parent = node.get("parent")
    value = allele.get("value") if allele else "forestry:flower_type_vanilla"
    if isinstance(value, str) and value.startswith("forestry:"):
        rule = definitions.get("flower_type/" + value.split(":")[1], {})
        if rule.get("type") == "forestry:tag_flower_type" and not rule.get("neoforge:conditions"):
            return rule.get("flowers")


def slot(item, **flags):
    values = [item] if isinstance(item, str) else item
    return {"raw": values, "alts": values, **flags}


def world_recipes(data, records, tags, dimensions):
    cfg = data.get("worldLoot", {}).get("forestry", {})
    if cfg.get("sha256") != SHA or not CACHE.is_file():
        return [], {"skip": cfg.get("skip", "缺少蜂巢扫描证据")}
    snap = json.loads(CACHE.read_text("utf8"))
    if snap["sha256"] != SHA:
        return [], {"skip": "蜂种快照版本不同"}
    modifier = data.get("neoforge/biome_modifier", {}).get("forestry:forestry", {})
    placed = data.get("worldgen/placed_feature", {}).get("forestry:hive", {})
    feature = data.get("worldgen/configured_feature", {}).get("forestry:hive", {})
    scoops = tags.get("item", {}).get("forestry:scoops", [])
    if (not scoops or cfg.get("rate", 0) <= 0 or modifier.get("type") != "forestry:forestry"
            or modifier.get("hive") != "forestry:hive" or placed.get("feature") != "forestry:hive"
            or feature.get("type") != "forestry:hive" or placed.get("placement")
            or any(x.get("neoforge:conditions") for x in (modifier, placed, feature))):
        return [], {"skip": "蜂巢生成条件或捕蜂工具未满足"}
    definitions = {**snap["data"], **cfg.get("overrides", {})}
    species = {"forestry:" + k.split("/", 1)[1]: v for k, v in definitions.items()
               if k.startswith("bee_species/") and v.get("genus") and not v.get("neoforge:conditions")}
    dims, _, _ = biome_index(data)
    rows, stock, skipped = [], set(), Counter()
    for hive, (biome, name, comb) in HIVES.items():
        dimension = {"nether": "the_nether", "ender": "the_end"}.get(hive, "overworld")
        dim, habitat = "minecraft:" + dimension, "minecraft:" + biome
        bee = "forestry:" + name
        block = "forestry:" + hive + "_hive"
        if (dim not in dimensions or dim not in dims.get(habitat, ()) or bee not in species
                or habitat not in data.get("worldgen/biome", {})):
            continue
        if any(m.get("type") == "neoforge:remove_features" and "forestry:hive" in (m.get("features") or [])
               for m in data.get("neoforge/biome_modifier", {}).values()):
            continue
        stock.add(bee)
        # Repeat harvesting to obtain both parents. A drop is possible, not guaranteed per hive.
        for output in ("forestry:" + comb + "_comb", "@bee/" + bee):
            rows.append({"id": "@mine/" + dim + "/" + block + "/" + output,
                         "type": "recipe_graph:hive", "ok": True, "machineState": "hand",
                         "inputs": [slot("@dim/" + dim), slot(scoops, tool=True)], "outputs": [output],
                         "mining": {"dimension": dim, "block": block,
                                    "sources": {habitat: "Forestry · ApicultureForestryPlugin.addDrop"},
                                    "conditions": ["寻找符合温湿度的野生蜂巢，使用捕蜂网采集，可能需要多次"]}})
    # Limit breeding to normal-climate apiaries and verified flower items. Never infer mutations
    # with additional biome, time, block, resource or addon conditions.
    flowers = {}
    for key, row in species.items():
        if row.get("temperature", "normal") != "normal" or row.get("humidity", "normal") != "normal":
            continue
        tag = flower_tag(definitions, key.split(":")[1])
        if tag == "forestry:flowers/vanilla":
            choices = sorted(set(tags.get("block", {}).get(tag, [])) &
                             set(tags.get("item", {}).get("minecraft:flowers", [])))
            if choices:
                flowers[key] = choices
    apiary = slot("forestry:apiary", machine=True)
    pending = {}
    for rec in records:
        if rec.get("type") != "forestry:bee_mutation":
            continue
        raw = rec["json"]
        parents = (raw.get("first"), raw.get("second"))
        child = raw.get("result")
        if (set(raw) - {"type", "id", "first", "second", "result", "chance", "conditions"}
                or raw.get("conditions") or not 0 < raw.get("chance", 0) <= 1
                or any(not isinstance(b, str) or b not in flowers for b in (*parents, child))):
            skipped["conditionalOrUnsupported"] += 1
            continue
        pending[rec["id"]] = (*parents, child, raw["chance"])
    while pending:
        ready = [k for k, (a, b, _, _) in pending.items() if a in stock and b in stock]
        if not ready:
            break
        for key in ready:
            a, b, child, chance = pending.pop(key)
            stock.add(child)
            rows.append({"id": "@breed/" + key, "type": "recipe_graph:bee_mutation", "ok": True,
                         "inputs": [slot("@bee/" + a), slot("@bee/" + b), apiary, slot(flowers[a], tool=True)],
                         "outputs": ["@bee/" + child], "bee": {"recipe": key, "chance": chance}})
    for key in sorted(stock & flowers.keys()):
        for i, product in enumerate(species[key].get("products", [])):
            item, chance = product.get("item"), product.get("chance", 0)
            if not isinstance(item, str) or not item.startswith("forestry:") or not 0 < chance <= 1:
                continue
            rows.append({"id": f"@apiary/{key}/{i}", "type": "recipe_graph:apiary", "ok": True,
                         "inputs": [slot("@bee/" + key), apiary, slot(flowers[key], tool=True)],
                         "outputs": [item], "bee": {"species": key, "chance": chance}})
    return rows, {"stock": sorted(stock), "skipped": dict(skipped), "missingParents": len(pending),
                  "counts": dict(Counter(r["type"] for r in rows))}


def reshape(type_, raw):
    if type_ == "forestry:centrifuge" and raw.get("products"):
        raw = {**raw, "outputs": raw["products"]}
        del raw["products"]
    return raw


def inspect_jar(archive, mod):
    position = archive.fp.tell()
    try:
        archive.fp.seek(0)
        mod["sha256"] = hashlib.file_digest(archive.fp, "sha256").hexdigest()
    finally:
        archive.fp.seek(position)


def ingest(l0, stats, jar, name, raw, parse):
    if jar != JAR:
        values = l0.setdefault("worldLoot", {}).setdefault("beeOverrides", {})
        values[name[14:-5]] = parse(raw.decode("utf-8-sig"))


BLOCKED = {
    "forestry:bee_mutation": "蜜蜂杂交需要亲本和环境条件",
    "forestry:tree_mutation": "树木杂交需要亲本和环境条件",
}


def balance(typ, raw, add):
    if typ not in ("forestry:carpenter", "forestry:fabricator"):
        return False
    recipe = raw.get("recipe")
    if "result" in raw or not isinstance(recipe, dict) or "result" not in recipe:
        raise Unsupported
    if "ingredients" in recipe:
        ingredients = recipe["ingredients"]
        if (not isinstance(ingredients, list) or not ingredients
                or any(key in recipe for key in ("pattern", "key", "item_results"))):
            raise Unsupported
        layout = shapeless
    elif "pattern" in recipe and "key" in recipe:
        layout = shaped
    else:
        raise Unsupported
    if raw.get("box"):
        add(raw["box"])
    for fluid in ("liquid", "molten"):
        if raw.get(fluid):
            add(raw[fluid], kind="fluid")
    layout(recipe, add)
    return True


FIELD_TYPES = {kind: {"box": ("in", "item"), "molten": ("in", "fluid"), "liquid": ("in", "fluid")}
               for kind in ("forestry:carpenter", "forestry:fabricator")}


def block_state(block):
    if not isinstance(block, dict) or set(block) != {'Name'}:
        return block
    name = block['Name']
    if name in ('minecraft:lava', 'minecraft:water'):
        return dict(block, Properties={'level': '0'})
    if name in {f'minecraft:{tree}_leaves' for tree in
                ('oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry')}:
        return dict(block, Properties={'waterlogged': 'false', 'persistent': 'false', 'distance': '7'})
    return block


def codec(kind, body):
    if kind == 'forestry:bee_mutation' and isinstance(body.get('conditions'), list):
        body['conditions'] = [
            dict(c, blocks=[block_state(b) for b in c['blocks']])
            if isinstance(c, dict) and c.get('type') == 'forestry:requires_resource'
            and isinstance(c.get('blocks'), list) else c for c in body['conditions']]
