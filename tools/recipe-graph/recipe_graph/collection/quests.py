"""Read the FTB Quests SNBT subset used in pack chapters, without running scripts."""
from recipe_graph.paths import DATA_DIR
import argparse
import ast
import json
import re
import zipfile
from pathlib import Path

TOKEN = re.compile(r'''(?:\s+|//[^\n]*|/\*.*?\*/)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{}\[\]:,]|[^\s{}\[\]:,"']+''', re.S)


def parse(text):
    tokens, end = [], 0
    for match in TOKEN.finditer(text.lstrip("\ufeff")):
        if match.start() != end:
            raise ValueError(f"SNBT 无法解析，位置 {end}")
        end = match.end()
        word = match[0]
        if not word.isspace() and not word.startswith(("//", "/*")):
            tokens.append(word)
    pos = 0

    def take():
        nonlocal pos
        token = tokens[pos]
        pos += 1
        return token

    def scalar(token):
        return ast.literal_eval(token) if token.startswith(("'", '"')) else token

    def read():
        word = take()
        if word not in ("{", "["):
            return scalar(word)
        obj = {} if word == "{" else []
        close = "}" if word == "{" else "]"
        while tokens[pos] != close:
            if word == "{":
                key = scalar(take())
                if take() != ":":
                    raise ValueError(f"字段 {key} 缺少冒号")
                obj[key] = read()
            else:
                obj.append(read())
            if tokens[pos] == ",":
                take()
        take()
        return obj

    result = read()
    if pos != len(tokens):
        raise ValueError("SNBT 存在多余内容")
    return result


def files(path):
    if path.is_file():
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                if "/ftbquests/quests/" in "/" + name and name.endswith(".snbt"):
                    yield name.split("ftbquests/quests/")[-1], z.read(name).decode("utf8")
    else:
        root = next((d.parent for d in path.rglob("chapters") if d.parent.name == "quests"), path)
        for file in root.rglob("*.snbt"):
            yield file.relative_to(root).as_posix(), file.read_text(encoding="utf8")


def task(row):
    kind = row.get("type", "?")
    stack = row.get("item", {})
    if isinstance(stack, str):
        stack = {"id": stack}
    item = stack.get("id")
    components = stack.get("components", {})
    if item == "ftbfiltersystem:smart_filter":
        expr = components.get("ftbfiltersystem:filter", "")
        match = re.fullmatch(r"(?:ftbfiltersystem:)?item_tag\(([^)]+)\)", expr)
        item = "#" + match[1] if match else None
    out = {"type": kind, "count": int(str(row.get("count", 1)).rstrip("LlBbSs"))}
    if item and kind == "item":
        out["item"] = item
    if components:
        out["components"] = components
    if kind in ("dimension", "biome"):
        out["value"] = row.get(kind)
    return out


def load_book(path):
    book, titles, chapters, order = {}, {}, {}, {}
    for name, text in files(path):
        if name == "lang/zh_cn.snbt":
            titles.update(dict(re.findall(r'(?m)^\s*((?:quest|chapter)\.[\w]+\.title):\s*"([^"\n]*)"', text)))
        elif name.startswith("chapters/"):
            try:
                ch = parse(text)
            except (ValueError, SyntaxError, IndexError) as error:
                raise ValueError(f"{name}: {error}") from error
            order[ch["id"]] = int(str(ch.get("order_index", len(order))).rstrip("Ll"))
            chapters[ch["id"]] = ch.get("title", ch["id"])
            for q in ch.get("quests", []):
                key = q["id"]
                if key in book:
                    raise ValueError(f"重复任务 {key}")
                book[key] = {"chapter": ch["id"], "title": q.get("title", ""),
                             **{axis: float(str(q[axis]).rstrip("dDfF")) for axis in ("x", "y") if axis in q},
                             "parents": q.get("dependencies", []),
                             "tasks": [task(t) for t in q.get("tasks", [])],
                             "rewards": [task(t) for t in q.get("rewards", []) if t.get("type") == "item"]}
    if not book:
        raise ValueError("未找到 FTB Quests 章节，请指定整合包 zip 或 quests 目录")
    for key, row in book.items():
        row["title"] = titles.get(f"quest.{key}.title", row["title"])
    return {"order": order, "chapters": {k: titles.get(f"chapter.{k}.title", v) for k, v in chapters.items()}, "quests": book}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("--out", type=Path, default=DATA_DIR / "quests.json")
    args = p.parse_args()
    book = load_book(args.source)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(book, ensure_ascii=False, indent=1), encoding="utf8")
    print(len(book["chapters"]), len(book["quests"]))


if __name__ == "__main__":
    main()
