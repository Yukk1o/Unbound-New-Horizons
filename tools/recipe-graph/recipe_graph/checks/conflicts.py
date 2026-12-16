"""Find a concrete input accepted by two effective recipes in one matching domain."""
from collections import Counter, defaultdict
from dataclasses import dataclass

SHAPED = "minecraft:crafting_shaped"
SHAPELESS = "minecraft:crafting_shapeless"
COOKING = {"minecraft:" + k for k in ("smelting", "blasting", "smoking", "campfire_cooking")}
MEK = {"mekanism:" + k for k in ("crushing", "enriching", "smelting")}
SMITH = "minecraft:smithing_transform"


@dataclass
class Rule:
    rid: str
    domain: str
    grid: tuple
    width: int
    count: int
    output: tuple

    @property
    def slots(self):
        return tuple(x for x in self.grid if x)


def parse(row, tags):
    kind, body = row["type"], row.get("json")
    if kind not in COOKING | MEK | {SHAPED, SHAPELESS, SMITH}:
        return None
    # Callers pass effective records after data-pack load conditions have been evaluated.
    if not isinstance(body, dict) or body.get("conditions"):
        raise ValueError

    def ingredient(value):
        if isinstance(value, list):
            if value:
                return frozenset().union(*(ingredient(v) for v in value))
        if isinstance(value, dict):
            if value.get("type") == "neoforge:difference" and set(value) == {"type", "base", "subtracted"}:
                result = ingredient(value["base"]) - ingredient(value["subtracted"])
                if result:
                    return result
            if set(value) == {"item"} and isinstance(value["item"], str):
                return frozenset([value["item"]])
            if set(value) == {"tag"}:
                values = tags.get(value["tag"])
                if values and all(isinstance(v, str) and not v.startswith("#") for v in values):
                    return frozenset(values)
        raise ValueError

    def number(x):
        if type(x) not in (float, int) or x < 1 or int(x) != x:
            raise ValueError
        return int(x)

    width, count, domain = 0, 1, kind
    if kind == SHAPED:
        pattern = [line for line in body["pattern"]]
        while pattern and not pattern[0].strip():
            pattern.pop(0)
        while pattern and not pattern[-1].strip():
            pattern.pop()
        if not pattern or len({len(line) for line in pattern}) != 1:
            raise ValueError
        cols = [i for line in pattern for i, ch in enumerate(line) if ch != " "]
        left, right = min(cols), max(cols) + 1
        width, domain = right - left, "minecraft:crafting"
        if width > 3 or len(pattern) > 3:
            raise ValueError
        grid = tuple(ingredient(body["key"][ch]) if ch != " " else None
                     for line in pattern for ch in line[left:right])
    elif kind == SHAPELESS:
        domain = "minecraft:crafting"
        grid = tuple(ingredient(v) for v in body["ingredients"])
        if not 1 <= len(grid) <= 9:
            raise ValueError
    elif kind == SMITH:
        grid = tuple(ingredient(body[k]) for k in ("template", "base", "addition"))
    elif kind in MEK:
        stack = dict(body["input"])
        count = number(stack.pop("count", 1))
        grid = (ingredient(stack),)
    else:
        grid = (ingredient(body["ingredient"]),)
    result = body["output" if kind in MEK else "result"]
    if isinstance(result, str):
        result = {"id": result}
    if not isinstance(result, dict) or set(result) - {"id", "count"} or not isinstance(result["id"], str):
        raise ValueError
    return Rule(row["id"], domain, grid, width, count, (result["id"], number(result.get("count", 1))))


def mirror(rule):
    return tuple(cell for i in range(0, len(rule.grid), rule.width)
                 for cell in reversed(rule.grid[i:i + rule.width]))


def equivalent(a, b):
    if a.count != b.count or a.width != b.width:
        return False
    if a.width:
        return a.grid == b.grid or a.grid == mirror(b)
    if a.domain == "minecraft:crafting":
        return Counter(a.grid) == Counter(b.grid)
    return a.grid == b.grid


