"""Read IE structure templates and the pack's literal MMCR builders."""
from recipe_graph.adapters import ACTIVE
from recipe_graph.paths import DATA_DIR, REPO_ROOT
import argparse
import ast
from collections import Counter
import gzip
import io
import json
from pathlib import Path
import re
import struct

CACHE = DATA_DIR / "structures.json"
KUBE = REPO_ROOT / "kubejs"
BUILD = "recipe_graph:build"


def read_nbt(raw):
    stream = io.BytesIO(gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw)

    def num(fmt):
        return struct.unpack(">" + fmt, stream.read(struct.calcsize(">" + fmt)))[0]

    def string():
        return stream.read(num("H")).decode("utf8", "replace")

    def read(kind):
        if 1 <= kind <= 6:
            return num("bhiqfd"[kind - 1])
        if kind == 8:
            return string()
        if kind == 10:
            obj = {}
            while child := num("B"):
                key = string()
                obj[key] = read(child)
            return obj
        if kind in (7, 9, 11, 12):
            child = num("B") if kind == 9 else {7: 1, 11: 3, 12: 4}[kind]
            return [read(child) for _ in range(num("i"))]
        raise ValueError(f"未知 NBT 类型 {kind}")

    if num("B") != 10:
        raise ValueError("结构根节点应为 Compound")
    string()
    return read(10)


def template(raw):
    root = read_nbt(raw)
    w, h, d = root["size"]
    layers = [[[None] * w for _ in range(d)] for _ in range(h)]
    for block in root["blocks"]:
        x, y, z = block["pos"]
        state = root["palette"][block["state"]]
        name = state["Name"]
        if name not in ("minecraft:air", "minecraft:structure_void"):
            layers[y][z][x] = name
    return layers


def main():
    from recipe_graph.collection.collect import mod_archives
    parser = argparse.ArgumentParser()
    parser.add_argument("--mods", required=True)
    args = parser.parse_args()
    templates = {}
    for jar in mod_archives(args.mods):
        for name in jar.namelist():
            if name.startswith("data/immersiveengineering/structure/multiblocks/") and name.endswith(".nbt"):
                templates[Path(name).stem] = template(jar.read(name))
    if not templates:
        raise ValueError("没有找到沉浸工程多方块结构")
    CACHE.write_text(json.dumps(templates, sort_keys=True, separators=(",", ":")), encoding="utf8")



NAMES = dict(zip(
    "alloy_smelter arcfurnace assembler auto_workbench blast_furnace bottling_machine bucket_wheel chunk_loader coke_oven crusher diesel_generator excavator excavator_full fermenter improved_blast_furnace lightning_rod metal_press mixer radio_tower refinery sawmill sheetmetal_tank shelf silo squeezer assembly_foundry thermal_generator vacuum_freezer void_miner".split(),
    "合金窑 电弧炉 装配机 自动工作台 高炉 灌装机 斗轮 区块加载器 焦炉 粉碎机 柴油发电机 采掘机 完整采掘机 发酵机 改良高炉 避雷针 金属冲压机 混合机 无线电塔 精炼厂 锯木机 储罐 置物架 筒仓 榨油机 巨构装配厂 流体反应发电机 真空冷冻机 虚空矿机".split(), strict=True))
PORTS = {"ItemInput": "item_input_bus", "ItemOutput": "item_output_bus",
         "EnergyInput": "energy_input_hatch", "EnergyOutput": "energy_output_hatch",
         "FluidInput": "fluid_input_hatch", "FluidOutput": "fluid_output_hatch"}


