"""Distinguish missing inputs from machine-only sources before equipment is attached."""
from recipe_graph.adapters import ACTIVE
from recipe_graph.paths import DATA_DIR
from collections import Counter, defaultdict
import json
from pathlib import Path

MATERIAL_CRAFT = {"modernfoundry:crafting_shaped_materials", "modernfoundry:crafting_shapeless_materials"}
BLOCKED = {
    "forestry:bee_mutation": "蜜蜂杂交需要亲本和环境条件",
    "forestry:tree_mutation": "树木杂交需要亲本和环境条件",
    "immersiveengineering:mineral_mix": "矿脉分布需要矿区与采掘条件",
    "enderio:fire_crafting": "火焰合成需要底部方块和维度条件",
    "excessive_utilities:world_interaction_item": "世界交互需要相邻方块和设备",
    "excessive_utilities:world_interaction_fluid": "世界交互需要相邻方块和设备",
    "modernfoundry:entity_melting": "实体熔炼需要实体及加工条件",
    "modernfoundry:tool_building": "工具部件定义缺失",
    "modernfoundry:table_casting_composite": "复合浇铸缺少动态材料与流体条件",
    "modernfoundry:basin_casting_composite": "复合浇铸缺少动态材料与流体条件",
    "modernfoundry:basin_casting_material": "浇铸缺少动态材料与流体条件",
}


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
    if not jar:
        return {}
    snapshot = json.loads(DATA_DIR.joinpath("material_stats.json").read_text("utf8"))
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
        if kind == "item":
            options["fixed", material].update(values)
        for stat in definition.get("stats", []):
            options[kind, stat].update(values)
            if kind == "item" and definition.get("craftable"):
                options["craftable", stat].update(values)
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
            inputs.append(sorted(options.get(("fixed", raw["material"]), ())))
    else:
        inputs.append(sorted(options.get((kind, stat), ())))
    row["inputs"] = [{"raw": values, "alts": [], "count": 1} for values in inputs if values]
    row["materialCost"] = raw.get("cost", raw.get("item_cost"))
    if not all(inputs):
        row["blockedReason"] = "缺少图案、铸模或匹配的材料属性"


def void_miner(raw):
    if raw.get("recipe_pool") not in ACTIVE.energy_pools:
        return False
    reqs = raw.get("requirements")
    if not isinstance(reqs, list) or not all(isinstance(q, dict) for q in reqs):
        return False
    inputs = [q for q in reqs if q.get("io", "input") != "output"]
    return bool(inputs) and all(q.get("type") == "neoforge:energy" and q.get("io", "input") == "input"
                                and type(q.get("fe_per_tick")) is int and q["fe_per_tick"] > 0 for q in inputs)


def classify(rows, records, allowed):
    """Run after structure attachment. Preserve producers even when a route lacks evidence."""
    lookup = {rec["id"]: rec for rec in records}
    decisions = {}
    for row in rows:
        rid, kind = row["id"], row["type"]
        record = lookup.get(row.get("source", rid))
        if not record:
            continue
        raw = record["json"]
        if kind in MATERIAL_CRAFT and not row.get("testedGrid"):
            row["blockedReason"] = "匠魂材料类型与部件匹配待核对"
            continue
        if any(not slot.get("machine") for slot in row["inputs"]):
            continue
        if kind == "mmcr:machine_recipe" and void_miner(raw) and row.get("structure") == raw["recipe_pool"] and any(
                s.get("machine") and s["alts"] == ["@built/" + raw["recipe_pool"]] for s in row["inputs"]):
            status, note = "structure", "虚空采矿需完整多方块及供电，未模拟供电能力"
        elif kind in allowed and kind not in BLOCKED and kind != "mmcr:machine_recipe":
            status, note = "explicit", "配置已声明该类型无需原料"
        else:
            status = "blocked"
            note = BLOCKED.get(kind, "原料或生产条件未解析")
            row["blockedReason"] = note
        decisions[rid] = dict(type=kind, status=status, reason=note)
    return {"counts": dict(Counter(d["status"] for d in decisions.values())), "recipes": decisions}
