from recipe_graph.graph.balance_shapes import Unsupported, shaped
from recipe_graph.graph.ingredients import ITEM_SETS
from recipe_graph.graph.quantities import positive

CONFLICT_TYPES = {"mekanism:" + k for k in ("crushing", "enriching", "smelting")}
CONFLICT_GRID = {"mekanism:crushing": "rgMekCrushing"}


def conflict_item(body):
    stack = dict(body["input"])
    count = stack.pop("count", 1)
    return stack, count, body["output"]


FACTORIES = {
    'sawing': 'precision_sawmill', 'smelting': 'energized_smelter', 'enriching': 'enrichment_chamber',
    'crushing': 'crusher', 'compressing': 'osmium_compressor', 'combining': 'combiner',
    'purifying': 'purification_chamber', 'injecting': 'chemical_injection_chamber', 'infusing': 'metallurgic_infuser',
}


def factory_cases(families=FACTORIES):
    for family in families:
        block = 'mekanism:' + FACTORIES[family]
        for tier in ('basic', 'advanced', 'elite', 'ultimate'):
            target = f'mekanism:{tier}_{family}_factory'
            yield dict(block=block, installer=f'mekanism:{tier}_tier_installer', target=target)
            block = target


def upgrade_trials(probe):
    full = 'factoryUpgrades' in probe or 'factoryUpgradeError' in probe
    if not full and 'sawUpgrades' not in probe and 'sawUpgradeError' not in probe:
        return []
    prefix = 'factory' if full else 'saw'
    rows = probe.get(prefix + 'Upgrades', [])
    if not isinstance(rows, list):
        rows = []
    trials = []
    for case in factory_cases(FACTORIES if full else ['sawing']):
        block, installer, target = case['block'], case['installer'], case['target']
        matches = [row for row in rows if isinstance(row, dict) and row.get('target') == target]
        row = matches[0] if len(matches) == 1 else {}
        error = probe.get(prefix + 'UpgradeError') or row.get('error')
        verified = (not error and not probe.get('errors') and row.get('block') == row.get('before') == block
                    and row.get('installer') == installer and row.get('result') == 'SUCCESS'
                    and type(row.get('remaining')) is int and row['remaining'] == 0 and row.get('after') == target
                    and row.get('mined') is True and row.get('drops') == [[target, 1]]
                    and type(row['drops'][0][1]) is int)
        trials.append(dict(target=target, inputs=[block, installer, 'minecraft:diamond_pickaxe'],
                           verified=verified, error=error, observation=row))
    return trials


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


ITEM_CHEM = {"item_input": "item", "chemical_input": "chem"}
TWO_CHEM = {"left_input": "chem", "right_input": "chem"}
ITEM = {"output": "item"}
CHEM = {"output": "chem"}
TICK_TYPES = {"mekanism:" + name for name in (
    "painting", "injecting", "metallurgic_infusing", "purifying", "compressing", "nucleosynthesizing", "dissolution")}
LAYOUTS = {
    **{typ: (ITEM_CHEM, CHEM if typ == "mekanism:dissolution" else ITEM) for typ in TICK_TYPES},
    "mekanism:pigment_extracting": ({"input": "item"}, CHEM),
    "mekanism:pigment_mixing": (TWO_CHEM, CHEM),
    "mekanism:chemical_infusing": (TWO_CHEM, CHEM),
    "mekanism:combining": ({"main_input": "item", "extra_input": "item"}, ITEM),
    "mekanism:washing": ({"fluid_input": "fluid", "chemical_input": "chem"}, CHEM),
    "mekanism:reaction": ({**ITEM_CHEM, "fluid_input": "fluid"}, {"item_output": "item", "chemical_output": "chem"}),
}


def valid_fields(typ, raw):
    inputs, outputs = LAYOUTS[typ]
    allowed = {"type", "neoforge:conditions", "duration", "energy_required", "energyRequired"}
    if typ in TICK_TYPES:
        allowed.add("per_tick_usage")
    return not raw.keys() - inputs.keys() - outputs.keys() - allowed


