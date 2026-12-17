"""Read IE structure templates and the pack's literal MMCR builders."""
from recipe_graph.adapters import ACTIVE
from recipe_graph.paths import DATA_DIR, REPO_ROOT
import argparse
from recipe_graph.extensions import module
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
    from recipe_graph.artifacts.archives import mod_archives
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


def catalog(enabled=None):
    result = {}
    if enabled is None:
        enabled = {k: module(k) for k in ("immersiveengineering", "mmcr")}
    for provider in enabled.values():
        if hasattr(provider, "structures"):
            provider.structures(result, CACHE, KUBE, template)
    for key, info in result.items():
        layers = info["layers"]
        info["name"] = NAMES.get(key.split(":")[1], key)
        info["size"] = [len(layers[0][0]), len(layers), len(layers[0])]
        info["parts"] = dict(Counter(x for layer in layers for row in layer for x in row if x))
        info["disabled"] = "minecraft:bedrock" in info["parts"]
        info["uses"] = []
    return result


def attach(recipes, records, enabled=None):
    structures = catalog(enabled)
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
