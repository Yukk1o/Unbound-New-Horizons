"""Ender IO 8.2.14 world fire recipes. A surface is a location, not an inventory stack."""


def describe(out):
    out.name("recipe_graph:surface", "寻找地表方块", "Find an exposed block")
    out.name("enderio:fire_crafting", "世界交互 · 火焰合成", "World interaction · Fire crafting")
    for key, site in out.matching("@surface/"):
        dim, separator, block = site.partition("/")
        if separator and dim and block:
            where = out.ref("@dim/" + dim)
            out.name(key, [out.ref(block), "表面 · ", where], [out.ref(block), " surface · ", where])
            out.role(key, "世界条件", "World condition")
    fires = out.health.get("fireCrafting") or {}
    if fires:
        out.process("enderio:fire_crafting", tool=("触发方式", "Trigger"), note=(
            "在对应方块上方点火，等待满足燃烧时间条件并熄灭，或放置火水等待随机刻。无需采集底块。",
            "Ignite the surface and let the fire burn long enough to go out, or use Fire Water and wait for a random tick. The base stays in the world."))
    for rid, fire in fires.items():
        if after := fire.get("after"):
            out.detail(rid, ["燃烧后底块变成 ", out.ref(after)], ["Block after burning · ", out.ref(after)])
        for item, values in fire["results"].items():
            lo, hi = values["min"], values["max"]
            count = str(lo) if lo == hi else f"{lo}–{hi}"
            text = [out.ref(item), f" × {count} · {values['chance']:.2%}"]
            out.detail(rid, text, text)


def attach_fire(rows, records, surfaces):
    sources = {}
    raw = {r["id"]: r["json"] for r in records if r.get("type") == "enderio:fire_crafting"}
    sites = {}
    for row in rows:
        if row["type"] != "enderio:fire_crafting":
            continue
        recipe = raw[row["id"]]
        allowed = recipe.get("dimensions", [])
        bases = recipe.get("base_blocks")
        if not isinstance(allowed, list) or not isinstance(bases, list):
            continue
        locations = []
        for dim, blocks in surfaces.items():
            if allowed and dim not in allowed:
                continue
            for block in blocks:
                if block not in bases:
                    continue
                token = "@surface/" + dim + "/" + block
                dimension = "@dim/" + dim
                locations.append(token)
                sites[token] = {"id": token, "type": "recipe_graph:surface", "machineState": "hand",
                                "inputs": [{"raw": [dimension], "alts": [dimension]}], "outputs": [token]}
        if not locations:
            continue
        triggers = ["minecraft:flint_and_steel", "minecraft:fire_charge", "enderio:fire_water_bucket"]
        row["inputs"].extend([{"raw": locations, "alts": locations},
                              {"raw": triggers, "alts": triggers, "tool": True}])
        outcomes = {}
        for entry in recipe.get("results", []):
            item = entry.get("result", {}).get("id")
            if item in row["outputs"]:
                outcomes[item] = {"chance": entry.get("chance", 1), "min": entry.get("min_count", 1),
                                  "max": entry.get("max_count", 1)}
        row["outputChances"] = {item: d["chance"] for item, d in outcomes.items()}
        row["machineState"] = "hand"
        sources[row["id"]] = {"after": recipe.get("block_after_burning"), "results": outcomes}
    rows.extend(sites.values())
    return sources


def enderio_smelting(recipes, mods):
    """Ender IO 8.2.14-beta mirrors surviving furnace recipes after KubeJS events."""
    jar = mods.get("enderio", {}).get("jar")
    if jar != "enderio-8.2.14-beta.jar":
        return {}
    extra = {}
    for source, row in recipes.items():
        if row["type"] != "minecraft:smelting":
            continue
        raw = row["json"]
        rid = "enderio:smelting/" + source.replace(":", "/", 1)
        if rid in recipes:
            continue
        ingredient, result = raw.get("ingredient"), raw.get("result")
        if isinstance(ingredient, list) and ingredient:
            ingredient = {"type": "neoforge:compound", "children": ingredient}
        if not isinstance(ingredient, dict) or not isinstance(result, dict) or not result.get("id"):
            continue
        extra[rid] = {
            "type": "enderio:alloy_smelting", "layer": "generated", "jar": jar,
            "derivedFrom": source, "auto_id": bool(row.get("auto_id")),
            "json": {"energy": 1500, "experience": raw.get("experience", 0), "is_smelting": True,
                     "inputs": [dict(ingredient, count=1)], "output": {"count": 1, **result}},
        }
    return extra



after_scripts = enderio_smelting


BLOCKED = {
    "enderio:fire_crafting": "火焰合成需要底部方块和维度条件",
}


def balance(typ, raw, add):
    if typ == "enderio:alloy_smelting":
        for obj in raw["inputs"]:
            add(obj)
        add(raw["output"], True)
    elif typ == "enderio:sag_milling":
        add(raw["input"])
        for obj in raw["outputs"]:
            add(obj, True)
    else:
        return False
    return True


def finish_recipe(row, raw, parse_slot):
    if row["type"] == "enderio:vat_fermenting":
        for key in ("left_reagent", "right_reagent"):
            tag = raw.get(key)
            if isinstance(tag, str) and tag:
                row["inputs"].append({"raw": ["#item:" + tag.lstrip("#")], "alts": [], "count": 1})


def codec(kind, body):
    if kind == 'enderio:sag_milling' and isinstance(body.get('outputs'), list):
        body['outputs'] = [{k: v for k, v in out.items() if k != 'chance' or v != 1}
                           if isinstance(out, dict) else out for out in body['outputs']]
