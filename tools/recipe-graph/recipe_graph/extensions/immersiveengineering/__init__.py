from recipe_graph.graph.balance_shapes import shaped, shapeless
from .codec import codec, compare_payloads


def ore_settings(cfg):
    return {"immersiveengineering:" + name:
            spec.get("vein_size", 0) > 0 and spec.get("attempts_per_chunk", 0) > 0
            and spec.get("min_y", 1) <= spec.get("max_y", 0)
            for name, spec in cfg.items() if isinstance(spec, dict)}


STRUCTURE_NAMES = dict(zip(
    "alloy_smelter arcfurnace assembler auto_workbench blast_furnace bottling_machine bucket_wheel chunk_loader coke_oven crusher diesel_generator excavator excavator_full fermenter improved_blast_furnace lightning_rod metal_press mixer radio_tower refinery sawmill sheetmetal_tank shelf silo squeezer".split(),
    "合金窑 电弧炉 装配机 自动工作台 高炉 灌装机 斗轮 区块加载器 焦炉 粉碎机 柴油发电机 采掘机 完整采掘机 发酵机 改良高炉 避雷针 金属冲压机 混合机 无线电塔 精炼厂 锯木机 储罐 置物架 筒仓 榨油机".split(), strict=True))


def structures(result, CACHE, KUBE, template):
    import json
    templates = json.loads(CACHE.read_text("utf8"))
    overrides = KUBE / "data/immersiveengineering/structure/multiblocks"
    for name, layers in templates.items():
        file = overrides / (name + ".nbt")
        if file.exists():
            layers = template(file.read_bytes())
        result["immersiveengineering:" + name] = {
            "name": STRUCTURE_NAMES.get(name, name),
            "layers": layers, "source": "KubeJS NBT" if file.exists() else "IE NBT",
            "tools": ["immersiveengineering:hammer"]}


ORE_JAR = "ImmersiveEngineering-1.21.1-12.4.2-194.jar"
ORE_CONFIG = ("immersiveengineering-server.toml", "ores")
LOOT_FILE = "ie_loot.json"


def block_modifier(obj):
    """Accept only the supported conjunction. Never drop unknown restrictions."""
    item = obj.get("item", {})
    if obj.get("type") != "immersiveengineering:add_drop" or obj.get("neoforge:conditions"):
        return
    if not item.get("id") or item.get("components") or item.get("count", 1) <= 0:
        return
    block, chance, notes = None, 1, []
    for cond in obj.get("conditions", []):
        kind = cond.get("condition")
        if kind == "minecraft:block_state_property" and not block and not cond.get("properties"):
            block = cond.get("block")
        elif kind == "minecraft:random_chance" and isinstance(cond.get("chance"), (int, float)) and 0 < cond["chance"] <= 1:
            chance *= cond["chance"]
        elif kind == "minecraft:inverted" and cond.get("term") == {
                "condition": "minecraft:match_tool", "predicate": {"items": "#c:tools/shear"}}:
            notes.append("不用剪刀")
        else:
            return
    if block:
        return block, item["id"], chance, notes


BLOCKED = {
    "immersiveengineering:mineral_mix": "矿脉分布需要矿区与采掘条件",
}


def reshape(kind, raw):
    # A single mineral pool entry may serialize as a bare stack without a weight.
    if kind != "immersiveengineering:mineral_mix":
        return raw
    result = raw.copy()
    for field in ("ores", "spoils"):
        pool = raw.get(field)
        if isinstance(pool, list):
            result[field] = [{"output": v} if isinstance(v, dict) and "output" not in v
                             and any(key in v for key in ("id", "item", "tag")) else v for v in pool]
    return result


def balance_stack(obj, kind):
    if obj["type"] == "immersiveengineering:fluid_stack":
        return {k: v for k, v in obj.items() if k != "type"}, "fluid"


def balance(typ, raw, add):
    if typ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
        add(raw["input"])
        if raw.get("fluid"):
            add(raw["fluid"], True, kind="fluid")
        if raw.get("result"):
            add(raw["result"], True)
    elif typ == "immersiveengineering:coke_oven":
        add(raw["input"])
        add(raw["result"], True)
        if raw.get("creosote", 0) > 0:
            add({"fluid": "immersiveengineering:creosote", "amount": raw["creosote"]}, True)
    elif typ == "immersiveengineering:crusher":
        add(raw["input"])
        add(raw["result"], True)
        for obj in raw.get("secondaries", []):
            add(obj, True)
    elif typ == "immersiveengineering:shaped_fluid":
        shaped(raw, add)
    elif typ == "immersiveengineering:shapeless_fluid":
        shapeless(raw, add)
    else:
        return False
    return True


INGREDIENT_KINDS = {"immersiveengineering:fluid_stack": "fluid"}
FIELD_TYPES = {kind: {"fluid": ("out", "fluid")} for kind in (
    "immersiveengineering:fermenter", "immersiveengineering:squeezer")}


def finish_recipe(row, raw, parse_slot):
    if row["type"] in FIELD_TYPES:
        fluid = raw.get("fluid", {})
        if isinstance(fluid, dict) and fluid.get("id") and fluid.get("amount"):
            row["fluidOutputs"] = {"fluid:" + fluid["id"]: fluid["amount"]}
    if row["type"] == "immersiveengineering:coke_oven":
        amount = raw.get("creosote")
        if type(amount) is int and amount > 0:
            fluid = "fluid:immersiveengineering:creosote"
            if fluid not in row["outputs"]:
                row["outputs"].append(fluid)
            row["fluidOutputs"] = {fluid: amount}


def crafting_record(record):
    if record["type"] == "immersiveengineering:no_container_item":
        base = record["json"].get("baseRecipe", {})
        return {"json": base, "type": base.get("type")}
    return record
