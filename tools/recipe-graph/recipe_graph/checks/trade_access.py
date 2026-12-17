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


def transaction_stocks(receipts):
    """Minimal starting stacks for this exact order, crediting only earlier payouts."""
    stock, need = Counter(), Counter()
    for step in receipts:
        key, count = step["cost"]
        stock[key] -= int(count)
        if stock[key] < 0:
            need[key] -= stock[key]
            stock[key] = 0
        out, amount = step["result"]
        stock[out] += int(amount)
    return dict(need), dict(+stock)


def opening_stock(receipts):
    return transaction_stocks(receipts)[0]


def purchase_stock(sample):
    """Only retain sold stacks still present after the final payment."""
    initial, final = transaction_stocks(sample["payments"] + sample["sales"])
    sold = Counter()
    for step in sample["sales"]:
        item, count = step["result"]
        sold[item] += int(count)
    return initial, dict(sold & Counter(final))


def purchase_proofs(scan, check, count, villages, routes):
    """Match actual consecutive offers on one merchant, with no restock or level injection."""
    offer = check["offer"]
    item = offer["result"][0]
    proofs = []
    for trial in scan.get("trials", []):
        if trial.get("error") or trial["merchant"] != offer["merchant"] or trial["variant"] not in offer["variants"]:
            continue
        target = trial["targets"].get(item, {})
        sample = target.get("witness")
        if not sample or len(sample["stages"]) < offer["tier"] - 1:
            continue
        sales, bought = [], 0
        for step in sample["sales"]:
            if step["result"] != offer["result"] or [step["cost"]] != offer["costs"]:
                break
            sales.append(step)
            bought += int(step["result"][1])
            if bought >= count:
                break
        if bought < count:
            continue
        stock = opening_stock(sample["payments"] + sales)
        village = next((v for v in villages if v["variant"] == trial["variant"]
                        and "@dim/" + v["dimension"] in routes), None)
        proofs.append({"seed": sample["seed"], "tested": trial["tested"], "matches": target["matches"],
                       "variant": trial["variant"], "bought": bought, "stock": stock,
                       "missing": sorted(stock.keys() - routes.keys()), "village": village,
                       "payments": sample["payments"], "sales": sales})
    return proofs


def trial_summary(scan):
    results = []
    for trial in scan.get("trials", []):
        row = {k: trial[k] for k in ("merchant", "variant", "tested", "reached", "steps")}
        row["error"] = trial.get("error")
        if trial.get("bundle") and not row["error"]:
            sample = trial["bundle"]
            totals = Counter()
            for sale in sample["sales"]:
                key, n = sale["result"]
                totals[key] += int(n)
            row.update(seed=sample["seed"], purchased=dict(totals),
                       stock=opening_stock(sample["payments"] + sample["sales"]))
        results.append(row)
    return results
