"""ModernFoundry tool definitions, material predicates and live crafting evidence."""
from collections import Counter, defaultdict
import hashlib
import json
from recipe_graph.graph.ingredients import item_choices
from recipe_graph.paths import DATA_DIR
from recipe_graph.graph.quantities import positive

MATERIAL_CRAFT = {"modernfoundry:crafting_shaped_materials", "modernfoundry:crafting_shapeless_materials"}


def describe(out):
    out.name("recipe_graph:material_cast", "材料浇铸 · 实测", "Material casting · Tested")
    for key, body in out.matching("@material/"):
        part, sep, material = body.partition("/")
        if part and sep and material:
            label = [out.ref(material), " · ", out.ref(part)]
            out.name(key, label, label)
    for rid, source in out.data.get("diagnostics", {}).get("sources", {}).items():
        if rid.startswith("@material/"):
            out.detail(rid, "实测材料分支 · " + source, "Tested material variant · " + source)
    if out.special.get("origin"):
        crafts = out.special.get("crafts", [])
        unmatched = len(out.special.get("unmatched", []))
        out.fact(f"匠魂试配成功 {len(crafts)} 组，未匹配 {unmatched} 组",
                 f"ModernFoundry crafting trials · {len(crafts)} matched · {unmatched} unmatched", section="special")
        for rid in crafts:
            out.detail(rid, "仅展示服务端试配通过的材料组合。", "Only material combinations verified on the server are shown.")
            if rid in out.rows and out.rows[rid][2]:
                item = out.rows[rid][2][0]
                out.fact([out.ref(item)], [out.ref(item)], item=item, section="special")


def input_item_names(kind, tag):
    # Conventional registry paths are search hints only, never tag members.
    if kind != "modernfoundry:ore_melting":
        return ()
    family, _, metal = tag.partition("/")
    if not metal:
        return ()
    return {"c:raw_materials": ("raw_" + metal, metal + "_raw"),
            "c:storage_blocks": (metal + "_block", "block_" + metal, "raw_block_" + metal.removeprefix("raw_")),
            "c:ores": (metal + "_ore", "deepslate_" + metal + "_ore", "ore_" + metal, "deepslate_ore_" + metal)}.get(family, ())


def input_compatibility(row, record, recipes, tags, registered, mods):
    """Classify only the standard metal melting family, never a custom recipe sharing its type."""
    prefix = "modernfoundry:smeltery/melting/metal/"
    rid = row["id"]
    if not rid.startswith(prefix) or record.get("type") != "modernfoundry:ore_melting" or row["slot"] != 1:
        return
    metal, _, variant = rid[len(prefix):].partition("/")
    raw = record["json"]
    result = raw.get("result")
    if not metal or not isinstance(result, dict) or result.get("tag") != "c:molten_" + metal:
        return
    if not tags.get("fluid", {}).get(result["tag"]):
        return
    ingredient = raw.get("ingredient")
    ore = "c:ores/" + metal
    ordinary = {"type": "neoforge:difference", "base": {"tag": ore},
                "subtracted": {"tag": "modernfoundry:non_singular_ore_rates"}}
    if variant in ("ore_sparse", "ore_dense"):
        rate = "c:ore_rates/" + variant[4:]
        if ingredient != {"type": "neoforge:intersection", "children": [{"tag": ore}, {"tag": rate}]}:
            return
        if row["reason"] == "empty_predicate":
            sibling = prefix + metal + "/ore_singular"
            other = recipes.get(sibling, {})
            body = other.get("json") or {}
            ores = set(tags["item"].get(ore, []))
            if (other.get("type") != record["type"] or other.get("layer") != "runtime"
                    or other.get("craftActions") or other.get("missingOutput") or not isinstance(body, dict)
                    or body.get("ingredient") != ordinary
                    or not isinstance(body.get("result"), dict) or body["result"].get("tag") != result["tag"]
                    or not ores or not tags["item"].get(rate) or ores.intersection(tags["item"][rate])):
                return
            try:
                if set(item_choices(ordinary, tags)) == ores:
                    return "dormant", f"该品位没有匹配矿石，普通熔炼原料覆盖全部 {len(ores)} 种矿石", sibling
            except (KeyError, TypeError, ValueError):
                pass
            return
        if not tags["item"].get(rate):
            return
        required = ore
    elif variant == "ore_singular" and ingredient == ordinary:
        if not tags["item"].get("modernfoundry:non_singular_ore_rates"):
            return
        required = ore
    else:
        families = {"raw": "c:raw_materials/", "raw_block": "c:storage_blocks/raw_",
                    "geore/cluster": "c:geore_clusters/", "geore/bud_small": "c:geore_small_buds/",
                    "geore/bud_medium": "c:geore_medium_buds/", "geore/bud_large": "c:geore_large_buds/"}
        if variant not in families:
            return
        required = families[variant] + metal
        if ingredient != {"tag": required}:
            return
    if registered and required not in tags["item"] and row["category"] == "missing_tag":
        if variant.startswith("geore/"):
            if any("geore" in x for x in registered) or any(k.startswith("c:geore_") for k in tags["item"]):
                return
            return "possible", "晶簇兼容模板，未发现 GeOre 物品或同类标签", None
        return "possible", "金属熔炼模板，未找到对应标签或常见命名的注册物品", None


