"""Attach observed paths only for the verified provider versions."""
from collections import Counter
import hashlib
import json
from pathlib import Path

DATA = Path(__file__).with_name("data") / "special_sources.json"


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


def attach(folder, doc, recipes, records, mobs):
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
    if not evidence or evidence.get("errors"):
        info["unavailable"] = True
        return info
    if matches("cyber_ware_port"):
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
            tags = doc["tags"]["item"]
            if any(isinstance(part := raw["key"].get(symbol), dict) and
                   "tag" in part and item not in tags.get(part["tag"], [])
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
