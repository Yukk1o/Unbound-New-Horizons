"""Translate a checked lock into data used by the existing graph and balance hooks."""
from functools import lru_cache
import os

from .manifest import load_lock, require, resource


def stack(value, output=False):
    if isinstance(value, str):
        return resource(value) or (not output and value.startswith("#") and resource(value[1:]))
    if not isinstance(value, dict):
        return False
    ids = value.keys() - {"count"}
    count = value.get("count", 1)
    return (type(count) is int and 0 < count <= 2**31 - 1 and len(ids) == 1
            and ids <= ({"id", "item"} if output else {"id", "item", "tag"})
            and resource(value[next(iter(ids))]))


class Declared:
    def __init__(self, definitions):
        self.definitions = definitions

    def decode(self, kind, raw):
        spec = self.definitions.get(kind)
        if not spec or not isinstance(raw, dict) or raw.get("type", kind) != kind:
            return
        # Never drop an unrecognized extra reagent, condition or dynamic cost.
        if raw.keys() - {"type"} != set(spec["inputs"] + spec["outputs"]):
            return
        inputs = [raw[k] for k in spec["inputs"]]
        outputs = [raw[k] for k in spec["outputs"]]
        if all(stack(v) for v in inputs) and all(stack(v, True) for v in outputs):
            return inputs, outputs

    def variants(self, rid, kind, raw, parse_slot, dedupe):
        row = {"id": rid, "type": kind, "inputs": [], "outputs": [], "ok": False}
        if decoded := self.decode(kind, raw):
            inputs, outputs = decoded
            for value in inputs:
                count = value.get("count", 1) if isinstance(value, dict) else 1
                row["inputs"].append({"raw": parse_slot(value, "item"), "alts": [], "count": count})
            row.update(outputs=dedupe(x for value in outputs for x in parse_slot(value, "item", True)), ok=True)
        else:
            row["parseIssue"] = "UNSUPPORTED_PACKAGE_SHAPE"
        return [row]

    def balance(self, kind, raw, add):
        if not (decoded := self.decode(kind, raw)):
            return False
        for value in decoded[0]:
            add(value)
        for value in decoded[1]:
            add(value, out=True)
        return True


class Packages:
    def __init__(self, path=None):
        self.targets, self.aliases, self.machines, self.modules, self.hashes = [], {}, {}, {}, {}
        for key, item in sorted(load_lock(path)["packages"].items()) if path else ():
            doc = item["manifest"]
            self.hashes[f"packages/{key}"] = {"sha256": item["sha256"], "version": doc["version"]}
            self.targets.extend(doc.get("targets", []))
            self.aliases.update(doc.get("aliases", {}))
            self.machines.update(doc.get("machinesByType", {}))
            if doc["kind"] == "extension":
                self.modules[doc["mod"]] = Declared(doc["recipes"])

    def bind(self, machines):
        collisions = self.machines.keys() & machines.keys()
        require(not collisions, f"规则包和项目重复声明机器 {sorted(collisions)}")
        return {**machines, **self.machines}


@lru_cache(maxsize=1)
def active():
    from recipe_graph.paths import rule_path
    return Packages(os.environ.get("RECIPE_CI_PACKAGES") or rule_path("packages"))