def mmcr(text):
    text = re.sub(r"//[^\n]*|/\*.*?\*/", "", text, flags=re.S)
    for key, body in re.findall(r"""event\.createStructure\(['"]([^'"]+)['"]\)(.*?)\.build\(\)""", text, re.S):
        slices = [ast.literal_eval(a) for a in re.findall(r"\.pattern\((\[.*?\])\)", body, re.S)]
        height, width = len(slices[0]), len(slices[0][0])
        if any(len(rows) != height or any(len(row) != width for row in rows) for rows in slices):
            raise ValueError("结构切片尺寸不一致 " + key)
        controller = re.search(r"""\.controller\(['"](.)['"]\)""", body)[1]
        blocks = {" ": None, controller: "mmcr:" + key.split(":")[1] + "_controller"}
        flexible = {}
        for symbol, expr in re.findall(r"""\.set\(['"](.)['"],(.*?)(?=\s*\.(?:set|modifier|controller)\()""", body, re.S):
            blocks[symbol] = re.search(r"""api.block\(['"]([^'"]+)['"]\)""", expr)[1]
            flexible[symbol] = {PORTS[p] for p in re.findall(r"api.anyOf(\w+)\(", expr)}
        limits = re.search(r"api.portRequirements\(\{(.*?)\}", body, re.S)[1]
        ports = {}
        for port, value in re.findall(r"(\w+):\s*(\[[^\]]+\]|\d+)", limits):
            n = ast.literal_eval(value)
            ports[port] = n if isinstance(n, list) else [n, None]
        layers = [[[blocks[ch] for ch in rows[y]] for rows in slices] for y in range(height)]
        # Pick a concrete layout with minimum ports, preferring the outer casing.
        positions = [(ch, y, z, x) for z, rows in enumerate(slices) for y, row in enumerate(rows)
                     for x, ch in enumerate(row) if flexible.get(ch)]
        positions.sort(key=lambda p: p[0] == "K")
        for port, (minimum, _) in ports.items():
            for _ in range(minimum):
                pos = next((p for p in positions if port in flexible[p[0]]), None)
                if not pos:
                    raise ValueError(f"{key} 缺少可放置 {port} 的位置")
                positions.remove(pos)
                _, y, z, x = pos
                layers[y][z][x] = "@port/" + port
        yield key, layers, ports


def catalog():
    result = {}
    templates = json.loads(CACHE.read_text("utf8"))
    overrides = KUBE / "data/immersiveengineering/structure/multiblocks"
    for name, layers in templates.items():
        file = overrides / (name + ".nbt")
        if file.exists():
            layers = template(file.read_bytes())
        result["immersiveengineering:" + name] = {
            "layers": layers, "source": "KubeJS NBT" if file.exists() else "IE NBT",
            "tools": ["immersiveengineering:hammer"]}
    for file in sorted((KUBE / "server_scripts").glob("*.js")):
        for key, layers, ports in mmcr(file.read_text("utf8")):
            result[key] = {"layers": layers, "source": file.name, "ports": ports, "tools": []}
    for key, info in result.items():
        layers = info["layers"]
        info["name"] = NAMES.get(key.split(":")[1], key)
        info["size"] = [len(layers[0][0]), len(layers), len(layers[0])]
        info["parts"] = dict(Counter(x for layer in layers for row in layer for x in row if x))
        info["disabled"] = "minecraft:bedrock" in info["parts"]
        info["uses"] = []
    return result


def attach(recipes, records):
    structures = catalog()
    items = {x for r in recipes for x in r["outputs"]}
    pools = {r["id"]: r["json"].get("recipe_pool") for r in records if r.get("type") == "mmcr:machine_recipe"}
    fluid_inputs = {r["id"] for r in records if r["id"] in pools
                    and any(s.get("type") == "minecraft:fluid" and s.get("io", "input") == "input"
                            for s in r["json"].get("requirements", []))}

    def candidates(port):
        return sorted(x for x in items if x.startswith(("mmcr:" + port, "mmcr:extended_" + port)))

    unsupported = Counter()
    for r in recipes:
        key = pools.get(r["id"], r["type"])
        if key == "immersiveengineering:arc_furnace":
            key = "immersiveengineering:arcfurnace"
        if key not in structures:
            if r["id"] in pools:
                unsupported[str(key)] += 1
            continue
        keys = [key]
        if key == "immersiveengineering:blast_furnace":
            keys.append("immersiveengineering:improved_blast_furnace")
        alts = ["@built/" + k for k in keys if k in structures]
        for k in keys:
            if k in structures:
                structures[k]["uses"].append(r["id"])
        r["inputs"].append({"raw": alts, "alts": alts, "machine": True})
        r["structure"] = key
        if key in ACTIVE.fluid_ports and r["id"] in fluid_inputs:
            r["inputs"].append({"raw": ["@port/fluid_input_hatch"], "alts": candidates("fluid_input_hatch"),
                                "count": 1, "machine": True})
            structures[key].setdefault("fluidInputRecipes", []).append(r["id"])
    for key, info in structures.items():
        slots = []
        for item, n in info["parts"].items():
            choices = [item]
            if item.startswith("@port/"):
                port = item[6:]
                choices = candidates(port)
            if item == "minecraft:bedrock":
                choices = []
            slots.append({"raw": [item], "alts": choices, "count": n})
        slots.extend({"raw": [x], "alts": [x], "count": 1, "tool": True} for x in info["tools"])
        rid = "@build/" + key
        recipes.append({"id": rid, "source": rid, "type": BUILD, "inputs": slots,
                        "outputs": ["@built/" + key], "ok": True})
    return {"structures": structures, "unmappedPools": dict(unsupported)}


if __name__ == "__main__":
    main()