def slot_tags(record):
    """Only a plain, single required tag can establish an empty material slot."""
    raw = record.get("json") or {}
    if record.get("type") not in MATERIAL_CRAFT or not isinstance(raw, dict):
        return {}
    pattern = raw.get("pattern")
    if (not isinstance(pattern, list) or not pattern or not all(isinstance(s, str) and s for s in pattern)
            or len(set(map(len, pattern))) != 1 or not isinstance(raw.get("key"), dict)):
        return {}
    tags = {}
    for index, key in enumerate("".join(pattern)):
        ingredient = raw.get("key", {}).get(key)
        if isinstance(ingredient, dict) and set(ingredient) == {"tag"} and isinstance(ingredient["tag"], str):
            tags[str(index)] = ingredient["tag"]
    return tags


def empty_slots(record, grid, trial, tags):
    """Require a server registry observation for every rejected slot and a positive control."""
    expected = slot_tags(record)
    slots = trial.get("rejectedSlots")
    checks = trial.get("tagChecks")
    items = [v for line in grid for v in line]
    if (not expected or not slots or not isinstance(slots, list) or not isinstance(checks, list)
            or len(checks) != len(slots) or not isinstance(tags, dict)
            or not all(type(i) in (float, int) and 0 <= i < len(items) and int(i) == i for i in slots)
            or len(set(slots)) != len(slots)):
        return
    result = {}
    for row in checks:
        if not isinstance(row, dict):
            return
        i = row.get("slot")
        if type(i) not in (int, float) or i not in slots or i in result:
            return
        i = int(i)
        tag = expected.get(str(i))
        if (not tag or row.get("tag") != tag or type(row.get("present")) is not bool
                or type(row.get("members")) is not int or row["members"] != 0 or tags.get(tag, []) != []):
            return
        other = tag[:-1] if tag.endswith("s") else tag + "s"
        if (row.get("control") != other or row.get("controlMatches") is not True
                or not isinstance(tags.get(other), list) or items[i] not in tags[other]):
            return
        reason = "已注册但无成员" if row["present"] else "未注册"
        result[i] = f"第 {i + 1} 槽要求 #{tag}（{reason}），{items[i]} 通过 #{other} 对照"
    return "。".join(result[k] for k in sorted(result))


