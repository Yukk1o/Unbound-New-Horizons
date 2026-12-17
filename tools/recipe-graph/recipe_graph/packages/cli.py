"""Validate contributions and create portable locks without loading code from them."""
import argparse
import json
import os
from pathlib import Path
import tempfile

from .manifest import FOLDERS, LOCK, MAX_LOCK, SCHEMA, check_lock, entry, load_lock, read, require, summary


def catalog(root):
    require(root.is_dir() and not root.is_symlink(), f"找不到投稿目录 {root}")
    packages = []
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        require(not path.is_symlink() and path.resolve().is_relative_to(root.resolve()), f"不接受链接 {rel}")
        if path.is_dir():
            continue
        require(path.is_file(), f"不接受特殊文件 {rel}")
        if rel.as_posix() == "README.md":
            continue
        require(path.name == "pack.json", f"投稿只接受 pack.json 文件 {rel}")
        item = entry(read(path))
        doc = item["manifest"]
        expected = Path(FOLDERS[doc["kind"]], doc["id"], doc["version"], "pack.json")
        require(rel.as_posix() == expected.as_posix(), f"{rel} 应放在 {expected}")
        packages.append({"path": rel.as_posix(), **summary(item)})
    require(packages, "投稿目录中没有规则包")
    return packages


def install(source, folder, expected=None, replace=False):
    item = entry(read(source))
    require(expected is None or item["sha256"] == expected, "规则包 SHA-256 不匹配")
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / LOCK
    require(not path.is_symlink(), "锁文件不能是链接")
    data = load_lock(path) if path.exists() else {"schema": SCHEMA, "packages": {}}
    doc = item["manifest"]
    key = doc["id"]
    prior = data["packages"].get(key)
    if prior and prior != item:
        require(prior["manifest"]["version"] != doc["version"], "同一版本的内容已更改，必须更新版本号")
        require(replace and prior["manifest"]["kind"] == doc["kind"], "切换已锁定版本需要 --replace，且类型必须一致")
    data["packages"][key] = item
    content = (json.dumps(check_lock(data), ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode()
    require(len(content) <= MAX_LOCK, "规则包锁文件过大")
    if prior != item:
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as stream:
            tmp = Path(stream.name)
            stream.write(content)
        try:
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)
    return {"lock": str(path), **summary(item)}


def main(argv):
    parser = argparse.ArgumentParser(description="本地导入或校验声明式规则包与模组扩展")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, help_text in [("validate", "检查单个 pack.json"), ("catalog", "校验整个投稿目录并输出目录索引"),
                            ("list", "校验并列出锁文件中的规则包"), ("import", "导入 pack.json 到指定目录的锁文件")]:
        command = commands.add_parser(name, help=help_text)
        command.add_argument("path", type=Path)
    command.add_argument("--into", required=True, type=Path)
    command.add_argument("--sha256", help="按规范 JSON 内容校验")
    command.add_argument("--replace", action="store_true", help="允许切换同一包的版本")
    args = parser.parse_args(argv)
    try:
        if args.command == "import":
            result = install(args.path, args.into, args.sha256, args.replace)
        elif args.command == "catalog":
            result = catalog(args.path)
        elif args.command == "validate":
            result = summary(entry(read(args.path)))
        else:
            result = [summary(item) for item in load_lock(args.path)["packages"].values()]
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