def variants(rid, type_, raw, parse_slot, _dedupe):
    if type_ in LAYOUTS:
        inputs, outputs = LAYOUTS[type_]
        if not inputs.keys() <= raw.keys():
            return [dict(id=rid, type=type_, inputs=[], outputs=[], ok=False)]
        slots, products = [], []
        for field, obj in raw.items():
            if field not in inputs:
                continue
            kind = inputs[field]
            ids = parse_slot(obj, kind)
            if not ids:
                return [dict(id=rid, type=type_, inputs=[], outputs=[], ok=False)]
            value = obj if isinstance(obj, dict) else {}
            count = value.get("count", 1) if kind == "item" else value.get("amount")
            slot = dict(raw=_dedupe(ids), alts=[], count=count)
            if kind == "item" and value.get("type") in ITEM_SETS:
                slot["itemPredicate"] = value
            if kind == "chem" and type_ in TICK_TYPES and raw.get("per_tick_usage") is not False:
                slot["unit"] = "每刻" if raw.get("per_tick_usage") is True else "用量待核实"
            slots.append(slot)
        for field, kind in outputs.items():
            products.extend(parse_slot(raw.get(field), kind, True) or [])
        row = dict(id=rid, type=type_, inputs=slots, outputs=_dedupe(products), ok=True)
        if not valid_fields(type_, raw):
            row["blockedReason"] = "Mekanism 配方含未识别字段，需核实前置"
        return [row]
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


def account_stack(obj, kind, out, add):
    if kind == "item" and isinstance(obj, str):
        obj = {"tag": obj[1:]} if obj.startswith("#") and not out else {"item": obj}
    if not isinstance(obj, dict):
        raise Unsupported("mekanism.invalid_stack")
    field = "count" if kind == "item" else "amount"
    if not positive(obj.get(field, 1 if kind == "item" else None)):
        raise Unsupported("mekanism.invalid_quantity")
    if kind == "item" and not out and obj.get("type") in ITEM_SETS:
        add(obj)
        return
    keys = obj.keys() - {field}
    resource = {"item": "item", "fluid": "fluid", "chem": "chemical"}[kind]
    if len(keys) != 1 or not keys <= ({resource, "id"} if out else {resource, "id", "tag"}):
        raise Unsupported("mekanism.invalid_stack")
    name = obj[next(iter(keys))]
    if not isinstance(name, str) or not name or name.startswith("#"):
        raise Unsupported("mekanism.invalid_stack")
    try:
        add(obj, out=out, kind=kind)
    except Unsupported as exc:
        raise Unsupported("mekanism.unresolved_tag" if "tag" in keys else "mekanism.invalid_stack") from exc


def chemical_balance(raw, add):
    for key, kind in ITEM_CHEM.items():
        account_stack(raw[key], kind, False, add)
    account_stack(raw["output"], "item", True, add)


def balance(typ, raw, add):
    if typ in LAYOUTS:
        if not isinstance(raw, dict):
            raise Unsupported("mekanism.invalid_record")
        inputs, outputs = LAYOUTS[typ]
        if typ in TICK_TYPES and raw.get("per_tick_usage") is not False:
            raise Unsupported("mekanism.per_tick_usage" if raw.get("per_tick_usage") is True
                              else "mekanism.unknown_usage")
        if not valid_fields(typ, raw):
            raise Unsupported("mekanism.unknown_fields")
        for key, kind in inputs.items():
            account_stack(raw.get(key), kind, False, add)
        if not outputs.keys() & raw.keys():
            raise Unsupported("mekanism.missing_output")
        for key, kind in outputs.items():
            if key in raw:
                account_stack(raw[key], kind, True, add)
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


def field_hint(kind, value):
    # Unqualified amount stacks in both fluid serializers must keep fluid semantics.
    if kind not in ("mekanism:evaporating", "mekanism:separating") and isinstance(value, dict) and "amount" in value:
        return "chem"


def codec(kind, body):
    if kind in ('mekanism:enriching', 'mekanism:nucleosynthesizing', 'mekanism:metallurgic_infusing'):
        stack = body.get('output')
        if isinstance(stack, dict) and 'id' in stack and 'amount' not in stack:
            body['output'] = {'count': 1, **stack}
