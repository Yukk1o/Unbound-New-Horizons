"""Attach observed paths only for the verified provider versions."""
from recipe_graph.paths import DATA_DIR
from collections import Counter
import hashlib
import json
from pathlib import Path

DATA = DATA_DIR / "special_sources.json"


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


def attach(folder, doc, recipes, records, mobs, tags=None):
    ref = json.loads(DATA.read_text("utf8"))
    mods = json.loads((folder / "mods.json").read_text("utf8")) if (folder / "mods.json").exists() else {}
    runtime = doc.get("meta", {}).get("source") == "runtime"
    evidence = doc.get("interactions", {}).get("server", {}).get("special", {}) if runtime else ref
    info = {"origin": "本次服务端实测" if runtime else "同版本实测快照",
            "parents": {}, "crafts": [], "unmatched": [], "drops": {}}

    def matches(mod):
        return mods.get(mod, {}).get("jar") == ref["jars"][mod]

    if matches("cyber_ware_port"):
        blueprints(recipes, records)
    if matches("ae2"):
        water_transforms(recipes, records)
    if not evidence or evidence.get("errors"):
        info["unavailable"] = True
        return info
    if matches("cyber_ware_port"):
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
    if matches("ae2"):
        cost = evidence.get("singularity")
        row = condenser(cost, {x for r in recipes for x in r["outputs"]})
        if row:
            recipes.append(row)
            info["singularity"] = cost
    if matches("modernfoundry"):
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
    return info


def inherit_dimensions(evidence, parents):
    for mob, parent in parents.items():
        if parent in evidence:
            evidence[mob] = {**evidence.get(mob, {}), **evidence[parent]}
