"""Outputs of the Java-only solidifier for the pinned Unbound JAR."""
import json

from recipe_graph.paths import DATA_DIR

from .extensions.unbound import SHA_023


def supplement(folder):
    path = folder / "mods.json"
    mod = json.loads(path.read_text("utf8")).get("unbound", {}) if path.exists() else {}
    snapshot = json.loads((DATA_DIR / "solidifier.json").read_text("utf8"))
    if mod.get("jar") != snapshot["jar"] or mod.get("sha256") != SHA_023:
        return [], "未匹配 Unbound 版本，跳过固化机快照"
    recipes = []
    for row in snapshot["rows"]:
        material = ("fluid:" if row["kind"] == "fluid" else "chem:") + row["material"]
        inputs = [{"alts": [material], "raw": [material], "count": row["amount"],
                   "unit": "mB" if row["kind"] == "fluid" else None}]
        if row["mold"]:
            inputs.append({"alts": [row["mold"]], "raw": [row["mold"]], "count": 1, "tool": True})
        machine = "unbound:fluid_solidifier"
        inputs.append({"alts": [machine], "raw": [machine], "machine": True})
        recipes.append({"id": "@java/solidifier/" + row["output"], "type": "unbound:fluid_solidifying",
                        "outputs": [row["output"]], "inputs": inputs, "ok": True, "machineState": "machine",
                        "outputCount": row["count"], "source": snapshot["jar"]})
    return recipes, snapshot["jar"]
