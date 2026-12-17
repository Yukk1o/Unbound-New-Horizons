from recipe_graph.checks.balance_shapes import Unsupported, shaped

def ore_settings(cfg):
    settings = {"ore_" + name + "_" + variant: bool(
            spec.get("shouldGenerate") and vein.get("shouldGenerate")
            and vein.get("perChunk", 0) > 0 and vein.get("maxVeinSize", 0) > 0)
            for name, spec in cfg.items() if isinstance(spec, dict)
            for variant, vein in spec.items() if isinstance(vein, dict)}
    salt = cfg.get("salt", {})
    settings["mekanism:salt"] = (salt.get("shouldGenerate") is True and salt.get("perChunk", 0) > 0
                                  and 0 < salt.get("minRadius", 0) <= salt.get("maxRadius", 0)
                                  and salt.get("halfHeight", -1) >= 0)
    return settings


def mineral_deposit(key, placement, feature, settings, biomes):
    # The verified disk requires water above an ocean floor of dirt or clay.
    if key != "mekanism:salt" or not settings.get(key) or placement.get("feature") != key:
        return
    if not {"minecraft:river", "minecraft:ocean"} & biomes:
        return
    if placement.get("placement") != [
        {"type": "mekanism:disableable", "retro_gen": False},
        {"type": "minecraft:count", "count": {"type": "mekanism:configurable_constant"}},
        {"type": "minecraft:in_square"},
        {"type": "minecraft:heightmap", "heightmap": "OCEAN_FLOOR_WG"},
        {"type": "minecraft:block_predicate_filter",
         "predicate": {"fluids": "minecraft:water", "type": "minecraft:matching_fluids"}},
        {"type": "minecraft:biome"},
    ]:
        return
    if feature == {"type": "mekanism:disk", "config": {
        "radius": {"type": "mekanism:configurable_uniform"},
        "state_provider": {"fallback": {"state": {"Name": "mekanism:block_salt"},
                                        "type": "minecraft:simple_state_provider"}, "rules": []},
        "target": {"blocks": ["minecraft:dirt", "minecraft:clay"], "type": "minecraft:matching_blocks"},
    }}:
        return "mekanism:block_salt"


def mining_notes(block, evidence, conditions):
    if block == "mekanism:block_salt" and "mekanism:salt" in evidence:
        return ["河流或海洋水下的泥土、黏土矿床", "精准采集获取盐块，普通采掘获取盐"]
    return []


def variants(rid, type_, raw, parse_slot, _dedupe):
    if type_ == "mekanism:rotary":
        # Mekanism 旋转冷凝器一条 JSON 写双向：chemical_input → fluid_output，fluid_input → chemical_output。
        # 不能把四个字段都当 AND 输入（否则液体↔化学品互锁成自环），拆成两条单向配方。
        f_in = parse_slot(raw.get("chemical_input"), "chem", False)
        f_out = parse_slot(raw.get("fluid_output"), "fluid", True)
        r_in = parse_slot(raw.get("fluid_input"), "fluid", False)
        r_out = parse_slot(raw.get("chemical_output"), "chem", True)
        variants = []
        if f_in and f_out:
            variants.append({"id": rid + "#chem->fluid", "type": type_,
                             "inputs": [{"raw": _dedupe(f_in), "alts": [], "count": None}],
                             "outputs": _dedupe(f_out), "ok": True})
        if r_in and r_out:
            variants.append({"id": rid + "#fluid->chem", "type": type_,
                             "inputs": [{"raw": _dedupe(r_in), "alts": [], "count": None}],
                             "outputs": _dedupe(r_out), "ok": True})
        if variants:
            return variants


ORE_JAR = "Mekanism-1.21.1-10.7.19.85.jar"
ORE_CONFIG = ("Mekanism/world.toml", None)


def chemical_balance(raw, add):
    add(raw["item_input"])
    chemical = raw["chemical_input"]
    if not isinstance(chemical, dict) or not isinstance(chemical.get("chemical"), str):
        raise Unsupported
    add({"id": "chem:" + chemical["chemical"], "count": chemical["amount"]})
    add(raw["output"], True)


def balance(typ, raw, add):
    if typ == "mekanism:metallurgic_infusing":
        if raw.get("per_tick_usage") is not False:
            raise Unsupported
        chemical_balance(raw, add)
    elif typ == "mekanism:mek_data":
        shaped(raw, add)
    elif typ in ("mekanism:crushing", "mekanism:enriching"):
        add(raw["input"])
        add(raw["output"], True)
    elif typ == "mekanism:sawing":
        add(raw["input"])
        add(raw["main_output"], True)
        if "secondary_output" in raw:
            add(raw["secondary_output"], True, chance=raw["secondary_chance"])
    else:
        return False
    return True
