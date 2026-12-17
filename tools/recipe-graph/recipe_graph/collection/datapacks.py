"""Static subset for declared 1.21.1 data directories, without pack snapshots."""
import json
import re

from recipe_graph.collection.collect import expand_tags, merge_tag_layers, scan_kubejs_data
from recipe_graph.extensions import activate, select


def collect(cfg, out):
    names = cfg.get("mods", [])
    if not isinstance(names, list) or any(not isinstance(x, str) or not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", x)
                                          for x in names):
        raise ValueError("mods 应为模组 ID 列表")
    mods = {x: {"id": x} for x in sorted({"minecraft", "neoforge", *names})}
    keys = select(mods)
    plugins = activate(keys)
    records, tags, layers = {}, [], []
    for index, root in enumerate(cfg["dataPacks"]):
        if not (root / "data").is_dir():
            raise ValueError(f"第 {index + 1} 层缺少 data 目录 {root}")
        data, stats = scan_kubejs_data(root, mods, strict_data=True)
        errors = {k: n for k, n in stats.items() if k.endswith(("_bad_json", "_no_type", "_unsupported")) or k.startswith("legacy_")}
        if errors:
            raise ValueError(f"第 {index + 1} 层含无效或不支持的 1.21.1 数据 {errors}")
        layers.append({"index": index, **stats, "overrides": sorted(data["recipes"].keys() & records.keys())})
        for rid, record in data["recipes"].items():
            records[rid] = dict(record, id=rid, layer="data", file=f"{index}/data/{record['file']}")
        tags.append(data["tags"])
    if not records:
        raise ValueError("没有读到配方，需要 data/<namespace>/recipe/**/*.json")
    final, unresolved = expand_tags(merge_tag_layers(tags))
    scope = {"source": "static", "input": "datapacks", "layers": layers,
             "recipes": len(records), "unresolvedTags": unresolved,
             "notScanned": ["mod_jars", "kubejs_scripts", "world", "entity_loot", "server"]}
    export = {"meta": scope, "extensions": keys, "plugins": plugins, "recipes": list(records.values()),
              "tags": final, "mobDrops": {"items": {}, "scanned": False}}
    out.mkdir(parents=True, exist_ok=True)
    for name, doc in [(cfg["exportFile"], export), ("tags_final.json", final), ("mods.json", mods),
                      ("collect_report.json", scope)]:
        (out / name).write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", "utf8")
    print(f"datapacks · {len(layers)} 层 · {len(records)} 条配方。未采集 JAR、脚本、世界来源和实体掉落。", flush=True)
