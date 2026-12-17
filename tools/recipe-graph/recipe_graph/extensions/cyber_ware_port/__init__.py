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
