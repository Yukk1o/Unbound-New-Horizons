"""Java-only electrode press. The static rule is tied to the audited binary."""
from recipe_graph.extensions import inspect_jar_digest as inspect_jar

JAR_SHA256 = "c277580098180397bab83c874c5e4048ab056f981318593279aa01131dab4e3c"
BLOCK = "new_horizoncore:electrode_press"
POWDER = "kubejs:dust_dense_coking_coal"
MOLDS = ["kubejs:rod_mold", "immersiveengineering:mold_rod"]
OUTPUT = "kubejs:graphite_electrode"
TAG = "c:creosote"
RECIPE = "@java/new_horizoncore/electrode_press"


def _blocked_trials(probe, fluids):
    """Require both molds, all tag members and the four negative controls."""
    if not isinstance(probe, dict) or probe.get("block") != BLOCK or not fluids:
        return False
    # ContainerData[6] on this build: 2 = no power, 3 = no input, 4 = no mold.
    expected = {("full", mold, fluid): (8, 500, 1024, 2) for mold in MOLDS for fluid in fluids}
    expected.update({
        ("no_mold", "", fluids[0]): (8, 500, 1024, 4),
        ("short_powder", MOLDS[0], fluids[0]): (7, 500, 1024, 3),
        ("short_fluid", MOLDS[0], fluids[0]): (8, 499, 1024, 3),
        ("no_power", MOLDS[0], fluids[0]): (8, 500, 0, 2),
    })
    trials = probe.get("trials")
    if not isinstance(trials, list) or len(trials) != len(expected):
        return False
    for row in trials:
        if not isinstance(row, dict):
            return False
        key = tuple(row.get(k) for k in ("name", "mold", "fluid"))
        if not all(isinstance(x, str) for x in key) or key not in expected:
            return False
        name, mold, fluid = key
        count, amount, rate, state = expected.pop(key)
        start = [[POWDER, count], [mold, 1] if mold else []]
        charge = 60000 if rate else 0
        # The inactive machine's ContainerData[5] stays zero. The processing
        # threshold (200 ticks) is a separate constant used in serverTick.
        witness = dict(start=start, end=[*start, []], powder=POWDER, count=count, rate=rate,
                       fluidId=fluid, amount=amount, filled=amount, remaining=amount,
                       received=charge, stored=charge, capacity=60000, used=0, simulatedExtract=0,
                       progress=0, duration=0, ticks=200, state=state)
        if row.get("canExtract") is not False or any(row.get(k) != v for k, v in witness.items()):
            return False
        if name == "full" and (row.get("rejectsCoke") is not True or row.get("rejectsWater") is not True):
            return False
    return not expected


def machine_sources(mod, doc, tags):
    """Preserve the intended inputs for inspection, never seed the failing operation."""
    meta = doc.get("meta", {})
    server = doc.get("interactions", {}).get("server", {})
    fluids = sorted(set(tags.get("fluid", {}).get(TAG, ())))
    runtime = meta.get("source") == "runtime"
    digest = meta.get("probeSnapshot")
    evidence = dict(machine=BLOCK, recipe=RECIPE, status="UNSUPPORTED", sha256=mod.get("sha256"))
    if mod.get("sha256") != JAR_SHA256:
        evidence["reason"] = "电极成型机版本未核实"
    elif runtime and (not digest or digest != server.get("codecSnapshot")):
        evidence["reason"] = "电极成型机实测与配方快照未绑定"
    elif runtime and not set(doc.get("registeredItems", [])).issuperset([BLOCK, POWDER, OUTPUT, *MOLDS]):
        evidence["reason"] = "注册表未覆盖电极成型机及其材料"
    elif not fluids or (runtime and "fluid" in meta.get("staticTagFallback", [])):
        evidence["reason"] = "缺少本次杂酚油流体标签"
    elif runtime and (server.get("electrodePressError") or not _blocked_trials(server.get("electrodePress"), fluids)):
        evidence["reason"] = "电极成型机实测不完整或行为发生变化，请复核"
    else:
        # Buffer(capacity, receive) calls EnergyStorage(capacity, receive, 0, 0).
        # serverTick calls extractEnergy(1024, false) on that same buffer.
        reason = ("服务端实测两种模具均充满 60000 FE，200 刻进度为 0，无法提取能量，未产出"
                  if runtime else "此版本储能上限 60000 FE，最大提取量为 0，无法满足每刻 1024 FE 的内部扣能")
        evidence.update(status="BLOCKED", reason=reason, observed=runtime, fePerTick=1024, ticks=200,
                        trials=len(server["electrodePress"]["trials"]) if runtime else 0)
    row = dict(id=RECIPE, type="new_horizoncore:electrode_pressing", ok=True,
               outputs=[OUTPUT], outputCount=2, blockedReason=evidence["reason"], inputs=[])
    if mod.get("sha256") == JAR_SHA256:
        row["inputs"] = [
            dict(raw=[POWDER], alts=[POWDER], count=8),
            dict(raw=["#fluid:" + TAG], alts=["fluid:" + x for x in fluids], count=500, unit="mB"),
            dict(raw=MOLDS, alts=MOLDS, tool=True, count=1),
            dict(raw=[BLOCK], alts=[BLOCK], machine=True),
        ]
    return [row], {OUTPUT: evidence}
