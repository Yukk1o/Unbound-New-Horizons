"""Compile display-only metadata. The offline viewer receives text and resource references."""
from collections import defaultdict
import json

from recipe_graph.adapters import ACTIVE
from recipe_graph.extensions import display_hooks
from recipe_graph.paths import rule_path


LANGUAGES = ("zh_cn", "en_us")
FIELDS = {"note", "tool", "input", "toolAmount"}


def bilingual(value):
    return (isinstance(value, dict) and bool(value) and value.keys() <= set(LANGUAGES)
            and all(isinstance(s, str) and s.strip() for s in value.values()))


def read_aliases(path):
    names = json.loads(path.read_text("utf-8-sig"))
    if not isinstance(names, dict) or any(not ((isinstance(v, str) and v.strip()) or bilingual(v))
                                          for v in names.values()):
        raise ValueError("aliases 需要资源 ID 到中文名或 {zh_cn, en_us} 的映射")
    return names


class Display:
    """A short-lived builder, scoped to the extensions recorded in one graph."""

    def __init__(self, data):
        self.data = data
        self.health = data.get("health") or {}
        self.mining = data.get("mining", {})
        self.special = self.health.get("specialSources") or {}
        self.rows = data.get("recipes", {})
        self.by_type = defaultdict(list)
        self.tokens = set()
        for view in data.get("views", {}).values():
            self._collect(view)
        for rid, (kind, slots, outputs, *_) in self.rows.items():
            self.by_type[kind].append(rid)
            self._collect(outputs)
            for slot in slots:
                self._collect(slot[0])
                self._collect(slot[1])
        self.text = {lang: dict(labels={}, processes={}, roles={}, details={}, summary=[], special=[], probes=[], coverage=[])
                     for lang in LANGUAGES}

    def _collect(self, ids):
        self.tokens.update(x for x in ids if isinstance(x, str) and x.startswith("@"))

    def matching(self, prefix):
        for key in sorted(self.tokens):
            if key.startswith(prefix) and len(key) > len(prefix):
                yield key, key[len(prefix):]

    @staticmethod
    def ref(key):
        return {"ref": key}

    def name(self, key, zh, en):
        for lang, text in zip(LANGUAGES, (zh, en)):
            self.text[lang]["labels"][key] = text

    def role(self, key, zh, en):
        for lang, text in zip(LANGUAGES, (zh, en)):
            self.text[lang]["roles"][key] = text

    def process(self, kind, **fields):
        for field, pair in fields.items():
            if field not in FIELDS or len(pair) != 2:
                raise ValueError(f"无效的工艺展示字段 {kind} / {field}")
            for lang, value in zip(LANGUAGES, pair):
                self.text[lang]["processes"].setdefault(kind, {})[field] = value

    def detail(self, rid, zh, en, *, code=None):
        for lang, value in zip(LANGUAGES, (zh, en)):
            self.text[lang]["details"].setdefault(rid, []).append(dict(text=value, code=code))

    def fact(self, zh, en, *, item=None, section="summary", warning=False):
        for lang, value in zip(LANGUAGES, (zh, en)):
            self.text[lang][section].append(dict(text=value, item=item, warning=warning))

    def overrides(self, path):
        # Pack-specific overrides can replace a single field or hide a default note with "".
        doc = json.loads(path.read_text("utf-8-sig"))
        if not isinstance(doc, dict) or not doc.keys() <= set(LANGUAGES):
            raise ValueError("display 只支持按 zh_cn / en_us 声明工艺字段")
        for lang, processes in doc.items():
            if not isinstance(processes, dict):
                raise ValueError(f"display.{lang} 需要工艺 ID 到字段的映射")
            for kind, fields in processes.items():
                if (not isinstance(fields, dict) or not fields.keys() <= FIELDS
                        or not all(isinstance(v, str) for v in fields.values())):
                    raise ValueError(f"无效的 display 字段 {lang} / {kind}")
                self.text[lang]["processes"].setdefault(kind, {}).update(fields)


def defaults(out):
    for key, zh, en in (
        ("recipe_graph:mine", "自然采掘", "Mine a natural block"),
        ("recipe_graph:salvage", "遗迹拆取", "Salvage from a structure"),
        ("recipe_graph:travel", "前往维度", "Travel to a dimension"),
        ("recipe_graph:fill", "装桶", "Fill a bucket"),
        ("recipe_graph:drain", "倒出并返还空桶", "Drain and return the bucket"),
        ("recipe_graph:build", "多方块建造", "Build a multiblock"),
        ("recipe_graph:upgrade", "原地升级与采回", "Upgrade in place and recover"),
        ("recipe_graph:water_wash", "丢水洗净", "Wash in water"),
        ("recipe_graph:cauldron_wash", "炼药锅洗净", "Wash in a cauldron"),
        ("@ability/silk_touch", "精准采集（需确认）", "Silk Touch (unverified)"),
    ):
        out.name(key, zh, en)
    out.process("recipe_graph:water_wash", tool=("水环境", "Water"), toolAmount=("不消耗", "Not consumed"))
    out.process("recipe_graph:upgrade", tool=("采回工具", "Recovery tool"))
    out.process("recipe_graph:build", tool=("成型工具", "Formation tool"), input=("建造材料", "Building material"))
    for key in ("recipe_graph:mine", "recipe_graph:salvage"):
        out.process(key, tool=("采掘条件", "Mining requirement"))
    for key, dim in out.matching("@dim/"):
        out.name(key, "入口未配置 · " + dim, "No entry configured · " + dim)
        out.role(key, "所在维度", "Dimension")
    dim_names = {key: v["name"] for key, v in out.data.get("questReport", {}).get("dimensions", {}).items()
                 if v.get("name")}
    for dim, title in {**dim_names, **out.mining.get("dimensions", {})}.items():
        out.name("@dim/" + dim, title, out.ref(dim))
    for key, item in out.matching("@ability/mine/"):
        out.name(key, ["采掘等级未确认 · ", out.ref(item)], ["Mining tier unverified · ", out.ref(item)])
    for key, structure in out.data.get("structures", {}).items():
        if structure.get("name") and structure["name"] != key:
            out.text["zh_cn"]["labels"][key] = structure["name"]
        out.name("@built/" + key, ["多方块 · ", out.ref(key)], ["Multiblock · ", out.ref(key)])
    for mod, state in out.mining.get("extensions", {}).items():
        if isinstance(state, dict) and state.get("skip"):
            out.fact(state["skip"], [mod, " · ", state["skip"]], warning=True)


def build(data, *, overrides=None):
    out = Display(data)
    defaults(out)
    # No mod names are inferred from recipe IDs or from the machine running the viewer.
    for describe in display_hooks(out.health):
        describe(out)
    if ACTIVE.describe:
        ACTIVE.describe(out)
    path = overrides or rule_path("display")
    if path:
        out.overrides(path)
    return out.text
