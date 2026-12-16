"""Snapshot the Java-only Unbound solidifier table without executing the mod."""
from recipe_graph.paths import DATA_DIR
import json
from pathlib import Path
import re
import subprocess

SNAPSHOT = DATA_DIR / "solidifier.json"
CLASS = "me.moltea.unbound.block.machine.FluidSolidifierBlockEntity"


def extract(jar):
    text = subprocess.check_output(["javap", "-c", "-p", "-classpath", str(jar), CLASS],
                                   encoding="utf8", errors="replace")
    rows = []
    for block in text.split("static {};")[-1].split("$Kind.")[1:]:
        if '$Solidify."<init>"' not in block:
            raise ValueError("无法识别固化机初始化代码")
        block = block.split('$Solidify."<init>"')[0]
        kind = block.split(":", 1)[0]
        strings = re.findall(r"// String(?: ([^\r\n]*))?", block)
        numbers = [int(a or b) for a, b in re.findall(r"iconst_(\d)|[bs]ipush\s+(\d+)", block)]
        if kind not in ("FLUID", "CHEMICAL") or len(strings) != 3 or len(numbers) != 4:
            raise ValueError("固化机配方结构已变更")
        material, mold, output = strings
        count, amount, duration, power = numbers
        rows.append(dict(kind=kind.lower(), material=material, mold=mold, output=output,
                         count=count, amount=amount, duration=duration, power=power))
    if not rows:
        raise ValueError("未找到固化机配方")
    return {"jar": jar.name, "rows": rows}


def supplement(folder):
    path = folder / "mods.json"
    jar = json.loads(path.read_text("utf8")).get("unbound", {}).get("jar") if path.exists() else None
    snapshot = json.loads(SNAPSHOT.read_text("utf8"))
    if not jar or Path(jar).name != snapshot["jar"]:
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


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jar", type=Path)
    args = parser.parse_args()
    from recipe_graph.adapters import ACTIVE
    if not ACTIVE.solidifier:
        parser.error("当前适配器不支持固化机快照")
    SNAPSHOT.write_text(json.dumps(extract(args.jar), indent=2), encoding="utf8")
