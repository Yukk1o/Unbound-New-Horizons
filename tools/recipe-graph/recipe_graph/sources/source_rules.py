"""Distinguish missing inputs from machine-only sources before equipment is attached."""
from recipe_graph.adapters import ACTIVE
from collections import Counter
from recipe_graph.extensions import for_type


def classify(rows, records, allowed, enabled=None):
    """Run after structure attachment. Preserve producers even when a route lacks evidence."""
    lookup = {rec["id"]: rec for rec in records}
    decisions = {}
    for row in rows:
        rid, kind = row["id"], row["type"]
        record = lookup.get(row.get("source", rid))
        if not record:
            continue
        raw = record["json"]
        provider = for_type(kind) if enabled is None else enabled.get(kind.partition(":")[0])
        if kind in getattr(provider, "MATERIAL_CRAFT", ()) and not row.get("testedGrid"):
            row["blockedReason"] = ("匠魂部件试配通过，通用物品 ID 不区分材料，仅采信单独核实的材料分支" if record.get("materialSampleMatched")
                                    else "匠魂材料类型与部件匹配待核对")
            continue
        if any(not slot.get("machine") for slot in row["inputs"]):
            continue
        blocked = getattr(provider, "BLOCKED", {})
        decision = provider.zero_input(kind, row, raw) if hasattr(provider, "zero_input") else None
        if decision:
            status, note = decision
        elif kind in allowed and kind not in blocked:
            status, note = "explicit", "配置已声明该类型无需原料"
        else:
            status = "blocked"
            note = blocked.get(kind, "原料或生产条件未解析")
            row["blockedReason"] = note
        decisions[rid] = dict(type=kind, status=status, reason=note)
    return {"counts": dict(Counter(d["status"] for d in decisions.values())), "recipes": decisions}
