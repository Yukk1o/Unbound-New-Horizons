def describe(out):
    out.name("recipe_graph:cyber_wither", "召唤并击败改造凋灵", "Summon and defeat the Cyber Wither")
    out.name("recipe_graph:cyber_scan", "义体扫描", "Cyberware scan")
    out.process("recipe_graph:cyber_wither", note=(
        "非和平难度下，按配方所示数量放置基座和骷髅头。实测可能掉落，未评估战斗能力。",
        "On a non-Peaceful difficulty, place the base blocks and skulls shown. Drops are possible. Combat readiness was not assessed."))
    out.process("recipe_graph:cyber_scan", note=(
        "扫描仪需要对应义体和纸，生成蓝图的概率见产出。",
        "Scan the matching implant with paper. The output shows the blueprint chance."))
    out.process("cyber_ware_port:engineering", note=(
        "在义体工作台拆解，按配方概率获得对应义体的蓝图。",
        "Disassemble at the Cyberware Workbench for a chance to receive the corresponding blueprint."))
    out.process("cyber_ware_port:assembly", note=(
        "装配需要与目标义体匹配的蓝图。", "Assembly requires a blueprint for the target implant."))
    for key, item in out.matching("@blueprint/"):
        out.name(key, [out.ref(item), "蓝图"], [out.ref(item), " blueprint"])
    if drops := out.special.get("bossDrops"):
        out.fact(f"改造凋灵 · 召唤后可能掉落 {len(drops)} 种物品",
                 f"Cyber Wither · {len(drops)} possible drops after summoning", section="special")


def cyber_sources(recipes, items, tags):
    """A summoned boss is never a free mob source. Each row is one possible drop."""
    skull = "cyber_ware_port:cyber_wither_skeleton_skull"
    bases = sorted(set(tags.get("block", {}).get("minecraft:wither_summon_base_blocks", [])))
    targets = {r["outputs"][0] for r in recipes if r["type"] == "cyber_ware_port:assembly" and len(r["outputs"]) == 1}
    if bases:
        for item in sorted(set(items)):
            recipes.append({"id": "@cyber_wither/" + item, "type": "recipe_graph:cyber_wither",
                            "machineState": "hand", "ok": True, "outputs": [item],
                            "inputs": [{"raw": [skull], "alts": [skull], "count": 3},
                                       {"raw": ["#block:minecraft:wither_summon_base_blocks"],
                                        "alts": bases, "count": 4}]})
    # ScannerBlockEntity.hasRecipe needs paper and an existing implant.
    scanner = ["cyber_ware_port:scanner"]
    for item in sorted(targets.intersection(tags.get("item", {}).get("cyber_ware_port:cyberware", []))):
        output = "@blueprint/" + item
        recipes.append({"id": "@scan/" + item, "type": "recipe_graph:cyber_scan", "ok": True,
                        "outputs": [output], "outputChances": {output: .5},
                        "inputs": [{"raw": [item], "alts": [item]},
                                   {"raw": ["minecraft:paper"], "alts": ["minecraft:paper"]},
                                   {"raw": scanner, "alts": scanner, "machine": True}]})


def blueprints(recipes, records):
    # CyberwareWorkbenchBlockEntity.getActiveAssemblyRecipe compares the target
    # carried by the blueprint. An unrelated blueprint never unlocks assembly.
    raw = {r["id"]: r["json"] for r in records if r["type"] == "cyber_ware_port:engineering"}
    for row in recipes:
        if row["type"] == "cyber_ware_port:assembly" and len(row["outputs"]) == 1:
            ids = ["@blueprint/" + row["outputs"][0]]
            row["inputs"].append({"raw": ids, "alts": ids})
        if row["type"] == "cyber_ware_port:engineering":
            data = raw.get(row.get("source", row["id"]), {})
            target = data.get("input", {}).get("item")
            chance = data.get("blueprint_chance", 0)
            if target and 0 < chance <= 1:
                token = "@blueprint/" + target
                row["outputs"].append(token)
                row.setdefault("outputChances", {})[token] = chance


def observed(doc, recipes, records, mobs, tags, ref, evidence, info):
    boss = evidence.get("drops", {}).get("cyber_ware_port:cyber_wither", [])
    cyber_sources(recipes, boss, tags or doc.get("tags", {}))
    info["bossDrops"] = sorted(set(boss))
    for mob, items in evidence.get("drops", {}).items():
        if mob not in ref["parents"] or not items:
            continue
        info["parents"][mob] = ref["parents"][mob]
        info["drops"][mob] = len(set(items))
        for item in sorted(set(items)):
            if mob not in mobs.setdefault(item, []):
                mobs[item].append(mob)


prepare_recipes = blueprints


def finish_recipe(row, raw, parse_slot):
    if row["type"] == "cyber_ware_port:engineering":
        row["outputChances"] = {
            entry["stack"]["id"]: entry["chance"] for entry in raw.get("outputs", [])
            if isinstance(entry, dict) and isinstance(entry.get("stack"), dict)
            and isinstance(entry["stack"].get("id"), str) and isinstance(entry.get("chance"), (float, int))
        }


def codec(kind, body):
    if kind == 'cyber_ware_port:assembly' and isinstance(body.get('inputs'), list):
        body['inputs'] = [{'count': 1, **v} if isinstance(v, dict) and 'ingredient' in v else v
                          for v in body['inputs']]