def sample_grid(raw):
    """One diagnostic example per known layout. Material stacks are constructed only inside the probe."""
    pattern = raw.get("pattern")
    if not pattern:
        ingredients = raw.get("ingredients")
        if (isinstance(ingredients, list) and len(ingredients) == 1 and isinstance(ingredients[0], dict)
                and ingredients[0].get("item") == "modernfoundry:fake_storage_block" and raw.get("parts") == 1):
            return [["modernfoundry:fake_storage_block"]]
        return []
    if (not isinstance(pattern, list) or len(pattern) > 3 or not isinstance(raw.get("key"), dict)
            or not all(isinstance(line, str) and 0 < len(line) <= 3 for line in pattern)
            or len(set(map(len, pattern))) != 1):
        return []
    key = raw.get("key", {})
    values = {" ": "minecraft:air"}
    for symbol, ingredient in key.items():
        if isinstance(ingredient, dict) and isinstance(ingredient.get("item"), str):
            values[symbol] = ingredient["item"]
        elif isinstance(ingredient, dict) and ingredient.get("tag") in ("modernfoundry:scorched_blocks", "modernfoundry:seared_blocks"):
            values[symbol] = ingredient["tag"].replace("_blocks", "_bricks")
        elif symbol in {"s", "c", "l", "g", "f"}:
            values[symbol] = "minecraft:" + {"s": "string", "c": "iron_ingot", "l": "leather", "g": "glass_pane", "f": "flint"}[symbol]
    if isinstance(raw.get("result"), dict) and raw["result"].get("item") == "modernfoundry:travelers_shield":
        values.update(s="minecraft:stick", c="minecraft:oak_planks")
    if not all(c in values for line in pattern for c in line):
        return []
    return [[values[c] for c in line] for line in pattern]


def material_requirements(raw):
    """Keep material predicates distinct from ordinary item/tag alternatives."""
    slots = []
    pattern = "".join(raw.get("pattern", []))
    for key, value in raw.get("key", {}).items():
        if pattern.count(key):
            slots.append((key, value, pattern.count(key)))
    for i, value in enumerate(raw.get("ingredients", []), 1):
        slots.append((str(i), value, 1))
    result = []
    for key, val, n in slots:
        predicates = [v["material"] for v in (val if isinstance(val, list) else [val])
                      if isinstance(v, dict) and "material" in v]
        if predicates:
            result.append({"symbol": key, "count": n, "alternatives": predicates})
    return result


def part_ids(data):
    for module in data.get("modules", []):
        if module.get("type") == "modernfoundry:part_stats":
            parts = [v.get("item") if isinstance(v, dict) else v for v in module.get("parts", [])]
            if parts and all(isinstance(x, str) and ":" in x for x in parts):
                return parts
    return []


def tool_parts(l0, data, decode):
    parts = dict(l0.get("toolParts", {}))
    for path in sorted(data.glob("*/tinkering/tool_definitions/**/*.json")):
        name = path.relative_to(data)
        key = name.parts[0] + ":" + "/".join(name.parts[3:])[:-5]
        parts[key] = part_ids(decode(path.read_text("utf8")))
    return parts


def tool_slots(row, raw, definitions, parse_slot):
    parts = raw.get("parts_override", definitions.get(raw.get("result")))
    extras = raw.get("extra_requirements", [])
    if not isinstance(parts, list) or not isinstance(extras, list):
        return
    entries = [parse_slot(value, "item") for value in parts + extras]
    if not entries or not all(entries):
        return
    # Repeated parts occupy separate slots. Part stat scale is not a stack count.
    row["inputs"] = [{"raw": values, "alts": [], "count": 1} for values in entries]
    row["outputCount"] = raw.get("result_count", 1)
    stations = ["modernfoundry:tinkers_anvil", "modernfoundry:scorched_anvil"]
    if len(entries) <= 3 and raw.get("slot_layout") != "modernfoundry:plate_armor":
        stations.insert(0, "modernfoundry:tinker_station")
    row["toolStations"] = stations


PART_TYPES = {"modernfoundry:item_part_builder", "modernfoundry:part_builder", "modernfoundry:table_casting_material"}
PART_STATS = {
    **dict.fromkeys(("adze_head", "broad_axe_head", "broad_blade", "hammer_head",
                     "large_plate", "pick_head", "small_axe_head", "small_blade"), "head"),
    "tool_handle": "handle", "tough_handle": "handle",
    "tool_binding": "binding", "tough_binding": "binding",
    "bow_grip": "grip", "bow_limb": "limb",
    **{k + "_plating": "plating_" + k for k in ("helmet", "chestplate", "leggings", "boots")},
}


def material_stats(folder):
    mods = folder / "mods.json"
    if not mods.exists():
        return {}
    jar = json.loads(mods.read_text("utf8")).get("modernfoundry", {}).get("jar")
    path = DATA_DIR / "material_stats.json"
    if not jar or not path.is_file():
        return {}
    snapshot = json.loads(path.read_text("utf8"))
    return snapshot["materials"] if jar == snapshot["jar"] else {}