def witness(a, b):
    # Match the shapeless side by augmenting paths so an early broad tag cannot
    # steal the only possible slot for a later exact ingredient.
    if b.width and not a.width:
        a, b = b, a
    if b.width or a.domain != "minecraft:crafting":
        if a.width != b.width or len(a.grid) != len(b.grid):
            return
        variants = [b.grid]
        if b.width:
            variants.append(mirror(b))
        for variant in variants:
            if all((x is y is None) or (x and y and not x.isdisjoint(y)) for x, y in zip(a.grid, variant)):
                return [min(x & y) if x else None for x, y in zip(a.grid, variant)]
        return
    left, right = a.slots, b.slots
    owners = {}

    def match(i, seen):
        for j, candidate in enumerate(right):
            if j in seen or left[i].isdisjoint(candidate):
                continue
            seen.add(j)
            if j not in owners or match(owners[j], seen):
                owners[j] = i
                return True
        return False

    if all(match(i, set()) for i in range(len(left))):
        pairs = {i: min(left[i] & right[j]) for j, i in owners.items()}
        it = iter(pairs[i] for i in range(len(left)))
        return [next(it) if x else None for x in a.grid]


def identity(row, base, aliases):
    if row["kind"] == "conflict":
        base.update({k: row[k] for k in ("domain", "width", "counts", "outputs", "overlap")})
        if "process" in row:
            base["process"] = row["process"]
        base["recipes"] = [aliases.get(k, k) for k in row["recipes"]]
    return base


def scan(records, tags, aliases=None, *, registries=None, enabled=()):
    aliases = aliases or {}
    index, rows, skipped = defaultdict(set), [], Counter()
    rules = []
    for row in sorted(records, key=lambda r: (aliases.get(r["id"], r["id"]), r["id"])):
        try:
            rule = parse(row, tags)
        except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
            skipped[row["type"]] += 1
            continue
        if not rule:
            continue
        bucket = (rule.domain, len(rule.slots))
        # Every valid match must contain one member of the rarest slot.
        anchor = min(rule.slots, key=lambda s: sum(len(index.get((bucket, x), ())) for x in s))
        candidates = set().union(*(index.get((bucket, x), ()) for x in anchor))
        for i in sorted(candidates):
            other = rules[i]
            if (other.output, other.count) == (rule.output, rule.count):
                continue
            if grid := witness(other, rule):
                rows.append({"overlap": "exact" if equivalent(other, rule) else "partial",
                             "kind": "conflict", "item": other.output[0], "domain": rule.domain,
                             "recipes": [other.rid, rule.rid], "inputs": grid,
                             "width": other.width or rule.width, "counts": [other.count, rule.count],
                             "outputs": [list(other.output), list(rule.output)]})
        for x in set().union(*rule.slots):
            index[bucket, x].add(len(rules))
        rules.append(rule)
    stats = {"parsed": len(rules), "total": len(records)}
    if registries is not None and enabled:
        from recipe_graph.checks import process_conflicts
        extra, parsed, rejected = process_conflicts.scan(records, registries, enabled, aliases)
        rows.extend(extra)
        skipped.update(rejected)
        stats["extensions"] = parsed
        stats["parsed"] += sum(parsed.values())
    stats["skipped"] = dict(skipped)
    return rows, stats


def sample(row):
    if "process" in row:
        process = row["process"]
        if (row["overlap"] != "exact" or not row["domain"].startswith(("mmcr:", "mbd2:"))
                or any(role != ["input", "input"] for role in process["roles"])
                or any(x.startswith("chem:") for x in row["inputs"])
                or (row["domain"].startswith("mmcr:") and any(x.startswith("fluid:") for x in row["inputs"]))
                or any("tier" in c for c in process["conditions"])):
            return None
        return {"domain": row["domain"], "materials": list(row["inputs"]),
                "amounts": [a for a, _ in process["amounts"]],
                "energy": process["conditions"][0].get("fePerTick", 0)}
    grid = list(row["inputs"])
    width = row["width"] or min(3, len(grid))
    grid.extend([None] * (-len(grid) % width))
    return {"domain": row["domain"], "grid": grid, "width": width, "count": max(row["counts"])}


def samples(records, tags, *, registries=None, enabled=(), targets=None):
    cases = []
    for row in scan(records, tags, registries=registries, enabled=enabled)[0]:
        if targets is not None and row["overlap"] == "exact":
            results = row.get("process", {}).get("results", [row["outputs"]])
            targets.update(item for group in results for item, _ in group
                           if not item.startswith(("fluid:", "chem:", "#")))
        if "process" in row or row["domain"] in {"minecraft:crafting", "mekanism:crushing"}:
            case = sample(row)
            if case and case not in cases:
                cases.append(case)
                if len(cases) == 512:
                    break
    return cases
