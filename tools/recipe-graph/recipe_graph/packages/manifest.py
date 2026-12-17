"""Data-only packages. Do not import the profile, adapters or plugins here."""
import hashlib
import json
from pathlib import Path
import re

SCHEMA = 1
LOCK = "packs.lock.json"
MAX_PACKAGE = 256 * 1024
MAX_LOCK = 4 * 1024 * 1024
ID = re.compile(r"[a-z][a-z0-9_-]{0,63}")
MOD = re.compile(r"[a-z][a-z0-9_]{0,63}")
VERSION = re.compile(r"(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}")
RESOURCE = re.compile(r"[a-z0-9_.-]+:[a-z0-9_.-]+(?:/[a-z0-9_.-]+)*")
FIELD = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,63}")
FOLDERS = {"rules": "rules", "extension": "extensions"}
COMMON = {"schema", "kind", "id", "version", "author", "license", "description"}
RESERVED = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])")


def require(valid, reason):
    if not valid:
        raise ValueError(reason)


def unique(pairs):
    result = {}
    for k, v in pairs:
        require(k not in result, f"JSON 键重复 {k}")
        result[k] = v
    return result


def read(path, limit=MAX_PACKAGE):
    with Path(path).open("rb") as stream:
        data = stream.read(limit + 1)
    require(len(data) <= limit, f"{path} 超过 {limit} 字节")
    try:
        return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique)
    except RecursionError as exc:
        raise ValueError(f"{path} 的 JSON 嵌套过深") from exc


def canonical(doc):
    return json.dumps(doc, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def digest(doc):
    return hashlib.sha256(canonical(doc)).hexdigest()


def text(value, size=256):
    return (isinstance(value, str) and 0 < len(value) <= size and value.strip() == value
            and all(c.isprintable() for c in value))


def resource(value):
    return (text(value) and RESOURCE.fullmatch(value) and
            not {".", ".."}.intersection(value.replace(":", "/").split("/")))


def names(values, check, key):
    require(isinstance(values, list) and 0 < len(values) <= 512 and all(check(x) for x in values)
            and len(set(values)) == len(values), f"{key} 必须是非空、无重复的有效名称列表")


def validate(doc):
    require(isinstance(doc, dict) and COMMON <= doc.keys(), f"规则包缺少字段，必填字段为 {sorted(COMMON)}")
    require(type(doc["schema"]) is int and doc["schema"] == SCHEMA, "不支持的规则包 schema")
    for key in COMMON - {"schema"}:
        require(text(doc[key], 512 if key == "description" else 96), f"无效的 {key}")
    require(ID.fullmatch(doc["id"]) and not RESERVED.fullmatch(doc["id"]), "无效的规则包 id")
    require(VERSION.fullmatch(doc["version"]), "version 必须是 x.y.z")
    kind = doc["kind"]
    require(kind in FOLDERS, "kind 只能是 rules 或 extension")
    extra = doc.keys() - COMMON
    if kind == "rules":
        require(extra and extra <= {"targets", "aliases", "machinesByType"}, "只允许添加目标、别名或机器条件")
        if "targets" in doc:
            names(doc["targets"], resource, "targets")
        for key in ("aliases", "machinesByType"):
            if key not in doc:
                continue
            table = doc[key]
            require(isinstance(table, dict) and table, f"无效的 {key}")
            for name, value in table.items():
                require(resource(name), f"无效的资源 ID {name}")
                if key == "aliases":
                    labels = value if isinstance(value, dict) else {"zh_cn": value}
                    require(labels and labels.keys() <= {"zh_cn", "en_us"}
                            and all(text(v, 96) and not any(c in v for c in "<>") for v in labels.values()),
                            f"无效的别名 {name}")
                else:
                    names(value, resource, f"machinesByType.{name}")
    else:
        require(extra == {"mod", "recipes"}, "模组扩展只接受 mod 和 recipes")
        require(text(doc["mod"]) and MOD.fullmatch(doc["mod"]), "无效的 mod")
        require(isinstance(doc["recipes"], dict) and doc["recipes"], "模组扩展缺少 recipes")
        for typ, fields in doc["recipes"].items():
            require(resource(typ) and typ.partition(":")[0] == doc["mod"], "配方命名空间必须与 mod 一致")
            require(isinstance(fields, dict) and fields.keys() == {"inputs", "outputs"}, "必须同时提供 inputs 和 outputs")
            for key in ("inputs", "outputs"):
                names(fields[key], lambda x: text(x) and FIELD.fullmatch(x) and x != "type", f"{typ}.{key}")
            require(not set(fields["inputs"]).intersection(fields["outputs"]), "输入和输出不能共用同一个字段")
    require(len(canonical(doc)) <= MAX_PACKAGE, "单个规则包过大")
    return doc


def entry(doc):
    return {"manifest": validate(doc), "sha256": digest(doc)}


def check_lock(data):
    require(isinstance(data, dict) and data.keys() == {"schema", "packages"}
            and type(data["schema"]) is int and data["schema"] == SCHEMA
            and isinstance(data["packages"], dict), "无效的规则包锁文件")
    owners = {}
    for key, item in data["packages"].items():
        require(isinstance(item, dict) and item.keys() == {"sha256", "manifest"}, f"无效的锁定记录 {key}")
        doc = validate(item["manifest"])
        require(doc["id"] == key and digest(doc) == item["sha256"], f"锁定记录校验失败 {key}")
        for field in ("aliases", "machinesByType", "mod"):
            for name in ([doc[field]] if field == "mod" and field in doc else doc.get(field, {})):
                prev = owners.setdefault((field, name), key)
                require(prev == key, f"{name} 同时由 {prev} 和 {key} 声明")
    return data


def load_lock(path):
    return check_lock(read(path, MAX_LOCK))


def summary(item):
    doc = item["manifest"]
    return {**{key: doc[key] for key in sorted(COMMON - {"schema"})}, "sha256": item["sha256"]}
