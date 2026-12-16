def ore_settings(cfg):
    return {"immersiveengineering:" + name:
            spec.get("vein_size", 0) > 0 and spec.get("attempts_per_chunk", 0) > 0
            and spec.get("min_y", 1) <= spec.get("max_y", 0)
            for name, spec in cfg.items() if isinstance(spec, dict)}


def structures(result, CACHE, KUBE, template):
    import json
    templates = json.loads(CACHE.read_text("utf8"))
    overrides = KUBE / "data/immersiveengineering/structure/multiblocks"
    for name, layers in templates.items():
        file = overrides / (name + ".nbt")
        if file.exists():
            layers = template(file.read_bytes())
        result["immersiveengineering:" + name] = {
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