def material_options(records, stats, parse_slot):
    options = defaultdict(set)
    for record in records:
        raw = record.get("json")
        if not isinstance(raw, dict):
            continue
        if record.get("type") == "modernfoundry:material":
            material, source, kind = raw.get("material"), raw.get("ingredient"), "item"
        elif record.get("type") == "modernfoundry:material_fluid" and "input" not in raw:
            material, source, kind = raw.get("output"), raw.get("fluid"), "fluid"
        else:
            continue
        if not isinstance(material, str) or not isinstance(source, dict) or "type" in source:
            continue
        definition = stats.get(material, {})
        values = parse_slot(source, kind) or []
        units = raw.get("needed", 1) if kind == "item" else source.get("amount")
        value = raw.get("value", 1) if kind == "item" else 1

        def register(group, key):
            options[group, key].update(values)
            for x in values:
                rate = (units, value) if positive(units) and positive(value) else None
                options[group, key, x].add(rate)

        if kind == "item":
            register("fixed", material)
        for stat in definition.get("stats", []):
            register(kind, stat)
            if kind == "item" and definition.get("craftable"):
                register("craftable", stat)
    return options


def part_slots(row, raw, options, parse_slot):
    result = raw.get("result")
    part = result.get("item") if isinstance(result, dict) else result
    name = part.split(":", 1)[1] if isinstance(part, str) and part.startswith("modernfoundry:") else ""
    stat = "modernfoundry:" + PART_STATS.get(name, name)
    if row["type"] != "modernfoundry:table_casting_material":
        # pattern identifies the part layout. Only pattern_item is an ingredient.
        tool = raw.get("pattern_item", {"tag": "modernfoundry:patterns/default"})
        kind = "item" if raw.get("allow_uncraftable") else "craftable"
    else:
        tool, kind = raw.get("cast"), "fluid"
    inputs = [parse_slot(tool, "item")]
    if row["type"] == "modernfoundry:item_part_builder":
        if isinstance(result, dict):
            row["outputCount"] = result.get("count", 1)
        if "material" in raw:
            kind, stat = "fixed", raw["material"]
            inputs.append(sorted(options.get((kind, stat), ())))
    else:
        inputs.append(sorted(options.get((kind, stat), ())))
    row["inputs"] = [{"raw": values, "alts": [], "count": 1} for values in inputs if values]
    row["materialCost"] = raw.get("cost", raw.get("item_cost"))
    if len(inputs) == 2 and all(inputs):
        cost = row["materialCost"]
        amounts = {}
        for x in inputs[1]:
            rates = options.get((kind, stat, x), ())
            rate = next(iter(rates)) if len(rates) == 1 else None
            if rate and positive(cost):
                needed, value = rate
                amounts[x] = (cost * needed + value - 1) // value
        row["inputs"][1]["countByInput"] = amounts
        if row["type"] == "modernfoundry:table_casting_material" and not raw.get("cast_consumed"):
            row["inputs"][0]["tool"] = True
        row["outputCount"] = result.get("count", 1) if isinstance(result, dict) else 1
    if not all(inputs):
        row["blockedReason"] = "缺少图案、铸模或匹配的材料属性"


FAKE_PARTS = {"modernfoundry:fake_ingot", "modernfoundry:fake_storage_block"}


