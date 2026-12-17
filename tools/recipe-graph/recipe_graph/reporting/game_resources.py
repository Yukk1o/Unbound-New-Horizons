"""Make a local HTML copy with names and item thumbnails from a Minecraft installation."""
import argparse
import json
from pathlib import Path
import re
import subprocess

from recipe_graph.paths import SETTINGS, TOOL_DIR
from recipe_graph.reporting import offline


def options(parser):
    parser.add_argument("--game-dir", type=Path, action="append", default=[], help="本地游戏或实例目录，可重复")
    parser.add_argument("--client", type=Path, help="指定与整合包版本一致的客户端 JAR")
    parser.add_argument("--asset-index", type=Path, help="指定 assets/indexes/ 下的语言资源索引")
    parser.add_argument("--resource-pack", type=Path, action="append", default=[], help="资源包 ZIP 或展开目录，可重复")


def from_args(args):
    return dict(roots=args.game_dir, client=args.client, index=args.asset_index, packs=args.resource_pack)


def forward(args):
    flags = []
    for name in ("game_dir", "client", "asset_index", "resource_pack"):
        values = getattr(args, name)
        for value in values if isinstance(values, list) else [values]:
            if value:
                flags.extend(["--" + name.replace("_", "-"), value])
    return flags


def sources(roots, client=None, index=None, packs=()):
    """Only enumerate selected resource subdirectories. Never crawl worlds or logs."""
    files = []

    def add(local, path, *, explicit=False):
        if local.is_file():
            files.append(dict(local=str(local.resolve()), path=path, explicit=explicit))

    def loose(folder, prefix, *, explicit=False):
        if not folder.is_dir():
            return
        for namespace in sorted(folder.iterdir()):
            if not namespace.is_dir():
                continue
            for lang in ("en_us", "zh_cn"):
                local = namespace / "lang" / f"{lang}.json"
                add(local, prefix + local.relative_to(folder).as_posix(), explicit=explicit)
            for kind, ext in (("models", "*.json"), ("hilt/fluid_texture", "*.json"), ("textures", "*.png")):
                for local in sorted((namespace / kind).rglob(ext)):
                    add(local, prefix + local.relative_to(folder).as_posix(), explicit=explicit)

    for root in roots:
        if not root.is_dir():
            raise ValueError(f"游戏目录不存在 · {root}")
        if (root / "overrides" / "mods").is_dir() and not (root / "mods").is_dir():
            root = root / "overrides"
        mods = root if root.name == "mods" else root / "mods"
        for mod in sorted(mods.glob("*.jar")):
            add(mod, "mods/" + mod.name)
        for mod in sorted((root / "patched-mods").glob("*.jar")):
            add(mod, "mods/" + mod.name)
        if not client:
            add(root / (root.name + ".jar"), root.name + ".jar")
            for jar in sorted((root / "versions").glob("*/*.jar")):
                if jar.stem == jar.parent.name:
                    add(jar, jar.relative_to(root).as_posix())
        assets = root if root.name == "assets" else root / "assets"
        loose(assets, "assets/", explicit=(root / "pack.mcmeta").is_file())
        loose(root / "kubejs/assets", "kubejs/assets/")
        if not index:
            index_dir = assets / "indexes"
            # 1.21.1 uses index 17. Other profiles can specify their own asset index.
            asset_id = SETTINGS.get("assetIndex")
            if asset_id is not None and re.fullmatch(r"[\w.-]+", str(asset_id)):
                candidate = index_dir / f"{asset_id}.json"
                if candidate.is_file():
                    index = candidate
            elif index_dir.is_dir():
                indices = list(index_dir.glob("*.json"))
                if len(indices) == 1:
                    index = indices[0]
    if client:
        if not client.is_file() or client.suffix.lower() != ".jar":
            raise ValueError("--client 需要本地客户端 JAR")
        add(client, client.name)
    if index:
        if not index.is_file() or index.stat().st_size > 8 * 1024 * 1024:
            raise ValueError("无效的语言索引")
        add(index, "assets/indexes/" + index.name)
        manifest = json.loads(index.read_text("utf-8-sig"))
        if not isinstance(manifest, dict) or not isinstance(manifest.get("objects"), dict):
            raise ValueError("语言索引缺少 objects 映射")
        for lang in ("zh_cn", "en_us"):
            entry = manifest["objects"].get(f"minecraft/lang/{lang}.json")
            key = entry.get("hash") if isinstance(entry, dict) else None
            if isinstance(key, str) and re.fullmatch(r"[0-9a-f]{40}", key):
                part = f"objects/{key[:2]}/{key}"
                add(index.parent.parent / part, "assets/" + part)
    for pack in packs:
        if pack.is_dir():
            loose(pack / "assets", "assets/", explicit=True)
        elif pack.is_file() and pack.suffix.lower() == ".zip":
            add(pack, pack.name, explicit=True)
        else:
            raise ValueError("--resource-pack 需要本地资源包 ZIP 或目录")
    return files


def load(data, **params):
    files = sources(**params)
    if not files:
        raise ValueError("没有找到游戏资源，请检查实例目录、mods 或客户端 JAR")
    # Send the graph identifiers needed for matching, without report diagnostics.
    graph = dict(recipes=data["recipes"], drops=data["drops"], views=data["views"],
                 questReport=dict(book=data.get("questReport", {}).get("book", {})))
    request = dict(data=graph, version=SETTINGS.get("minecraft"), files=files)
    command = ["node", TOOL_DIR / "js/game_resources.cjs"]
    run = subprocess.run(command, input=offline.encode(request).encode("utf8"), stdout=subprocess.PIPE, check=True)
    result = json.loads(run.stdout)
    if not result["icons"] and not any(result["names"].values()):
        raise ValueError(f"没有匹配到图中的物品名称或贴图 · {result['issues']}")
    print(f"[resources] 贴图 {len(result['icons'])}/{result['stats']['items']} · "
          f"中文名 {len(result['names']['zh_cn'])} · 英文名 {len(result['names']['en_us'])} · "
          f"跳过 {result['issues'] or '无'}")
    return result


def main():
    from recipe_graph.reporting.diagnose import read_report
    from recipe_graph.reporting.visualize import html_page

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, help="已有的离线 index.html")
    parser.add_argument("--out", type=Path, help="写入本地副本，默认使用 index.local.html")
    options(parser)
    args = parser.parse_args()
    out = args.out or args.report.with_suffix(".local.html")
    if out.resolve() == args.report.resolve() or out.suffix.lower() != ".html":
        parser.error("请选择与输入不同的 .html 输出文件")
    try:
        data = read_report(args.report)
        extras = offline.read_block(args.report, offline.START) or {}
        assets = load(data, **from_args(args))
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))
    page = html_page(data, extras, assets)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf8")
    print(out)


if __name__ == "__main__":
    main()
