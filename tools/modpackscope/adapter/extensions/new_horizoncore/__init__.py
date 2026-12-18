"""Java-only electrode press. The static rule is tied to the audited binary."""
JAR_SHA256 = "c277580098180397bab83c874c5e4048ab056f981318593279aa01131dab4e3c"
BLOCK = "new_horizoncore:electrode_press"
POWDER = "kubejs:dust_dense_coking_coal"
MOLDS = ["kubejs:rod_mold", "immersiveengineering:mold_rod"]
OUTPUT = "kubejs:graphite_electrode"
TAG = "c:creosote"
RECIPE = "@java/new_horizoncore/electrode_press"


def machine_sources(mod, doc, tags):
    """Keep the intended inputs visible. This build cannot extract the required power."""
    fluids = sorted(set(tags.get("fluid", {}).get(TAG, ())))
    evidence = dict(machine=BLOCK, recipe=RECIPE, status="UNSUPPORTED", sha256=mod.get("sha256"))
    if mod.get("sha256") != JAR_SHA256:
        evidence["reason"] = "电极成型机版本未核实"
    elif not fluids:
        evidence["reason"] = "缺少本次杂酚油流体标签"
    else:
        # Buffer(capacity, receive) sets maxExtract to 0. serverTick requests 1024 FE from it.
        evidence.update(status="BLOCKED", observed=False, fePerTick=1024, ticks=200, trials=0,
                        reason="此版本储能上限 60000 FE，最大提取量为 0，无法满足每刻 1024 FE 的内部扣能")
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
