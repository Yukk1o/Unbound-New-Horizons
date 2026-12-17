def describe(out):
    out.name("recipe_graph:condenser", "物质聚合 · 奇点模式", "Matter condenser · Singularity mode")
    out.process("recipe_graph:condenser", note=(
        "物质聚合器选择奇点模式，安装足够容量的存储组件。圆石为示例投入，未模拟批量供应。",
        "Use singularity mode with a large enough storage component. Cobblestone is an example input. Bulk supply was not simulated."))
    for rid in out.by_type.get("ae2:transform", []):
        if any("fluid:minecraft:water" in slot[0] for slot in out.rows[rid][1]):
            out.detail(rid, "将材料投入水中转化。", "Drop the ingredients into water to transform them.")
    if cost := out.special.get("singularity"):
        out.fact(f"奇点 · 聚合阈值 {cost}", f"Singularity · Condensation threshold {cost}",
                 section="special", item="ae2:singularity")


def condenser(cost, products):
    # CondenserBlockEntity.getStorage() = component bytes * 8.
    # CondenseItemHandler.addPower(stack.getCount()). Cobblestone is one witness.
    if type(cost) is not int or cost <= 0:
        return
    components = [f"ae2:cell_component_{k}k" for k in (1, 4, 16, 64, 256)
                  if k * 1024 * 8 >= cost and f"ae2:cell_component_{k}k" in products]
    if not components or "ae2:condenser" not in products:
        return
    machine = ["ae2:condenser"]
    feed = ["minecraft:cobblestone"]
    return {"id": "@condenser/ae2:singularity", "type": "recipe_graph:condenser",
            "outputs": ["ae2:singularity"], "outputCount": 1, "ok": True,
            "inputs": [{"raw": feed, "alts": feed, "count": cost},
                       {"raw": machine, "alts": machine, "machine": True},
                       {"raw": components, "alts": components, "machine": True}]}


def water_transforms(recipes, records):
    # TransformRecipe.CODEC defaults circumstance to FluidTags.WATER.
    raw = {r["id"]: r["json"] for r in records if r["type"] == "ae2:transform"}
    for row in recipes:
        if row["type"] != "ae2:transform":
            continue
        data = raw.get(row.get("source", row["id"]))
        if data is None or "circumstance" in data:
            continue
        water = ["fluid:minecraft:water"]
        row["inputs"].append({"raw": water, "alts": water})
        row["machineState"] = "hand"
        row["outputCount"] = data["result"].get("count", 1)


def observed(doc, recipes, records, mobs, tags, ref, evidence, info):
    cost = evidence.get("singularity")
    row = condenser(cost, {x for r in recipes for x in r["outputs"]})
    if row:
        recipes.append(row)
        info["singularity"] = cost


prepare_recipes = water_transforms


def world_rules(state, l0, config):
    import tomllib
    # AE2 19.2.20 MeteoritePlacer.placeChest places a Mysterious Cube.
    # The common config defaults to true in this version.
    jar = l0["mods"].get("ae2", {}).get("jar", "")
    if jar.endswith("appliedenergistics2-19.2.20.jar"):
        path = config / "ae2-common.toml"
        settings = tomllib.loads(path.read_text("utf-8-sig")) if path.exists() else {}
        gen = settings.get("worldGen", {})
        state["meteorite"] = {"presses": gen.get("spawnPressesInMeteorites", True) is True,
                              "flawlessOnly": gen.get("spawnFlawlessOnly", False) is True,
                              "config": "ae2-common.toml" if path.exists() else "19.2.20 默认配置"}


def reshape(type_, raw):
    if type_ == "ae2:storage_cell_disassembly" and raw.get("cell"):
        raw = {"input": raw["cell"], "outputs": raw.get("cell_disassembly_items")}
    return raw


def structure_blocks(data, key, obj, worlds):
    meteorite = data.get('worldLoot', {}).get('meteorite')
    if meteorite and key == 'ae2:meteorite' and obj.get('type') == 'ae2:ae2mtrt':
        for dim in sorted(worlds):
            yield dim, 'ae2:sky_stone_block', key, 'MeteoritePlacer'
            # placeMeteoriteSkyStone runs independently of the press chest.
            if not meteorite.get('flawlessOnly'):
                yield dim, 'ae2:quartz_block', key, 'MeteoritePlacer.getQuartzBudList'
            yield dim, 'ae2:quartz_cluster', key, 'BuddingCertusQuartzBlock.randomTick'
            if meteorite['presses']:
                yield dim, 'ae2:mysterious_cube', key, 'MeteoritePlacer.placeChest · ' + meteorite['config']

        return True
    return False


def mining_notes(block, evidence, conditions):
    notes = []
    if block == 'ae2:quartz_cluster' and 'ae2:meteorite' in evidence:
        notes.append('保留赛特斯石英母岩，留出相邻空间，等待随机刻使晶簇长成')
    if block in ('ae2:mysterious_cube', 'ae2:quartz_cluster') and '@ability/silk_touch' not in conditions:
        notes.append('不使用精准采集')
    return notes
