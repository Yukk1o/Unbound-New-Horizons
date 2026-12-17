"""Read pack data from loose jars, zip distributions and declared nested jars."""
from collections import Counter
import io
import json
from pathlib import Path
import zipfile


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