def material_variants(records, tags):
    """Only connect a typed part to an observed casting of that exact material."""
    rates = set()
    for row in records:
        if row["type"] != "modernfoundry:material_fluid":
            continue
        raw = row["json"]
        fluid = raw.get("fluid", {})
        if isinstance(fluid, dict) and positive(fluid.get("amount")) and isinstance(raw.get("output"), str):
            for name in tags.get("fluid", {}).get(fluid.get("tag"), []):
                rates.add((raw["output"], name, fluid["amount"]))

    def slot(item, **kwargs):
        return dict(raw=[item], alts=[item], **kwargs)

    def typed(item, material):
        return f"@material/{item}/{material}" if item in FAKE_PARTS else item

    def variant(record, material, suffix, inputs, output, count):
        return dict(id=f"@material/{record['id']}/{material}{suffix}", source=record["id"], type=record["type"],
                    inputs=inputs, outputs=[typed(output, material)], outputCount=count, ok=True)

    variants = {}
    supplied = set()
    for record in records:
        sample = record.get("castingProbe")
        if not sample or record["type"] not in ("modernfoundry:table_casting_material", "modernfoundry:basin_casting_material"):
            continue
        raw = record["json"]
        part = raw.get("result")
        if not isinstance(part, str) or part not in FAKE_PARTS or not positive(raw.get("item_cost")):
            continue
        table = record["type"] == "modernfoundry:table_casting_material"
        station = "modernfoundry:scorched_table" if table else "modernfoundry:scorched_basin"
        if not isinstance(raw.get("cast", {}), dict) or not isinstance(sample.get("trials"), list):
            continue
        cast_tag = raw.get("cast", {}).get("tag")
        if table != bool(cast_tag) or (table and not isinstance(cast_tag, str)):
            continue
        for t in sample.get("trials", []):
            if not isinstance(t, dict) or t.get("matches") is not True or t.get("selected") != record["id"]:
                continue
            material, fluid, cast = t.get("material"), t.get("fluid"), t.get("cast")
            if not all(isinstance(x, str) and x for x in (material, fluid, cast)):
                continue
            amount = t.get("required")
            if (t.get("output") != part or t.get("count") != 1 or t.get("station") != station
                    or t.get("consumed") is not raw.get("cast_consumed", False) or not positive(amount)
                    or t.get("amount") != amount or amount % raw["item_cost"]
                    or (material, fluid, amount // raw["item_cost"]) not in rates):
                continue
            if cast not in (tags.get("item", {}).get(cast_tag, []) if table else ["minecraft:air"]):
                continue
            inputs = [slot("fluid:" + fluid, count=amount, unit="mB"), slot(station, machine=True)]
            if table:
                inputs.append(slot(cast, count=1, tool=not t["consumed"]))
            row = variant(record, material, f"/{fluid}/{cast}", inputs, part, 1)
            row["type"] = "recipe_graph:material_cast"  # Only the tested station, not every table in the profile.
            variants[row["id"]] = row
            supplied.update(row["outputs"])
    for record in records:
        sample = record.get("craftProbe")
        if not record.get("materialSampleMatched") or not sample or record["type"] not in MATERIAL_CRAFT:
            continue
        grid = sample_grid(record["json"])
        if not grid or sample.get("grid") != grid:
            continue
        counts = Counter(x for line in grid for x in line if x != "minecraft:air")
        for t in sample["trials"]:
            if not t["matches"] or t.get("selected") != record["id"]:
                continue
            material = t["material"]
            parts = {typed(x, material) for x in counts if x in FAKE_PARTS}
            if not parts or not parts.issubset(supplied):
                continue
            inputs = [slot(typed(x, material), count=n) for x, n in counts.items()]
            row = variant(record, material, "", inputs, t["output"], t["count"])
            row["testedGrid"] = grid
            variants[row["id"]] = row
    return [variants[key] for key in sorted(variants)]


def observed(doc, recipes, records, mobs, tags, ref, evidence, info):
    if doc.get("meta", {}).get("source") == "runtime" and not doc["meta"].get("staticTagFallback"):
        variants = material_variants(records, doc["tags"])
        recipes.extend(variants)
        info["materialVariants"] = [r["id"] for r in variants]
    templates = {r["id"]: r["json"] for r in records if r["id"] in ref["templates"]}
    rows = {r["id"]: r for r in recipes if r["id"] in templates}
    item_tags = doc.get("tags", {}).get("item", {})
    info["emptyTags"] = {}
    for key, template in templates.items():
        missing = sorted({v["tag"] for v in template.get("key", {}).values()
                          if isinstance(v, dict) and "tag" in v and not item_tags.get(v["tag"])})
        if missing:
            info["emptyTags"][key] = missing
    for sample in evidence.get("grids", []):
        key = sample.get("recipe")
        if not key:
            info["unmatched"].append(sample["grid"])
            continue
        row = rows.get(key)
        if not row or row["outputs"] != [sample["result"]]:
            continue
        raw = templates[key]
        if hashlib.sha256(json.dumps(raw, sort_keys=True).encode()).hexdigest() != ref["templates"][key]:
            continue
        symbols = "".join(raw["pattern"])
        grid = sample["grid"]
        if len(grid) != len(symbols):
            continue
        if any(isinstance(part := raw["key"].get(symbol), dict) and
               "tag" in part and item not in item_tags.get(part["tag"], [])
               for symbol, item in zip(symbols, grid)):
            continue
        counts = Counter(item for item in grid if item != "minecraft:air")
        if not counts:
            continue
        row["inputs"] = [{"raw": [item], "alts": [item], "count": count}
                         for item, count in counts.items()]
        row["testedGrid"] = sample["grid"]
        info["crafts"].append(key)


ALTERNATIVE_FIELDS = {
    "modernfoundry:casting_table": {"cast"}, "modernfoundry:casting_basin": {"cast"},
    "modernfoundry:molding_table": {"pattern"},
}


def reshape(kind, raw):
    # Keep the concrete alternatives. A material-specific tool cannot be inferred from its bare item ID.
    for field in ALTERNATIVE_FIELDS.get(kind, ()):
        options = raw.get(field)
        if isinstance(options, list):
            concrete = [v for v in options if not isinstance(v, dict) or v.get("type") != "modernfoundry:material"]
            if concrete:
                return {**raw, field: concrete}
    return raw


def material_blocker(record, row):
    if record.get("verifiedEmptyTag"):
        return record["verifiedEmptyTag"]
    if record.get("materialSampleMatched"):
        return "匠魂部件试配通过，通用物品 ID 不区分材料，仅采信单独核实的材料分支"
    missing = sorted({x for slot in row["inputs"] if not slot["alts"] and slot.get("unresolved")
                      for x in slot["raw"] if x.startswith("#item:")})
    if missing:
        return "匠魂配方输入无候选 · " + "、".join(missing) + "，不能用相似标签替代"
    return "匠魂材料类型与部件匹配待核对"


def normalize(r, record, raw, tool_parts, options, parse_slot):
    kind = record.get("type")
    if kind in PART_TYPES and isinstance(raw, dict):
        part_slots(r, raw, options, parse_slot)
    if isinstance(raw, dict) and kind in ("modernfoundry:casting_table", "modernfoundry:casting_basin", "modernfoundry:melting"):
        result = raw.get("result")
        if isinstance(result, (str, dict)) and not raw.get("byproducts") and len(r["outputs"]) == 1:
            stack = result if isinstance(result, dict) else {}
            amount = stack.get("amount") if kind == "modernfoundry:melting" else stack.get("count", 1)
            if positive(amount):
                r["outputCount"] = amount
        if raw.get("cast") and not raw.get("cast_consumed"):
            for slot in r["inputs"]:
                if slot["raw"] == parse_slot(reshape(kind, raw)["cast"], "item"):
                    slot["tool"] = True
    if kind == "modernfoundry:material_fluid":
        r["blockedReason"] = "材料流体映射仅用于匹配浇铸配方"
    if kind == "modernfoundry:tool_building" and isinstance(raw, dict):
        tool_slots(r, raw, tool_parts or {}, parse_slot)
    if kind in MATERIAL_CRAFT and isinstance(raw, dict):
        r["materialTemplate"] = record.get("layer") == "static-material-template"
        r["materialParts"] = material_requirements(raw)
        if isinstance(raw.get("result"), dict):
            r["outputCount"] = raw["result"].get("count", 1)


def tool_predicate(value):
    """A nested ingredient list is a union, including inside an intersection."""
    if isinstance(value, list):
        return [tool_predicate(v) for v in value]
    if isinstance(value, dict) and isinstance(value.get('children'), list):
        children = tool_predicate(value['children'])
        if value.get('type') == 'neoforge:compound' and len(value) == 2:
            return children
        return dict(value, children=children)
    return value


def codec(kind, body):
    if kind in ('modernfoundry:severing', 'modernfoundry:entity_melting'):
        entity = body.get('entity')
        if isinstance(entity, dict) and isinstance(entity.get('types'), list) and all(
                isinstance(v, str) for v in entity['types']):
            body['entity'] = dict(entity, types=sorted(entity['types']))
    if kind in ('modernfoundry:casting_basin', 'modernfoundry:casting_table'):
        stack = body.get('result')
        if isinstance(stack, dict) and set(stack) == {'item'}:
            body['result'] = stack['item']
    if kind.startswith('modernfoundry:'):
        conditions = body.get('conditions')
        if isinstance(conditions, list) and conditions and all(
                isinstance(v, dict) and v.get('type') in ('hilt:tag_filled', 'hilt:tag_combination_filled')
                for v in conditions):
            del body['conditions']
        if 'tools' in body:
            body['tools'] = tool_predicate(body['tools'])
        if kind == 'modernfoundry:part_builder':
            body.setdefault('pattern_item', {'tag': 'modernfoundry:patterns/default'})
        if kind == 'modernfoundry:crafting_overslime_modifier':
            body.setdefault('tools', {'tag': 'modernfoundry:modifiable/durability'})


def balance(typ, raw, add):
    if typ == "modernfoundry:melting":
        add(raw["ingredient"])
        add(raw["result"], True, kind="fluid")
    elif typ in ("modernfoundry:casting_table", "modernfoundry:casting_basin"):
        if raw.get("cast_consumed"):
            add(raw["cast"])
        add(raw["fluid"], kind="fluid")
        add(raw["result"], True)
    else:
        return False
    return True


def ingest(l0, stats, jar, name, raw, parse):
    _, namespace, _, _, path = name.split("/", 4)
    try:
        parts = part_ids(parse(raw.decode("utf-8-sig")))
    except (ValueError, TypeError, AttributeError):
        parts = []
        stats["tool_definition_bad_json"] += 1
    l0.setdefault("toolParts", {})[namespace + ":" + path[:-5]] = parts


BLOCKED = {
    "modernfoundry:entity_melting": "实体熔炼需要实体及加工条件",
    "modernfoundry:tool_building": "工具部件定义缺失",
    "modernfoundry:table_casting_composite": "复合浇铸缺少动态材料与流体条件",
    "modernfoundry:basin_casting_composite": "复合浇铸缺少动态材料与流体条件",
    "modernfoundry:basin_casting_material": "浇铸缺少动态材料与流体条件",
}


def conflict_process(kind, raw, tags):
    from recipe_graph.graph.process import Process, positive
    melting = kind in ("modernfoundry:melting", "modernfoundry:ore_melting")
    casting = kind in ("modernfoundry:casting_basin", "modernfoundry:casting_table")
    if not (melting or casting or kind == "modernfoundry:alloy"):
        return
    allowed = {"id", "type", "neoforge:conditions", "result"}
    if raw.get("conditions") and all(c.get("type") == "hilt:tag_filled" and
                                     tags["item"].get(c.get("tag")) for c in raw["conditions"]):
        allowed.add("conditions")
    if casting:
        if raw.keys() - allowed - {"cast", "cast_consumed", "fluid", "switch_slots", "cooling_time"}:
            raise ValueError
        process = Process(kind, tags, switchSlots=raw.get("switch_slots", False))
        if "cast" in raw:
            process.add(raw["cast"], role="consumedCast" if raw.get("cast_consumed") else "cast")
        process.add(raw["fluid"], "fluid")
        process.add(raw["result"], output=True)
    else:
        if raw.keys() - allowed - {"ingredient", "inputs", "temperature", "time", "byproducts", "rate"}:
            raise ValueError
        process = Process("modernfoundry:melting" if melting else kind, tags,
                          temperature=0 if raw["temperature"] == 0 else positive(raw["temperature"]))
        if melting:
            process.add(raw["ingredient"])
            if kind == "modernfoundry:ore_melting":
                process.conditions["oreRate"] = raw["rate"]
        else:
            for fluid in raw["inputs"]:
                fluid = dict(fluid)
                catalyst = fluid.pop("catalyst", False)
                if type(catalyst) is not bool:
                    raise ValueError
                process.add(fluid, "fluid", role="catalyst" if catalyst else "input")
        process.add(raw["result"], "fluid", output=True)
        for extra in raw.get("byproducts", []):
            extra = dict(extra)
            rate = extra.pop("rate", None)
            process.add(extra, "fluid", output=True)
            if rate:
                process.conditions.setdefault("byproductRates", {})[process.outputs[-1][0]] = rate
    return process


INGREDIENT_KINDS = {"modernfoundry:block_tag": "block"}
