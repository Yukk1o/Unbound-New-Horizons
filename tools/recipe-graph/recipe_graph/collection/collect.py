#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unbound 配方静态分层采集器（S1）

分层（低 -> 高，高优先级覆盖低优先级）：
  L0  mod jar 数据包    data/<ns>/recipe/**.json + data/<ns>/tags/{item,fluid}/**
  L1  kubejs/data       data/<ns>/recipe/**.json + data/<ns>/tags/{item,fluid}/**（同 id 覆盖 L0）
  L2  kubejs 脚本       用 Node 沙箱执行 startup(global) + server 脚本，按 KubeJS 7 语义
                        应用 event.remove / custom / shaped / shapeless / cooking /
                        replaceInput / forEachRecipe 与 ServerEvents.tags

用法：
  # 本地：从 mods 目录或整合包 zip 建 L0，并顺便导出 L0 快照（供 CI 复用）
  python tools/recipe-graph/ci.py run collect --mods <mods目录或整合包.zip> --write-l0 tools/recipe-graph/data/l0_jar_corpus.json.gz
  # CI / 日常：直接读已提交的 L0 快照 + 仓库 kubejs/
  python tools/recipe-graph/ci.py run collect

产物（--out 目录，默认 tools/recipe-graph/out/）：
  original_recipes.json   L0+L1 合并后的原始配方集
  tags_static.json        L0+L1 合并并展开后的标签表 {item:{tag:[ids]}, fluid:{...}}
  mods.json               modId -> {id, jar}
  effective_recipes.json  L2 之后的最终生效配方集 {id: {type, json, layer, file?, jar?, auto_id?}}
  removed.json            被删除 / 被 replaceInput 修改的配方明细
  tags_final.json         叠加脚本标签操作后的最终标签表
  harness_result.json     沙箱日志 / 错误 / 统计
  collect_report.md/.json 采集报告
"""
from recipe_graph.paths import DATA_DIR, OUT_DIR, REPO_ROOT, TOOL_DIR
import argparse
from recipe_graph.sources.source_rules import part_ids
import gzip
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import time
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

DEFAULT_OUT = OUT_DIR
DEFAULT_L0 = DATA_DIR / "l0_jar_corpus.json.gz"
DEFAULT_KUBEJS = REPO_ROOT / "kubejs"

RECIPE_RE = re.compile(r"^data/([^/]+)/recipe/(.+)\.json$")
LEGACY_RECIPE_RE = re.compile(r"^data/([^/]+)/recipes/(.+)\.json$")
TAG_RE = re.compile(r"^data/([^/]+)/tags/(item|items|fluid|fluids)/(.+)\.json$")
CHEM_TAG_RE = re.compile(r"^data/([^/]+)/tags/(?:mekanism/chemical|chemical)/(.+)\.json$")
# kubejs/data 下（相对 data/ 目录）
DATA_RECIPE_RE = re.compile(r"^([^/]+)/recipe/(.+)\.json$")
DATA_LEGACY_RECIPE_RE = re.compile(r"^([^/]+)/recipes/(.+)\.json$")
DATA_TAG_RE = re.compile(r"^([^/]+)/tags/(item|items|fluid|fluids)/(.+)\.json$")
DATA_CHEM_TAG_RE = re.compile(r"^([^/]+)/tags/(?:mekanism/chemical|chemical)/(.+)\.json$")
VANILLA_TAGS_FILE = DATA_DIR / "vanilla_tags.json"
LOOT_RE = re.compile(r"^data/([^/]+)/loot_tables?/(.+)\.json$")
DATA_LOOT_RE = re.compile(r"^([^/]+)/loot_tables?/(.+)\.json$")
# 只收实体战利品表（mob drops），块/箱子等不纳入 L0 快照
ENTITY_LOOT_PREFIXES = ("entities/", "entity/")
VANILLA_MOB_DROPS_FILE = DATA_DIR / "vanilla_mob_drops.json"
MOD_ID_RE = re.compile(r"""(?m)^\s*modId\s*=\s*["']([^"']+)["']""")
GLOBAL_DEF_RE = re.compile(r"global\.[A-Za-z_$][\w$]*\s*=")


def declared_mods(text):
    """只读 [[mods]]，避免把 [[dependencies.*]] 中的可选依赖当成已安装。"""
    import tomllib
    try:
        entries = tomllib.loads(text.lstrip("\ufeff")).get("mods", [])
    except tomllib.TOMLDecodeError:
        # 部分模组使用非标准 TOML，回退时仍限定在声明段。
        for section in re.split(r"(?m)^\s*(?=\[)", text):
            if re.match(r"\[\[\s*mods\s*\]\]", section):
                yield from MOD_ID_RE.findall(section)
        return
    for entry in entries:
        if isinstance(entry, dict) and isinstance(entry.get("modId"), str):
            yield entry["modId"]


def mod_fingerprint(mods):
    jars = sorted((name, meta.get("jar")) for name, meta in mods.items())
    return hashlib.sha256(json.dumps(jars).encode()).hexdigest()


def registry_facts(mods):
    # Negative evidence only for these observed IDs and exact mod/JAR manifests.
    ref = json.loads((DATA_DIR / "registry_facts.json").read_text("utf8"))
    if mod_fingerprint(mods) not in ref["manifests"]:
        return set(), {}
    generated = defaultdict(list)
    for item in ref["woodItems"]:
        name = item.split(":")[1].split("/")[-1]
        tag = "way_signs" if name.startswith("way_sign_") else "cannon_boats"
        generated["supplementaries:" + tag].append(item)
    return set(ref["items"]), {"item": generated}


def mark_missing_outputs(records, absent):
    # Toaster holders can survive registration even with a missing integration item.
    for record in records.values():
        if record.get("type") != "cookingforblockheads:toaster":
            continue
        result = record["json"].get("result")
        item = result.get("item") if isinstance(result, dict) else None
        if isinstance(item, str) and item in absent:
            record["missingOutput"] = item


def missing_mods(recipe, installed, absent=()):
    conditions = recipe.get("neoforge:conditions", [])
    if not isinstance(conditions, list):
        return []
    if 'productivebees' not in installed and any(
            isinstance(c, dict) and c.get('type') == 'productivebees:bee_exists' for c in conditions):
        return ['productivebees']
    missing = set()
    for condition in conditions:
        if not isinstance(condition, dict):
            continue
        kind = condition.get("type")
        if kind in ("neoforge:mod_loaded", "mekanism:mod_version_loaded"):
            # 仅判定缺少模组，已安装的版本约束交给服务端。
            mod = condition.get("modid")
        elif kind == "neoforge:item_exists":
            item = condition.get("item")
            if not isinstance(item, str) or ":" not in item:
                continue
            if item in absent:
                missing.add(item)
                continue
            mod = item.partition(":")[0]
            if mod in ("minecraft", "kubejs"):
                continue
        else:
            continue
        if isinstance(mod, str) and mod and mod not in installed:
            missing.add(mod)
    return sorted(missing)


def log(msg):
    print(msg, flush=True)


def norm_tag_kind(k):
    return "item" if k in ("item", "items") else "fluid"


def apply_tag_spec(table, tid, spec):
    """把一份标签 JSON（{values, replace, remove}）合并进 table[tag] 列表（同标签多来源取并集，replace 清空重来）。"""
    cur = table.setdefault(tid, [])
    # Keep operations until nested tags have been expanded, including across layers.
    if spec.get("replace"):
        cur[:] = [{"replace": True}]
    cur.extend(spec.get("values", []))
    cur.extend({"remove": v} for v in spec.get("remove", []))


def parse_tag_json(data, installed=None):
    if not isinstance(data, dict):
        return None
    vals = data.get("values")
    entries = []
    if isinstance(vals, list):
        for e in vals:
            if isinstance(e, str):
                entries.append(e)
            elif isinstance(e, dict) and isinstance(e.get("id"), str):
                value = e["id"]
                if (installed is not None and e.get("required") is False and not value.startswith("#")
                        and ":" in value and value.partition(":")[0] not in installed):
                    continue
                entries.append(value)
    rem = [e for e in (data.get("remove") or []) if isinstance(e, str)]
    return {"values": entries, "replace": bool(data.get("replace", False)), "remove": rem}


def load_json_text(text):
    if text.startswith("\ufeff"):
        text = text[1:]
    return json.loads(text)


# ------------------------------------------------------------------
# L0：mod jar 扫描
# ------------------------------------------------------------------

class JarEntry:
    """一个 mod jar 的名字与打开方式（目录或整合包 zip 均可）。"""

    def __init__(self, name, opener):
        self.name = name
        self.opener = opener


def iter_mod_jars(mods_arg):
    p = Path(mods_arg)
    if p.is_dir():
        for jar in sorted(p.glob("*.jar"), key=lambda f: (f.name.casefold(), f.name)):
            yield JarEntry(jar.name, (lambda path=jar: zipfile.ZipFile(path)))
        return
    if p.is_file() and zipfile.is_zipfile(p):
        outer = zipfile.ZipFile(p)
        names = [n for n in outer.namelist() if n.lower().endswith(".jar") and ("/mods/" in n or n.startswith("mods/"))]
        for n in sorted(names, key=lambda path: (path.rsplit("/", 1)[-1].casefold(), path)):
            def opener(name=n):
                return zipfile.ZipFile(io.BytesIO(outer.read(name)))
            yield JarEntry(n.split("/")[-1], opener)
        return
    raise SystemExit(f"找不到 mods 目录或整合包 zip: {mods_arg}")


VANILLA_RECIPES = DATA_DIR / "vanilla_recipes.json.gz"


def vanilla_recipes(client=None):
    if client:
        with zipfile.ZipFile(client) as jar:
            version = json.loads(jar.read("version.json"))["id"]
            if version != "1.21.1":
                raise ValueError(f"需要 Minecraft 1.21.1，收到 {version}")
            records = {"minecraft:" + match[2]: json.loads(jar.read(name))
                       for name in sorted(jar.namelist())
                       if (match := RECIPE_RE.fullmatch(name)) and match[1] == "minecraft"}
    else:
        with gzip.open(VANILLA_RECIPES, "rt", encoding="utf8") as f:
            records = json.load(f)
    if not {"minecraft:crafting_table", "minecraft:furnace", "minecraft:oak_planks"} <= records.keys():
        raise ValueError("原版配方底表不完整")
    return {rid: {"type": recipe["type"], "json": recipe, "layer": "vanilla"}
            for rid, recipe in records.items()}


NEOFORGE_RECIPES = DATA_DIR / "neoforge_recipes.json.gz"


def neoforge_recipes(archive=None):
    if archive:
        with zipfile.ZipFile(archive) as jar:
            records = {"minecraft:" + m[2]: json.loads(jar.read(path))
                       for path in sorted(jar.namelist())
                       if (m := RECIPE_RE.fullmatch(path)) and m[1] == "minecraft"}
    else:
        records = json.loads(gzip.decompress(NEOFORGE_RECIPES.read_bytes()))
    if "minecraft:stone_axe" not in records:
        raise ValueError("NeoForge 原版覆盖配方缺失")
    return {rid: {"type": raw["type"], "json": raw, "layer": "neoforge"}
            for rid, raw in records.items()}


def normalize_shaped(raw):
    """The crafting codec accepts single-element choices and implicit minecraft: IDs."""
    if raw.get("type") != "minecraft:crafting_shaped" or not isinstance(raw.get("key"), dict):
        return raw
    key = {}
    for symbol, value in raw["key"].items():
        if isinstance(value, list) and len(value) == 1:
            value = value[0]
        if isinstance(value, dict) and set(value) == {"item"} and isinstance(value["item"], str) and ":" not in value["item"]:
            value = {"item": "minecraft:" + value["item"]}
        key[symbol] = value
    return {**raw, "key": key}


def wood_variants(recipes, mods):
    """Supplementaries 4.1.4 + Moonlight 3.8.3, before KubeJS removal and overrides."""
    jar = mods.get("supplementaries", {}).get("jar", "")
    if not jar.endswith("supplementaries-1.21.1-4.1.4-neoforge.jar") or not mods.get("moonlight", {}).get(
            "jar", "").endswith("moonlight-1.21.1-3.8.3-neoforge.jar"):
        return {}
    items = {result["id"] for row in recipes.values()
             if isinstance(result := row["json"].get("result"), dict) and isinstance(result.get("id"), str)}
    # Wormwood uses a boat item but Moonlight registers its cannon variant as a raft.
    woods = {item[:-5] for item in items if item.endswith("_sign") and item[:-5] + "_planks" in items}
    if "dungeonsdelight:wormwood_boat" in items:
        woods.add("dungeonsdelight:wormwood")
    extra = {}
    for family, part in (("way_sign", "sign"), ("cannon_boat", "boat")):
        source = "supplementaries:" + family + "_oak"
        template = recipes.get(source)
        if not template or template["type"] != "minecraft:crafting_shapeless":
            continue
        raw = template["json"]
        for wood in sorted(woods):
            component = "raft" if wood == "minecraft:bamboo" and part == "boat" else part
            if wood == "minecraft:oak" or wood + "_" + component not in items:
                continue
            ns, _, name = wood.partition(":")
            raft = part == "boat" and wood in ("minecraft:bamboo", "dungeonsdelight:wormwood")
            path = ("cannon_raft" if raft else family) + "_" + name
            rid = "supplementaries:" + path
            if wood == "minecraft:dark_oak":
                rid += "/minecraft/dark_oak"
            if not name or (rid in recipes and rid != "supplementaries:cannon_raft_bamboo"):
                continue
            # Recipe IDs omit the namespace of the wood. Later namespaces win collisions.
            result = "supplementaries:" + ("" if ns == "minecraft" else ns + "/") + path
            ingredients = [{"type": "moonlight:block_type_swap", "block_type": "minecraft:wood_type",
                            "from": "minecraft:oak", "to": wood, "ingredient": ingredient}
                           for ingredient in raw["ingredients"]]
            extra[rid] = {"type": template["type"], "layer": "generated", "jar": jar, "derivedFrom": source,
                          "json": {**raw, "ingredients": ingredients, "result": {**raw["result"], "id": result}}}
    return extra


def declared_packs(entry, stats, depth=0):
    """Scan declared NeoForge dependencies before their parent, without unpacking to disk."""
    try:
        archive = entry.opener()
    except (OSError, KeyError, zipfile.BadZipFile):
        stats["jar_open_failed"] += 1
        return
    with archive:
        metadata = "META-INF/jarjar/metadata.json"
        if metadata in archive.namelist():
            try:
                manifest = json.loads(archive.read(metadata))
                paths = dict.fromkeys(row["path"] for row in manifest["jars"])
            except (KeyError, TypeError, ValueError):
                stats["jarjar_bad_metadata"] += 1
                paths = {}
            for path in paths:
                if depth >= 4 or not isinstance(path, str) or not path.endswith(".jar") or path not in archive.namelist():
                    stats["jarjar_skipped"] += 1
                    continue
                child = JarEntry(entry.name + "!/" + path,
                                 lambda name=path: zipfile.ZipFile(io.BytesIO(archive.read(name))))
                yield from declared_packs(child, stats, depth + 1)
        if depth:
            stats["nested_jars"] += 1
        yield entry, archive


def mod_archives(mods_arg):
    stats = Counter()
    for parent in iter_mod_jars(mods_arg):
        for entry, archive in declared_packs(parent, stats):
            yield archive
    if stats["jar_open_failed"] or stats["jarjar_bad_metadata"] or stats["jarjar_skipped"]:
        raise ValueError(f"模组数据包不完整 {stats}")


def scan_mods(mods_arg):
    l0 = {"recipes": {}, "tags": {"item": {}, "fluid": {}, "chemical": {}}, "mods": {}, "loot_tables": {}}
    st = Counter()
    from recipe_graph.sources import world_sources
    pending_tags = []
    jars = list(iter_mod_jars(mods_arg))
    for parent in jars:
        for entry, zf in declared_packs(parent, st):
            names = zf.namelist()
            # mod ids
            for meta in ("META-INF/neoforge.mods.toml", "META-INF/mods.toml"):
                if meta in names:
                    try:
                        text = zf.read(meta).decode("utf-8", "replace")
                        for mid in declared_mods(text):
                            l0["mods"].setdefault(mid, {"id": mid, "jar": entry.name})
                    except Exception:  # noqa: BLE001
                        pass
                    break
            for n in names:
                if not n.endswith(".json"):
                    continue
                if re.fullmatch(r"data/[^/]+/loot_modifiers/.+\.json", n):
                    world_sources.ingest(l0.setdefault("worldLoot", {}), n, load_json_text(zf.read(n).decode("utf-8-sig")))
                    continue
                definition = re.fullmatch(r"data/([^/]+)/tinkering/tool_definitions/(.+)\.json", n)
                if definition:
                    key = f"{definition[1]}:{definition[2]}"
                    try:
                        parts = part_ids(load_json_text(zf.read(n).decode("utf8")))
                    except (ValueError, TypeError, AttributeError):
                        parts = []
                        st["tool_definition_bad_json"] += 1
                    l0.setdefault("toolParts", {})[key] = parts
                    continue
                m = RECIPE_RE.match(n)
                if m:
                    rid = f"{m.group(1)}:{m.group(2)}"
                    try:
                        data = load_json_text(zf.read(n).decode("utf-8", "replace"))
                    except Exception:  # noqa: BLE001
                        st["recipe_bad_json"] += 1
                        continue
                    if not isinstance(data, dict) or not isinstance(data.get("type"), str):
                        st["recipe_no_type"] += 1
                        continue
                    l0["recipes"][rid] = {"type": data["type"], "json": data, "jar": entry.name}
                    continue
                m = LEGACY_RECIPE_RE.match(n)
                if m:
                    st["legacy_plural_recipe_files"] += 1
                    continue
                m = LOOT_RE.match(n)
                if m:
                    if m.group(2).startswith(ENTITY_LOOT_PREFIXES):
                        try:
                            ldata = load_json_text(zf.read(n).decode("utf-8", "replace"))
                        except Exception:  # noqa: BLE001
                            st["loot_bad_json"] += 1
                            continue
                        if isinstance(ldata, dict):
                            l0["loot_tables"][f"{m.group(1)}:{m.group(2)}"] = {"json": ldata, "jar": entry.name}
                    continue
                m = CHEM_TAG_RE.match(n)
                if m:
                    kind, tid = "chemical", f"{m[1]}:{m[2]}"
                    st["chem_tag_files"] += 1
                elif m := TAG_RE.match(n):
                    kind, tid = norm_tag_kind(m[2]), f"{m[1]}:{m[3]}"
                    if m[2] in ("items", "fluids"):
                        st["legacy_plural_tag_files"] += 1
                        continue
                else:
                    continue
                try:
                    pending_tags.append((kind, tid, load_json_text(zf.read(n).decode("utf-8", "replace"))))
                except ValueError:
                    st["tag_bad_json"] += 1
    # An optional provider may be declared by a later JAR. Preserve the original merge order.
    installed = set(l0["mods"]) | {"minecraft", "neoforge", "c", "kubejs"}
    for kind, tid, data in pending_tags:
        spec = parse_tag_json(data, installed)
        if spec:
            apply_tag_spec(l0["tags"][kind], tid, spec)
    st["jars"] = len(jars)
    st["mods"] = len(l0["mods"])
    st["recipes"] = len(l0["recipes"])
    st["tags_item"] = len(l0["tags"]["item"])
    st["tags_fluid"] = len(l0["tags"]["fluid"])
    st["tags_chemical"] = len(l0["tags"]["chemical"])
    st["entity_loot_tables"] = len(l0["loot_tables"])
    return l0, dict(st)


# ------------------------------------------------------------------
# L1：kubejs/data 扫描
# ------------------------------------------------------------------

def scan_kubejs_data(kubejs_dir, installed=None):
    data_dir = Path(kubejs_dir) / "data"
    l1 = {"recipes": {}, "tags": {"item": {}, "fluid": {}, "chemical": {}}, "legacy": [], "loot_tables": {}}
    st = Counter()
    if not data_dir.is_dir():
        return l1, dict(st)
    for p in sorted(data_dir.rglob("*.json")):
        rel = p.relative_to(data_dir).as_posix()
        m = DATA_LOOT_RE.match(rel)
        if m:
            if m.group(2).startswith(ENTITY_LOOT_PREFIXES):
                try:
                    ldata = load_json_text(p.read_text(encoding="utf-8"))
                except Exception:  # noqa: BLE001
                    st["loot_bad_json"] += 1
                    continue
                if isinstance(ldata, dict):
                    l1["loot_tables"][f"{m.group(1)}:{m.group(2)}"] = {"json": ldata, "file": rel}
            continue
        m = DATA_RECIPE_RE.match(rel)
        if m:
            try:
                data = load_json_text(p.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                st["recipe_bad_json"] += 1
                continue
            if not isinstance(data, dict) or not isinstance(data.get("type"), str):
                st["recipe_no_type"] += 1
                continue
            l1["recipes"][f"{m.group(1)}:{m.group(2)}"] = {"type": data["type"], "json": data, "file": rel}
            continue
        m = DATA_LEGACY_RECIPE_RE.match(rel)
        if m:
            l1["legacy"].append(rel)
            st["legacy_plural_recipe_files"] += 1
            continue
        m = DATA_CHEM_TAG_RE.match(rel)
        if m:
            try:
                spec = parse_tag_json(load_json_text(p.read_text(encoding="utf-8")), installed)
            except Exception:  # noqa: BLE001
                st["tag_bad_json"] += 1
                spec = None
            if spec:
                apply_tag_spec(l1["tags"]["chemical"], f"{m.group(1)}:{m.group(2)}", spec)
            continue
        m = DATA_TAG_RE.match(rel)
        if m and m[2] in ("items", "fluids"):
            st["legacy_plural_tag_files"] += 1
            continue
        if m:
            try:
                spec = parse_tag_json(load_json_text(p.read_text(encoding="utf-8")), installed)
            except Exception:  # noqa: BLE001
                st["tag_bad_json"] += 1
                continue
            if spec:
                apply_tag_spec(l1["tags"][norm_tag_kind(m.group(2))], f"{m.group(1)}:{m.group(3)}", spec)
    st["recipes"] = len(l1["recipes"])
    st["tags_item"] = len(l1["tags"]["item"])
    st["tags_fluid"] = len(l1["tags"]["fluid"])
    st["tags_chemical"] = len(l1["tags"]["chemical"])
    st["entity_loot_tables"] = len(l1["loot_tables"])
    return l1, dict(st)


# ------------------------------------------------------------------
# 标签合并与展开
# ------------------------------------------------------------------

TAG_KINDS = ("item", "fluid", "chemical")


def merge_tag_layers(layers):
    """layers 顺序 = 优先级从低到高；每层 {kind: {tag: [entries]}}（兼容旧格式 {values, replace, remove}）。"""
    merged = {"item": {}, "fluid": {}, "chemical": {}}
    for layer in layers:
        if not layer:
            continue
        for kind in TAG_KINDS:
            for tag, entries in (layer.get(kind) or {}).items():
                if isinstance(entries, dict):  # 旧快照格式
                    apply_tag_spec(merged[kind], tag, entries)
                else:
                    cur = merged[kind].setdefault(tag, [])
                    cur.extend(entries)
    return merged


def apply_tag_order(tags, mods, overrides):
    """Use observed registry order only for the same providers and exact member set."""
    rules = json.loads((DATA_DIR / "tag_order.json").read_text("utf8"))
    for name, members in rules["items"].items():
        if name in overrides or set(tags.get(name, [])) != set(members):
            continue
        providers = {item.partition(":")[0] for item in members}
        if all(mods.get(mod, {}).get("jar") == rules["providers"][mod] for mod in providers):
            tags[name] = members


def expand_tags(raw):
    resolved = {"item": {}, "fluid": {}, "chemical": {}}
    unresolved = []

    def resolve(kind, tag, stack):
        if tag in resolved[kind]:
            return resolved[kind][tag]
        table = raw.get(kind, {})
        if tag in stack:
            unresolved.append({"kind": kind, "from": stack[0] if stack else tag, "ref": tag, "reason": "cycle"})
            return []
        if tag not in table:
            unresolved.append({"kind": kind, "from": stack[0] if stack else tag, "ref": tag, "reason": "missing"})
            return []
        members = {}
        for entry in table[tag]:
            if isinstance(entry, dict) and entry.get("replace"):
                members.clear()
                continue
            remove = isinstance(entry, dict)
            e = entry["remove"] if remove else entry
            values = resolve(kind, e[1:], stack + [tag]) if e.startswith("#") else [e]
            for value in values:
                if remove:
                    members.pop(value, None)
                else:
                    members[value] = None
        out = list(members)
        resolved[kind][tag] = out
        return out

    for kind in TAG_KINDS:
        for tag in sorted(raw.get(kind, {})):
            resolve(kind, tag, [])
    # 去重
    seen = set()
    uniq = []
    for u in unresolved:
        key = (u["kind"], u["from"], u["ref"], u["reason"])
        if key not in seen:
            seen.add(key)
            uniq.append(u)
    return resolved, uniq


# ------------------------------------------------------------------
# 生物掉落物（实体战利品表）
# ------------------------------------------------------------------

def extract_loot_items(table, tables, depth=0):
    """从一个战利品表 JSON 里提取所有可能掉落的物品 id（解析嵌套 loot_table 引用）。"""
    out = set()
    if not isinstance(table, dict) or depth > 6:
        return out
    for pool in table.get("pools", []) or []:
        if not isinstance(pool, dict):
            continue
        for entry in pool.get("entries", []) or []:
            _walk_loot_entry(entry, tables, out, depth)
    return out


def _walk_loot_entry(e, tables, out, depth):
    if not isinstance(e, dict) or depth > 6:
        return
    t = e.get("type")
    if t == "minecraft:item":
        name = e.get("name")
        if isinstance(name, str) and name and not name.startswith("#"):
            out.add(name)
    elif t == "minecraft:tag":
        pass  # 标签掉落（如音乐唱片）不参与配方链路
    elif t == "minecraft:loot_table":
        ref = e.get("value") if isinstance(e.get("value"), str) else e.get("name")
        if isinstance(ref, str):
            tid = ref if ":" in ref else "minecraft:" + ref
            tb = tables.get(tid)
            if tb is not None:
                out |= extract_loot_items(tb, tables, depth + 1)
        elif isinstance(e.get("value"), dict):
            out |= extract_loot_items(e["value"], tables, depth + 1)
    elif t in ("minecraft:alternatives", "minecraft:group", "minecraft:sequence"):
        for c in e.get("children", []) or []:
            _walk_loot_entry(c, tables, out, depth + 1)


def build_mob_drops(l0_loot, l1_loot):
    """合并 L0/L1 实体战利品表 + 内置原版表 → (entities 明细, items 反查, meta)"""
    tables = {}
    for tid, t in (l0_loot or {}).items():
        tables[tid] = (t["json"], "jar")
    for tid, t in (l1_loot or {}).items():
        tables[tid] = (t["json"], "data")
    plain_tables = {k: v[0] for k, v in tables.items()}
    entities = {}  # entity -> {item: source}
    for tid, (tjson, layer) in sorted(tables.items()):
        ns, _, path = tid.partition(":")
        prefix = next((p for p in ENTITY_LOOT_PREFIXES if path.startswith(p)), None)
        if not prefix:
            continue
        ent = f"{ns}:{path[len(prefix):]}"
        if "/" in ent:
            continue  # 子表（如羊的毛色表）由父表引用展开
        items = extract_loot_items(tjson, plain_tables)
        entities.setdefault(ent, {})
        for it in items:
            entities[ent][it] = layer
    vanilla_count = 0
    if VANILLA_MOB_DROPS_FILE.exists():
        vdoc = json.loads(VANILLA_MOB_DROPS_FILE.read_text(encoding="utf-8"))
        vanilla = vdoc.get("entities", {})
        vanilla_count = len(vanilla)
        for ent, items in vanilla.items():
            if ent not in entities:  # jar/kubejs 有同名表时以数据包为准
                entities[ent] = {it: "vanilla" for it in items}
    entities = {e: dict(sorted(v.items())) for e, v in sorted(entities.items()) if v}
    items_index = {}
    for ent, drops in entities.items():
        for it in drops:
            items_index.setdefault(it, []).append(ent)
    items_index = {it: sorted(set(es)) for it, es in sorted(items_index.items())}
    meta = {
        "entityCount": len(entities),
        "itemCount": len(items_index),
        "pairCount": sum(len(v) for v in entities.values()),
        "sources": {
            "jar_tables": len(l0_loot or {}),
            "kubejs_tables": len(l1_loot or {}),
            "vanilla_builtin_entities": vanilla_count,
        },
    }
    return entities, items_index, meta


# ------------------------------------------------------------------
# L0 快照读写
# ------------------------------------------------------------------

def load_l0_snapshot(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        snap = json.load(f)
    tags_layer = snap.get("tags") or {}
    l0 = {"recipes": snap["recipes"], "tags": merge_tag_layers([tags_layer]), "mods": snap["mods"],
          "loot_tables": snap.get("loot_tables", {})}
    if Path(path).resolve() == DEFAULT_L0.resolve() and snap.get("format", 0) <= 3:
        # This bundled snapshot included one tag solely from the obsolete tags/items path.
        l0["tags"]["item"].pop("amendments:sets_on_fire", None)
        # The original bundled snapshot flattened away NeoForge remove operations.
        legacy = json.loads((DATA_DIR / "l0_tag_removals.json").read_text("utf8"))
        for kind, tags in legacy.items():
            for key, removals in tags.items():
                apply_tag_spec(l0["tags"][kind], key, {"remove": removals})
    from recipe_graph.sources import world_sources
    l0["worldLoot"] = snap.get("worldLoot", {})
    if "worldLoot" not in snap and Path(path).resolve() == DEFAULT_L0.resolve():
        l0["worldLoot"] = world_sources.bundled(l0["mods"])
    l0["toolParts"] = snap.get("toolParts", {})
    if "toolParts" not in snap and Path(path).resolve() == DEFAULT_L0.resolve():
        l0["toolParts"] = json.loads((DATA_DIR / "tool_parts.json").read_text("utf8"))
    return l0, snap.get("source", str(path)), snap.get("stats", {})


def save_l0_snapshot(path, l0, source, stats):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    snap = {
        "format": 4,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "source": Path(source).name,
        "stats": stats,
        "mods": l0["mods"],
        "recipes": l0["recipes"],
        "tags": l0["tags"],
        "worldLoot": l0.get("worldLoot", {}),
        "toolParts": l0.get("toolParts", {}),
        "loot_tables": l0.get("loot_tables", {}),
    }
    with gzip.open(path, "wt", encoding="utf-8", compresslevel=9) as f:
        json.dump(snap, f, ensure_ascii=False, separators=(",", ":"))
    return Path(path).stat().st_size


# ------------------------------------------------------------------
# 报告
# ------------------------------------------------------------------

def fmt_filter(f):
    if isinstance(f, dict):
        return " ".join(f"{k}={json.dumps(v, ensure_ascii=False)}" for k, v in f.items())
    return json.dumps(f, ensure_ascii=False)


def enderio_smelting(recipes, mods):
    """Ender IO 8.2.14-beta mirrors surviving furnace recipes after KubeJS events."""
    jar = mods.get("enderio", {}).get("jar")
    if jar != "enderio-8.2.14-beta.jar":
        return {}
    extra = {}
    for source, row in recipes.items():
        if row["type"] != "minecraft:smelting":
            continue
        raw = row["json"]
        rid = "enderio:smelting/" + source.replace(":", "/", 1)
        if rid in recipes:
            continue
        ingredient, result = raw.get("ingredient"), raw.get("result")
        if isinstance(ingredient, list) and ingredient:
            ingredient = {"type": "neoforge:compound", "children": ingredient}
        if not isinstance(ingredient, dict) or not isinstance(result, dict) or not result.get("id"):
            continue
        extra[rid] = {
            "type": "enderio:alloy_smelting", "layer": "generated", "jar": jar,
            "derivedFrom": source, "auto_id": bool(row.get("auto_id")),
            "json": {"energy": 1500, "experience": raw.get("experience", 0), "is_smelting": True,
                     "inputs": [dict(ingredient, count=1)], "output": {"count": 1, **result}},
        }
    return extra


def build_report(out_dir, ctx_info):
    eff = json.loads((out_dir / "effective_recipes.json").read_text(encoding="utf-8"))
    removed_doc = json.loads((out_dir / "removed.json").read_text(encoding="utf-8"))
    hr = json.loads((out_dir / "harness_result.json").read_text(encoding="utf-8"))
    tags_final = json.loads((out_dir / "tags_final.json").read_text(encoding="utf-8"))
    orig = json.loads((out_dir / "original_recipes.json").read_text(encoding="utf-8"))

    recipes = eff["recipes"]
    removed = removed_doc.get("removed", {})
    modified = removed_doc.get("modified", {})
    logs = hr.get("logs", [])
    errors = hr.get("errors", [])

    layer_counts = Counter(r.get("layer", "?") for r in recipes.values())
    type_counts = Counter(r.get("type", "?") for r in recipes.values())

    # 删除过滤器聚合
    filt_hits = Counter()
    filt_kinds = Counter()
    for rid, info in removed.items():
        f = info.get("filter")
        key = (info.get("file", "?"), fmt_filter(f))
        filt_hits[key] += 1
        if isinstance(f, dict):
            for k in f:
                filt_kinds[k] += 1
        elif isinstance(f, list):
            filt_kinds["<array>"] += 1
        else:
            filt_kinds["<scalar>"] += 1

    zero_hit_all = hr.get("zeroHitFilters", [])
    zero_hit_id_only = [z for z in zero_hit_all if isinstance(z.get("filter"), dict) and list(z["filter"].keys()) == ["id"]]
    zero_hit = [z for z in zero_hit_all if not (isinstance(z.get("filter"), dict) and list(z["filter"].keys()) == ["id"])]

    added_by_file = Counter()
    added_by_type = Counter()
    for r in recipes.values():
        if r.get("layer") == "script":
            added_by_file[r.get("file", "?")] += 1
            added_by_type[r.get("type", "?")] += 1

    warn_lines = [l for l in logs if l.get("level") in ("warn", "error")]
    key_info = [l for l in logs if l.get("level") == "info" and any(k in l.get("text", "") for k in ("核对", "自检", "残留", "跳过", "⚠", "命中", "已删", "导出", "失败"))]

    report = {
        "info": ctx_info,
        "layers": {
            "l0": ctx_info.get("l0_stats", {}),
            "l1": ctx_info.get("l1_stats", {}),
            "l1_overrides_jar": ctx_info.get("l1_overrides_jar", 0),
            "original_total": orig.get("stats", {}).get("total", len(orig.get("recipes", {}))),
            "effective_total": len(recipes),
            "effective_by_layer": dict(layer_counts),
            "effective_by_type_top": type_counts.most_common(25),
            "type_count": len(type_counts),
            "removed": len(removed),
            "added_script": layer_counts.get("script", 0),
            "modified_by_replace": len(modified),
        },
        "harness": hr.get("stats", {}),
        "meta": hr.get("meta", {}),
        "filter_kinds": dict(filt_kinds),
        "top_filters": [{"file": k[0], "filter": k[1], "matched": v} for k, v in filt_hits.most_common(30)],
        "zero_hit_filters": zero_hit,
        "zero_hit_id_only_count": len(zero_hit_id_only),
        "added_by_file_top": added_by_file.most_common(20),
        "tags": {
            "final_item": len(tags_final.get("item", {})),
            "final_fluid": len(tags_final.get("fluid", {})),
            "final_chemical": len(tags_final.get("chemical", {})),
            "vanilla_base": ctx_info.get("vanilla_tags", {}),
            "tag_ops": len(hr.get("tagOps", [])),
            "tag_ops_by_registry": dict(Counter(o.get("registry") for o in hr.get("tagOps", []))),
            "unresolved": ctx_info.get("tag_unresolved", [])[:50],
            "unresolved_count": len(ctx_info.get("tag_unresolved", [])),
        },
        "errors": errors,
        "mob_drops": ctx_info.get("mob_drops", {}),
        "warn_error_log_count": len(warn_lines),
    }
    (out_dir / "collect_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")

    L = []
    L.append("# 配方静态分层采集报告\n")
    L.append(f"- 生成时间：{ctx_info.get('generated_at')}")
    L.append(f"- L0 来源：{ctx_info.get('l0_source')}")
    L.append(f"- kubejs 目录：`{ctx_info.get('kubejs_dir')}`")
    L.append(f"- 运行环境：Python {ctx_info.get('python')} / Node {ctx_info.get('node')}\n")

    L.append("## 1. 分层统计\n")
    L.append("| 层 | 数量 | 说明 |")
    L.append("| --- | ---: | --- |")
    l0s = ctx_info.get("l0_stats", {})
    l1s = ctx_info.get("l1_stats", {})
    L.append(f"| 原版 1.21.1 | {ctx_info.get('vanilla_recipes', 0)} | 先于模组与脚本加载 |")
    L.append(f"| L0 jar 配方 | {l0s.get('recipes', 0)} | {l0s.get('jars', 0)} 个外层 jar，{l0s.get('nested_jars', 0)} 个内嵌 jar，{l0s.get('mods', 0)} 个 modId；坏 JSON {l0s.get('recipe_bad_json', 0)} / 缺 type {l0s.get('recipe_no_type', 0)} |")
    L.append(f"| L1 kubejs/data 配方 | {l1s.get('recipes', 0)} | 其中覆盖 L0 同 id {ctx_info.get('l1_overrides_jar', 0)} 条 |")
    L.append(f"| L2 脚本新增 | {layer_counts.get('script', 0)} | 调用 {hr.get('stats', {}).get('addedCalls', 0)} 次（自动 id {hr.get('stats', {}).get('autoIdCount', 0)}，同 id 覆盖 {hr.get('stats', {}).get('addedOverrides', 0)}，覆盖原始配方 {hr.get('stats', {}).get('overriddenByScript', 0)}） |")
    L.append(f"| L2 脚本删除 | {len(removed)} | 过滤器调用 {hr.get('stats', {}).get('removeCalls', 0)} 次；replaceInput 修改 {len(modified)} 条 |")
    L.append(f"| **最终生效** | **{len(recipes)}** | 原版 {layer_counts.get('vanilla', 0)} / NeoForge {layer_counts.get('neoforge', 0)} / jar {layer_counts.get('jar', 0)} / data {layer_counts.get('data', 0)} / script {layer_counts.get('script', 0)} / 模组派生 {layer_counts.get('generated', 0)}，共 {len(type_counts)} 种类型 |\n")
    legacy = ctx_info.get("legacy_recipe_files") or []
    if legacy:
        L.append(f"> 已忽略旧版 `recipes/`（复数）目录下的 {len(legacy)} 个文件（1.21.1 只加载单数 `recipe/`）：" + "，".join(f"`{x}`" for x in legacy[:10]) + "\n")

    L.append("### 最终配方类型 Top 25\n")
    L.append("| 类型 | 条数 |")
    L.append("| --- | ---: |")
    for t, c in type_counts.most_common(25):
        L.append(f"| `{t}` | {c} |")
    L.append("")

    L.append("## 2. 删除过滤器\n")
    L.append("过滤器键分布：" + "，".join(f"`{k}`×{v}" for k, v in filt_kinds.most_common()) + "\n")
    L.append("命中数 Top 30（脚本文件 + 过滤器）：\n")
    L.append("| 命中 | 脚本 | 过滤器 |")
    L.append("| ---: | --- | --- |")
    for item in report["top_filters"]:
        L.append(f"| {item['matched']} | `{item['file'].split('/')[-1]}` | `{item['filter']}` |")
    L.append("")
    if zero_hit:
        L.append(f"### 命中 0 条的过滤器（非纯 id 过滤 {len(zero_hit)} 个，需人工核对；纯 id 未命中另有 {len(zero_hit_id_only)} 个，多为可选旧配方）\n")
        for z in zero_hit[:40]:
            L.append(f"- `{z['file'].split('/')[-1]}` → `{fmt_filter(z['filter'])}`")
        L.append("")

    L.append("## 3. 脚本加载与执行\n")
    meta = hr.get("meta", {})
    L.append(f"- startup 全局脚本（{len(meta.get('startupGlobals', []))}）：" + "，".join(f"`{x}`" for x in meta.get("startupGlobals", [])))
    L.append(f"- server 脚本：{meta.get('serverScripts', 0)} 个，加载成功 {meta.get('serverLoaded', 0)} 个")
    L.append(f"- 事件回调：{meta.get('handlers', 0)} 个，执行中止 {meta.get('handlerAborted', 0)} 个")
    L.append(f"- 忽略的事件注册：`{json.dumps(hr.get('ignoredEvents', {}), ensure_ascii=False)}`")
    L.append(f"- forEachRecipe 调用 {hr.get('stats', {}).get('forEachCalls', 0)} 次；remove {hr.get('stats', {}).get('removeCalls', 0)} 次；replaceInput {hr.get('stats', {}).get('replaceInputCalls', 0)} 次\n")
    if errors:
        L.append(f"### 错误 / 异常（{len(errors)} 条）\n")
        for e in errors[:60]:
            txt = str(e.get("error", "")).replace("\n", " ")[:300]
            L.append(f"- `{e.get('file')}` [{e.get('phase')}] {txt}")
        L.append("")

    L.append("## 4. 标签\n")
    tinfo = report["tags"]
    vb = tinfo.get("vanilla_base", {})
    L.append(f"- 标签分层：原版底表 item {vb.get('item', 0)} / fluid {vb.get('fluid', 0)}（`data/vanilla_tags.json`）→ NeoForge 21.1.267 → jar item {l0s.get('tags_item', 0)} / fluid {l0s.get('tags_fluid', 0)} / 化学品 {l0s.get('tags_chemical', 0)} → kubejs/data item {l1s.get('tags_item', 0)} / fluid {l1s.get('tags_fluid', 0)}；同标签多来源取并集")
    L.append(f"- 脚本标签操作：{tinfo['tag_ops']} 条（{json.dumps(tinfo['tag_ops_by_registry'], ensure_ascii=False)}）")
    L.append(f"- 最终标签：item {tinfo['final_item']} / fluid {tinfo['final_fluid']} / chemical {tinfo['final_chemical']}")
    L.append(f"- 静态标签展开未解析引用：{tinfo['unresolved_count']} 条")
    for u in tinfo["unresolved"][:15]:
        L.append(f"  - `{u['kind']}:{u['ref']}`（来自 `{u['from']}`，{u['reason']}）")
    L.append("")

    L.append("## 5. 控制台诊断\n")
    L.append(f"- warn/error 行：{len(warn_lines)} 条；含自检关键词的 info 行：{len(key_info)} 条\n")
    if warn_lines:
        L.append("### warn / error（前 40 条）\n")
        for l in warn_lines[:40]:
            L.append(f"- [{l.get('level')}] `{str(l.get('file', '')).split('/')[-1]}` {str(l.get('text', ''))[:220]}")
        L.append("")
    if key_info:
        L.append("### 自检 / 关键 info（前 40 条）\n")
        for l in key_info[:40]:
            L.append(f"- `{str(l.get('file', '')).split('/')[-1]}` {str(l.get('text', ''))[:220]}")
        L.append("")

    mob = ctx_info.get("mob_drops", {})
    L.append("## 6. 生物掉落物（实体战利品表）\n")
    L.append(f"- 实体战利品表：jar {mob.get('sources', {}).get('jar_tables', 0)} 个 / kubejs/data {mob.get('sources', {}).get('kubejs_tables', 0)} 个；另叠加内置原版表 {mob.get('sources', {}).get('vanilla_builtin_entities', 0)} 种（`data/vanilla_mob_drops.json`）")
    L.append(f"- 合并后：{mob.get('entityCount', 0)} 种生物、{mob.get('itemCount', 0)} 种掉落物、{mob.get('pairCount', 0)} 个（生物→掉落物）对 → `out/mob_drops.json`")
    L.append("- 依赖生物掉落物的链路表由 `mobdrops.py` 生成（`out/mob_drops_report.md`）；忽略规则写在 `config.json` 的 `ignoreMobDrops`\n")

    (out_dir / "collect_report.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    return report


# ------------------------------------------------------------------
# main
# ------------------------------------------------------------------

def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass

    ap = argparse.ArgumentParser(description="Unbound 配方静态分层采集器")
    ap.add_argument("--client", help="从原版 Minecraft 1.21.1 客户端 jar 读取底层配方")
    ap.add_argument("--neoforge", help="从 NeoForge universal.jar 读取原版覆盖配方")
    ap.add_argument("--write-neoforge", help="导出 NeoForge 覆盖配方底表 .json.gz")
    ap.add_argument("--write-vanilla", help="导出原版配方底表 .json.gz")
    ap.add_argument("--mods", help="mods 目录，或整合包 zip（含 overrides/mods/*.jar）；不给则用 --l0 或默认 L0 快照")
    ap.add_argument("--l0", help="L0 快照路径（l0_jar_corpus.json.gz）")
    ap.add_argument("--write-l0", help="把本次扫描到的 L0 写成快照（.json.gz）")
    ap.add_argument("--kubejs", default=str(DEFAULT_KUBEJS), help="kubejs 目录（默认仓库 kubejs/）")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="输出目录（默认 tools/recipe-graph/out）")
    ap.add_argument("--skip-harness", action="store_true", help="只做静态扫描，不跑 Node 沙箱")
    ap.add_argument("--strict", action="store_true", help="沙箱有错误 / 脚本加载失败 / 回调中止时以退出码 2 结束（CI 用）")
    ap.add_argument("--github-summary", help="把摘要追加写入该文件（GitHub Actions 的 $GITHUB_STEP_SUMMARY）")
    ap.add_argument("--runtime", type=Path, help="服务端快照，默认自动检测 kubejs/exported/ubnh_recipes.json")
    ap.add_argument("--node", default="node", help="node 可执行文件")
    args = ap.parse_args()

    t0 = time.time()
    out_dir = Path(args.out).resolve()
    kubejs_dir = Path(args.kubejs).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    # ---- L0 ----
    if args.mods:
        l0, l0_stats = scan_mods(args.mods)
        l0_source = str(args.mods)
        log(f"[collect] L0 扫描完成：{l0_stats.get('jars', 0)} jar / {l0_stats.get('recipes', 0)} 条配方 / {l0_stats.get('mods', 0)} modId / 标签 item {l0_stats.get('tags_item', 0)} fluid {l0_stats.get('tags_fluid', 0)}")
    else:
        snap = Path(args.l0) if args.l0 else DEFAULT_L0
        if not snap.exists():
            raise SystemExit(f"没有 --mods，也找不到 L0 快照 {snap}；请先执行：python ci.py run collect --mods <mods目录或整合包.zip> --write-l0 {DEFAULT_L0}")
        l0, l0_source, l0_stats = load_l0_snapshot(snap)
        l0_source = f"L0 快照 {snap}（原始来源：{l0_source}）"
        log(f"[collect] 使用 L0 快照：{snap}（{len(l0['recipes'])} 条配方 / 标签 item {len(l0['tags']['item'])} fluid {len(l0['tags']['fluid'])}）")
    if args.write_l0:
        size = save_l0_snapshot(args.write_l0, l0, l0_source, l0_stats)
        log(f"[collect] 已写 L0 快照：{args.write_l0}（{size / 1024 / 1024:.2f} MB）")

    # ---- L1 ----
    l1, l1_stats = scan_kubejs_data(kubejs_dir, set(l0["mods"]) | {"minecraft", "neoforge", "c", "kubejs"})
    original = vanilla_recipes(args.client)
    vanilla_count = len(original)
    if args.write_vanilla:
        raw = {rid: r["json"] for rid, r in original.items()}
        Path(args.write_vanilla).write_bytes(gzip.compress(
            json.dumps(raw, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0))
    log(f"[collect] 原版 1.21.1 配方 {vanilla_count} 条")
    neo_recipes = neoforge_recipes(args.neoforge)
    if args.write_neoforge:
        raw = {rid: row["json"] for rid, row in neo_recipes.items()}
        Path(args.write_neoforge).write_bytes(gzip.compress(
            json.dumps(raw, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0))
    original.update(neo_recipes)
    for rid, r in l0["recipes"].items():
        original[rid] = {"type": r["type"], "json": r["json"], "layer": "jar", "jar": r.get("jar", "")}
    original.update(wood_variants(original, l0["mods"]))
    l1_overrides = 0
    for rid, r in l1["recipes"].items():
        if rid in original:
            l1_overrides += 1
        original[rid] = {"type": r["type"], "json": r["json"], "layer": "data"}
    log(f"[collect] L1 kubejs/data：{len(l1['recipes'])} 条配方（覆盖 L0 {l1_overrides} 条），旧版 recipes/ 目录文件 {l1_stats.get('legacy_plural_recipe_files', 0)} 个（1.21.1 不加载，已忽略）")

    for row in original.values():
        row["json"] = normalize_shaped(row["json"])

    # 按顶层 AND 条件检查模组及物品所属命名空间。嵌套的 not/or 不做推断。
    installed = set(l0["mods"]) | {"minecraft", "neoforge", "c"}
    absent, dynamic_tags = registry_facts(l0["mods"])
    inactive = {rid: missing for rid, r in original.items()
                if (missing := missing_mods(r["json"], installed, absent))}
    if not args.mods and not args.l0:
        from recipe_graph.server.server_compat import LEGACY
        for rid in LEGACY:
            if rid in original and original[rid]["layer"] == "jar":
                inactive[rid] = ["TEST-0.2.2 失效或重复的旧配方"]
    for rid in inactive:
        del original[rid]
    (out_dir / "inactive_recipes.json").write_text(json.dumps(inactive, ensure_ascii=False, indent=2), encoding="utf8")
    log(f"[collect] 排除 {len(inactive)} 条未满足条件或失效的配方")

    # ---- 标签（底表：原版 vanilla_tags → jar → kubejs/data；同标签多来源取并集，replace 清空重来）----
    vanilla_layer = json.loads(VANILLA_TAGS_FILE.read_text(encoding="utf-8")) if VANILLA_TAGS_FILE.exists() else {}
    neo_layer = json.loads((DATA_DIR / "neoforge_tags.json").read_text(encoding="utf8"))
    raw_tags = merge_tag_layers([vanilla_layer, neo_layer, l0["tags"], dynamic_tags, l1["tags"]])
    if absent:
        for name, members in raw_tags["item"].items():
            raw_tags["item"][name] = [v for v in members if not isinstance(v, str) or v not in absent]
    resolved_tags, tag_unresolved = expand_tags(raw_tags)
    apply_tag_order(resolved_tags["item"], l0["mods"], l1["tags"]["item"])

    # ---- 生物掉落物（实体战利品表 + 内置原版表）----
    mob_entities, mob_items, mob_meta = build_mob_drops(l0.get("loot_tables"), l1.get("loot_tables"))
    (out_dir / "mob_drops.json").write_text(json.dumps({
        "meta": mob_meta,
        "entities": {e: [{"item": it, "source": src} for it, src in drops.items()] for e, drops in mob_entities.items()},
        "items": mob_items,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"[collect] 生物掉落物：实体战利品表 jar {mob_meta['sources']['jar_tables']} / kubejs {mob_meta['sources']['kubejs_tables']} + 内置原版 {mob_meta['sources']['vanilla_builtin_entities']} 种 → {mob_meta['entityCount']} 生物、{mob_meta['itemCount']} 种掉落物、{mob_meta['pairCount']} 对")

    # ---- 写中间产物 ----
    (out_dir / "original_recipes.json").write_text(
        json.dumps({"stats": {"total": len(original)}, "recipes": original, "rawTags": raw_tags,
                    "absentItems": sorted(absent)}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out_dir / "tags_static.json").write_text(json.dumps(resolved_tags, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out_dir / "mods.json").write_text(json.dumps(l0["mods"], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    ctx_info = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "python": sys.version.split()[0],
        "node": "",
        "vanilla_recipes": vanilla_count,
        "l0_source": l0_source,
        "l0_stats": l0_stats,
        "l1_stats": l1_stats,
        "l1_overrides_jar": l1_overrides,
        "kubejs_dir": str(kubejs_dir),
        "tag_unresolved": tag_unresolved,
        "legacy_recipe_files": l1["legacy"],
        "mob_drops": mob_meta,
        "vanilla_tags": {"item": len(vanilla_layer.get("item", {})), "fluid": len(vanilla_layer.get("fluid", {}))},
    }

    # ---- Node 沙箱 ----
    if not args.skip_harness:
        harness = TOOL_DIR / "js" / "harness.mjs"
        try:
            ver = subprocess.run([args.node, "--version"], capture_output=True, text=True, timeout=20)
            ctx_info["node"] = (ver.stdout or "").strip()
        except Exception as e:  # noqa: BLE001
            raise SystemExit(f"找不到 node（{e}）；可用 --node 指定路径")
        log(f"[collect] 启动 Node 沙箱（{ctx_info['node']}）…")
        # Windows Node 22.19.0 曾在大规模回调中触发 V8 原生崩溃，解释执行已验证可完成采集。
        flags = ["--jitless"] if sys.platform == "win32" and ctx_info["node"] == "v22.19.0" else []
        # 禁用 JIT 后遍历嵌套数据包的配方耗时更长，仍保留单回调和总超时。
        limits = ["--handler-timeout", "90000"] if flags else []
        proc = subprocess.run(
            [args.node, *flags, "--max-old-space-size=4096", str(harness), "--out", str(out_dir),
             "--kubejs", str(kubejs_dir), *limits],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900,
        )
        (out_dir / "harness_stdout.txt").write_text((proc.stdout or "") + "\n" + (proc.stderr or ""), encoding="utf-8")
        if proc.returncode != 0:
            log(proc.stdout[-3000:])
            log(proc.stderr[-3000:])
            raise SystemExit(f"Node 沙箱失败（exit {proc.returncode}），详见 {out_dir / 'harness_stdout.txt'}")
        summary = {}
        for line in (proc.stdout or "").splitlines():
            if line.startswith("__SUMMARY__ "):
                summary = json.loads(line[len("__SUMMARY__ "):])
        st = summary.get("stats", {})
        log(f"[collect] 沙箱：server 脚本 {summary.get('serverLoaded', '?')}/{summary.get('serverScripts', '?')} 加载成功，回调 {summary.get('handlers', '?')} 个（中止 {summary.get('handlerAborted', 0)}）")
        log(f"[collect] 沙箱：新增 {st.get('addedCalls', 0)}（自动 id {st.get('autoIdCount', 0)}，同 id 覆盖 {st.get('addedOverrides', 0)}），删除 {st.get('removedCount', 0)}，replaceInput 修改 {st.get('modifiedCount', 0)}，标签操作 {st.get('tagOps', 0)}，错误 {st.get('errors', 0)}")
        hr = json.loads((out_dir / "harness_result.json").read_text(encoding="utf-8"))
        inactive.update(hr["inactive"])
        (out_dir / "inactive_recipes.json").write_text(json.dumps(inactive, ensure_ascii=False, indent=2), encoding="utf8")
        log(f"[collect] 标签事件后排除 {len(hr['inactive'])} 条标签条件不满足的配方")
        if st.get("errors"):
            for e in hr.get("errors", [])[:8]:
                log(f"    ! {e.get('file')} [{e.get('phase')}] {str(e.get('error', ''))[:200]}")
        # 兼容运行时导出格式（与 /ubnh_export_recipes 的 ubnh_recipes.json 同形，analyze.mjs --input 可直接读）
        eff_doc = json.loads((out_dir / "effective_recipes.json").read_text(encoding="utf-8"))
        tags_final = json.loads((out_dir / "tags_final.json").read_text(encoding="utf-8"))
        tags_final["chemical"] = resolved_tags.get("chemical", {})  # 化学品标签不经脚本事件，直接用静态展开结果
        (out_dir / "tags_final.json").write_text(json.dumps(tags_final, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        eff_recipes = eff_doc.get("recipes", {})
        mirrors = enderio_smelting(eff_recipes, l0["mods"])
        if mirrors:
            eff_recipes.update(mirrors)
            eff_doc["stats"]["effectiveCount"] = len(eff_recipes)
            (out_dir / "effective_recipes.json").write_text(
                json.dumps(eff_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
        tool_parts = dict(l0.get("toolParts", {}))
        for p in (kubejs_dir / "data").glob("*/tinkering/tool_definitions/**/*.json"):
            name = p.relative_to(kubejs_dir / "data")
            key = name.parts[0] + ":" + "/".join(name.parts[3:])[:-5]
            tool_parts[key] = part_ids(load_json_text(p.read_text("utf8")))
        from recipe_graph.sources import world_sources
        config = kubejs_dir.parent / "config"
        if args.mods and (Path(args.mods).parent / "config").is_dir():
            config = Path(args.mods).parent / "config"
        mark_missing_outputs(eff_recipes, absent)
        export_doc = {
            "interactions": hr.get("interactions", {}),
            "washing": hr.get("washing", []),
            "worldLoot": world_sources.prepare(l0, kubejs_dir, config),
            "toolParts": tool_parts,
            "meta": {
                "format": 1,
                "source": "static-collect",
                "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "recipeCount": len(eff_recipes),
                "encodedCount": len(eff_recipes),
                "fallbackCount": 0,
                "tagCount": len(tags_final.get("item", {})),
                "errorCount": eff_doc.get("stats", {}).get("errors", 0),
                "layerCounts": dict(Counter(v.get("layer", "?") for v in eff_recipes.values())),
            },
            "tags": {"item": tags_final.get("item", {}), "fluid": tags_final.get("fluid", {}), "chemical": tags_final.get("chemical", {})},
            "mobDrops": {
                "items": mob_items,
                "entities": {e: sorted(drops.keys()) for e, drops in mob_entities.items()},
            },
            "recipes": [dict({"id": k}, **v) for k, v in sorted(eff_recipes.items())],
        }
        (out_dir / "ubnh_recipes.json").write_text(json.dumps(export_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        log(f"[collect] 运行时同形导出：{out_dir / 'ubnh_recipes.json'}")
        from recipe_graph.runtime.runtime_diff import report as runtime_report
        comparison = runtime_report(export_doc, kubejs_dir, out_dir, args.runtime)
        log("[runtime] " + comparison)
        report = build_report(out_dir, ctx_info)
        with (out_dir / "collect_report.md").open("a", encoding="utf8") as f:
            f.write("\n## 运行时对账\n\n" + comparison + "\n")
        if args.runtime and json.loads((out_dir / "runtime_diff.json").read_text("utf8"))["status"] != "compared":
            raise SystemExit(comparison)
    else:
        report = None

    elapsed = time.time() - t0
    problems = []
    if report:
        lay = report["layers"]
        log(f"[collect] 最终生效配方 {lay['effective_total']}（{lay['effective_by_layer']}），类型 {lay['type_count']} 种")
        log(f"[collect] 报告：{out_dir / 'collect_report.md'}")
        meta = report.get("meta", {})
        for key in ("jar_open_failed", "jarjar_bad_metadata", "jarjar_skipped"):
            if l0_stats.get(key):
                problems.append(f"模组数据包采集异常 {key} × {l0_stats[key]}")
        if meta.get("serverLoaded") != meta.get("serverScripts"):
            problems.append(f"server 脚本加载 {meta.get('serverLoaded')}/{meta.get('serverScripts')}")
        if meta.get("handlerAborted"):
            problems.append(f"事件回调中止 {meta.get('handlerAborted')} 个")
        if report.get("harness", {}).get("errors"):
            problems.append(f"沙箱错误 {report['harness']['errors']} 条")
        if args.github_summary:
            lines = [
                "## 配方静态分层采集",
                "",
                f"- 最终生效配方：**{lay['effective_total']}**（原版 {lay['effective_by_layer'].get('vanilla', 0)} / NeoForge {lay['effective_by_layer'].get('neoforge', 0)} / jar {lay['effective_by_layer'].get('jar', 0)} / data {lay['effective_by_layer'].get('data', 0)} / script {lay['effective_by_layer'].get('script', 0)} / 模组派生 {lay['effective_by_layer'].get('generated', 0)}），{lay['type_count']} 种类型",
                f"- 脚本：{meta.get('serverLoaded', 0)}/{meta.get('serverScripts', 0)} 加载成功，回调 {meta.get('handlers', 0)} 个；新增 {report['harness'].get('addedCalls', 0)}，删除 {lay['removed']}，replaceInput 修改 {lay['modified_by_replace']}",
                f"- 标签：item {report['tags']['final_item']} / fluid {report['tags']['final_fluid']}，脚本标签操作 {report['tags']['tag_ops']}",
                f"- 沙箱错误：{report['harness'].get('errors', 0)}",
            ]
            if problems:
                lines.append("- **问题**：" + "；".join(problems))
            Path(args.github_summary).parent.mkdir(parents=True, exist_ok=True)
            with open(args.github_summary, "a", encoding="utf-8") as f:
                f.write("\n".join(lines) + "\n")
    log(f"[collect] 完成，用时 {elapsed:.1f}s")
    if args.strict and problems:
        log("[collect] --strict 失败：" + "；".join(problems))
        sys.exit(2)


if __name__ == "__main__":
    main()
