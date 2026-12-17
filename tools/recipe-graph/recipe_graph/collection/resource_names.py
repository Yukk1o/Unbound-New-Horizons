"""Build a portable name catalog. KubeJS overrides are re-read at HTML export."""
from recipe_graph.paths import DATA_DIR, REPO_ROOT, SETTINGS
import argparse
import gzip
import json
import re
import zipfile
from pathlib import Path

from recipe_graph.artifacts.archives import mod_archives

SNAPSHOT = DATA_DIR / "names.json.gz"
LANG = ("zh_cn", "en_us")
FILE = re.compile(r"(?:^|/)assets/[^/]+/lang/(zh_cn|en_us)\.json$")
PREFIX = ("item", "block", "fluid", "fluid_type", "chemical", "gas", "entity",
          "material", "modifier", "allele.forestry.bee_species", "allele.forestry.tree_species",
          "allele.forestry.butterfly_species", "tag.item", "tag.fluid", "tag.block", "tag.entity_type")


def merge(table, raw):
    for key, value in json.loads(raw.decode("utf-8-sig")).items():
        if not isinstance(value, str) or not value.strip() or len(value) > 96:
            continue
        if not key.startswith(tuple(p + "." for p in PREFIX)):
            continue
        if key.endswith((".desc", ".description", ".tooltip", ".flavor")):
            continue
        table[key] = re.sub("§.", "", value).strip()


def read_jar(names, jar, root=""):
    for n in sorted(jar.namelist()):
        m = FILE.search(n)
        if m and n.startswith(root + "assets/"):
            merge(names[m[1]], jar.read(n))


def snapshot(pack, client, index):
    names = {lang: {} for lang in LANG}
    with zipfile.ZipFile(client) as jar:
        read_jar(names, jar)
    assets = json.loads(index.read_text(encoding="utf8"))["objects"]
    digest = assets["minecraft/lang/zh_cn.json"]["hash"]
    merge(names["zh_cn"], (index.parents[1] / "objects" / digest[:2] / digest).read_bytes())
    for jar in mod_archives(pack):
        read_jar(names, jar)
    if pack.is_file():
        with zipfile.ZipFile(pack) as jar:
            read_jar(names, jar, "overrides/kubejs/")
    return names


def catalog(path=SNAPSHOT, assets=REPO_ROOT / "kubejs/assets"):
    if SETTINGS.get("input") == "datapacks" and not path.exists():
        names = {lang: {} for lang in LANG}
    else:
        with gzip.open(path, "rt", encoding="utf8") as f:
            names = json.load(f)
    for lang in LANG:
        for file in sorted(assets.glob("*/lang/" + lang + ".json")):
            merge(names[lang], file.read_bytes())
    return names


def translate(table, rid, entity=False):
    if ":" not in rid:
        return None
    ns, key = rid.split(":", 1)
    if rid.startswith("#"):
        kind, _, body = rid[1:].partition(":")
        if ":" not in body:
            kind, body = "item", rid[1:]
        return table.get("tag." + kind + "." + body.replace(":", ".").replace("/", "."))
    if entity:
        return table.get("entity." + ns + "." + key)
    for prefix in PREFIX:
        if prefix.startswith("allele.forestry."):
            if ns == "forestry" and (value := table.get(prefix + "." + key)):
                return value
            continue
        if prefix.startswith("tag."):
            continue
        value = table.get(prefix + "." + ns + "." + key.replace("/", "."))
        if value and not re.search(r"%(\d+\$)?s", value):
            return value
    if ns == "enderio" and key.startswith("fluid_") and key.endswith("_still"):
        return translate(table, ns + ":" + key[6:-6])
    if key.startswith("flowing_"):
        return translate(table, ns + ":" + key[8:])
    return None


TREE = {"beech": "山毛榉", "coconut": "椰子", "dogwood": "山茱萸", "elm": "榆",
        "feijoa": "费约果", "fir": "冷杉", "ginkgo": "银杏", "jacaranda": "蓝花楹",
        "kauri": "贝壳杉", "macrocarpa": "大果柏", "olive": "橄榄", "orange": "橙",
        "palm": "棕榈", "pear": "梨", "pewen": "智利南洋杉"}

WOOD = {"planks": "木板", "door": "木门", "trapdoor": "木活板门", "log": "原木",
        "wood": "木", "fence": "木栅栏", "fence_gate": "木栅栏门", "slab": "木台阶",
        "stairs": "木楼梯", "sign": "木告示牌", "hanging_sign": "木悬挂式告示牌",
        "chest_boat": "木运输船", "boat": "木船", "button": "木按钮", "pressure_plate": "木压力板",
        "decorative_leaves": "装饰树叶", "default_leaves": "树叶", "default_leaves_fruit": "挂果树叶"}


def variant(table, rid, lang):
    # Keep variant codes when the pack has no separate name for each glass filter.
    glass = re.fullmatch(r"enderio:(clear_glass|fused_quartz)_([de]?)(n?[amp])(_.*)?", rid)
    if glass:
        base, tint, code, color = glass.groups()
        key = "block.enderio." + base + ("_" + tint if tint else "") + (color or "")
        if key in table:
            return table[key] + " [" + code.upper() + "]"
    if lang == "zh_cn" and rid.startswith("forestry:"):
        for suffix, title in WOOD.items():
            if not rid.endswith("_" + suffix):
                continue
            tree = rid[9:-(len(suffix) + 1)]
            stripped = tree.endswith("_stripped")
            tree = tree.removesuffix("_stripped")
            fire = tree.endswith("_fireproof")
            tree = tree.removesuffix("_fireproof")
            name = table.get("allele.forestry.tree_species." + tree) or TREE.get(tree)
            if name:
                return ("抗燃" if fire else "") + ("去皮" if stripped else "") + name + title
    return None


def lookup(names, resources, entities=()):
    result = {}
    file = DATA_DIR / "zh_cn_fallback.json"
    fallback = json.loads(file.read_text(encoding="utf8")) if file.is_file() else {}
    for lang, table in names.items():
        rows = {x: name for x in sorted(resources) if (name := translate(table, x) or variant(table, x, lang))}
        if lang == "zh_cn":
            for x in resources:
                if x in fallback:
                    rows.setdefault(x, fallback[x])
        for x in resources:
            if x.startswith(("fluid:", "chem:")):
                kind, rid = x.split(":", 1)
                suffix = {"fluid": "流体", "chem": "化学品"}[kind] if lang == "zh_cn" else kind
                name = table.get(("chemical" if kind == "chem" else kind) + "." + rid.replace(":", "."))
                name = name or translate(table, rid) or (fallback.get(rid) if lang == "zh_cn" else None)
                rows[x] = (name or rid) + " · " + suffix
        for x in sorted(entities):
            if name := translate(table, x, True):
                rows["@" + x] = name
        result[lang] = rows
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--mods", type=Path, required=True)
    p.add_argument("--client", type=Path, required=True)
    p.add_argument("--index", type=Path, required=True)
    args = p.parse_args()
    names = snapshot(args.mods, args.client, args.index)
    raw = json.dumps(names, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    SNAPSHOT.write_bytes(gzip.compress(raw, mtime=0))
    print({lang: len(rows) for lang, rows in names.items()})


if __name__ == "__main__":
    main()
