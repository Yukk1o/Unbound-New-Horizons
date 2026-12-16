"""Evaluate observed merchant offers without making them production edges."""
from collections import Counter, defaultdict
from math import ceil

TRADER = "minecraft:wandering_trader"


def by_output(scan):
    offers = defaultdict(list)
    for offer in scan.get("offers", []):
        offers[offer["result"][0]].append(offer)
    return offers


def level_plan(scan, offer, variant, routes):
    """A witness using compatible offers and replenishment at the same workstation."""
    tier = offer["tier"]
    thresholds = scan.get("thresholds", [])
    if tier == 1:
        return []
    if len(thresholds) < tier or any(a >= b for a, b in zip(thresholds, thresholds[1:tier])):
        return None
    options = [o for o in scan["offers"] if o["merchant"] == offer["merchant"]
               and variant in o["variants"] and o.get("xp", 0) > 0 and o.get("uses", 0) > 0
               and all(item in routes for item, _ in o["costs"])]
    plan, xp = [], 0
    for level in range(1, tier):
        if xp >= thresholds[level]:
            continue
        possible = [o for o in options if o["tier"] <= level]
        if not possible:
            return None
        step = max(possible, key=lambda o: (o["xp"], o["uses"]))
        times = ceil((thresholds[level] - xp) / step["xp"])
        xp += times * step["xp"]
        plan.append({"level": level, "offer": step, "times": times, "xp": xp})
    return plan


def check_offer(scan, offer, villages, routes):
    """Routes already exclude the target and every member of the direct prerequisite."""
    name = offer["merchant"]
    missing = [key for key, _ in offer["costs"] if key not in routes]
    row = {"offer": offer, "missing": missing, "issues": [], "leveling": []}
    issues = row["issues"]
    if missing:
        issues.append("付款物品未推导出")
    if name == TRADER:
        if not (scan.get("mobSpawning") and scan.get("traderSpawning")
                and "@dim/minecraft:overworld" in routes):
            issues.append("流浪商人生成规则或主世界入口未满足")
    else:
        stations = scan.get("stations", {}).get(name, [])
        row["stations"] = stations
        row["station"] = next((s for s in stations if s in routes), None)
        if not row["station"]:
            issues.append("职业工作站未推导出" if stations else "职业工作站未知")
        for village in villages:
            variant = village["variant"]
            if variant not in offer["variants"] or "@dim/" + village["dimension"] not in routes:
                continue
            row["village"] = village
            plan = level_plan(scan, offer, variant, routes)
            if plan is not None:
                row["leveling"] = plan
                break
        else:
            issues.append("升级所需交易未推导出" if "village" in row else "未找到可进入的对应村庄模板")
    costs = Counter()
    for step in [*row["leveling"], {"offer": offer, "times": 1}]:
        for item, count in step["offer"]["costs"]:
            costs[item] += int(count) * step["times"]
    row["costs"] = dict(costs)
    return row
