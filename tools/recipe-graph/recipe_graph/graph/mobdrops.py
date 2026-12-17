"""Resolve explicit sources and apply item and mob drop rules."""
import re

from recipe_graph.graph.recipes import resource


def pat_match(value, pat):
    if pat is None or pat == "*":
        return True
    if isinstance(pat, list):
        return any(pat_match(value, p) for p in pat)
    pat = str(pat)
    if pat == "*":
        return True
    if "*" in pat:
        return re.fullmatch(re.escape(pat).replace(r"\*", ".*"), value) is not None
    return value == pat


def find_ignore_rule(rules, mob, item):
    for rule in rules or []:
        if isinstance(rule, str):
            rule = {"item": rule}
        if not isinstance(rule, dict):
            continue
        if pat_match(item, rule.get("item")) and pat_match(mob, rule.get("mob")):
            return rule
    return None


def parse_source_specs(specs, tags):
    out = set()
    for s in specs or []:
        s = str(s).strip()
        if not s:
            continue
        if s.startswith("#"):
            body = s[1:]
            kind = "item"
            if body.startswith("fluid:"):
                kind, body = "fluid", body[len("fluid:"):]
            elif body.startswith(("chem:", "chemical:")):
                kind, body = "chemical", body.split(":", 1)[1]
            elif body.startswith("item:"):
                body = body[len("item:"):]
            out.update(resource(x, kind) for x in tags.get(kind, {}).get(body, []))
            continue
        for prefix in ("item:", "fluid:", "chemical:", "chem:"):
            if s.startswith(prefix):
                s = resource(s[len(prefix):], prefix[:-1])
                break
        out.add(s)
    return out
