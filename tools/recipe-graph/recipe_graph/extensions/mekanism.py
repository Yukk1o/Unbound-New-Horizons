def ore_settings(cfg):
    return {"ore_" + name + "_" + variant: bool(
            spec.get("shouldGenerate") and vein.get("shouldGenerate")
            and vein.get("perChunk", 0) > 0 and vein.get("maxVeinSize", 0) > 0)
            for name, spec in cfg.items() if isinstance(spec, dict)
            for variant, vein in spec.items() if isinstance(vein, dict)}


def variants(rid, type_, raw, parse_slot, _dedupe):
    if type_ == "mekanism:rotary":
        # Mekanism 旋转冷凝器一条 JSON 写双向：chemical_input → fluid_output，fluid_input → chemical_output。
        # 不能把四个字段都当 AND 输入（否则液体↔化学品互锁成自环），拆成两条单向配方。
        f_in = parse_slot(raw.get("chemical_input"), "chem", False)
        f_out = parse_slot(raw.get("fluid_output"), "fluid", True)
        r_in = parse_slot(raw.get("fluid_input"), "fluid", False)
        r_out = parse_slot(raw.get("chemical_output"), "chem", True)
        variants = []
        if f_in and f_out:
            variants.append({"id": rid + "#chem->fluid", "type": type_,
                             "inputs": [{"raw": _dedupe(f_in), "alts": [], "count": None}],
                             "outputs": _dedupe(f_out), "ok": True})
        if r_in and r_out:
            variants.append({"id": rid + "#fluid->chem", "type": type_,
                             "inputs": [{"raw": _dedupe(r_in), "alts": [], "count": None}],
                             "outputs": _dedupe(r_out), "ok": True})
        if variants:
            return variants


ORE_JAR = "Mekanism-1.21.1-10.7.19.85.jar"
ORE_CONFIG = ("Mekanism/world.toml", None)
