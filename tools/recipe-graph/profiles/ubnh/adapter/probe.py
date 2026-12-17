"""UBNH cauldron and simulated player checks."""
import json
import re
from collections import Counter
from pathlib import Path


def classify_click(row, expected):
    level = row["level"]
    before = f"Block{{minecraft:water_cauldron}}[level={level}]"
    after = f"Block{{minecraft:water_cauldron}}[level={level-1}]" if level > 1 else "Block{minecraft:cauldron}"
    held = row["input"]
    items = Counter()
    for stack in row["inventory"]:
        items[stack["item"]] += stack["count"]
    if row["before"] != before:
        return "invalid"
    if items == {held: 2} and row["after"] == before:
        return "interrupted" if row["canceled"] else "unchanged"
    if expected and row["after"] == after and items == {held: 1, expected: 1}:
        return "washed"
    return "unexpected"


def water_states(probe):
    mapping = probe["washing"]
    cases = {(x, count, wet) for x in [*mapping, "minecraft:stick"]
             for count, wet in ((1, True), (7, True), (7, False))}
    states = Counter()
    for row in probe["water"]:
        item, n, wet = row["input"], row["count"], row["wet"]
        key = item, n, wet
        if key not in cases:
            raise ValueError("重复或未知的丢水洗矿样本")
        cases.remove(key)
        valid = row["alive"] and row["unchanged"] and row["inWater"] == wet
        same = row["output"] == item and row["remaining"] == n
        if item not in mapping or not wet:
            if not valid or not same:
                raise ValueError(f"洗矿对照组异常 {row}")
            continue
        state = ("invalid" if not valid else "unchanged" if same else "washed"
                 if row["output"] == mapping[item] and row["remaining"] == n else "unexpected")
        row["state"] = state
        states[state] += 1
    if cases or not mapping:
        raise ValueError("丢水洗矿样本不完整")
    return states


def verified_washing(events, probe):
    if "water" not in probe:
        return events
    water_states(probe)
    pairs = [(e["input"], e["output"]) for e in events if e.get("method") == "water"]
    if sorted(pairs) != sorted(probe["washing"].items()):
        raise ValueError("静态洗矿规则与服务端探针覆盖不一致")
    failed = {r["input"] for r in probe["water"] if r.get("state", "washed") != "washed"}
    return [e for e in events if e.get("method") != "water" or e["input"] not in failed]


def cauldron_states(probe):
    mapping = probe["washing"]
    cases = {(x, n) for x in [*mapping, "minecraft:stick"] for n in (1, 2, 3)}
    states = Counter()
    for row in probe["clicks"]:
        item = row["input"]
        if (item, row["level"]) not in cases:
            raise ValueError("重复或未知的水锅测试")
        cases.remove((item, row["level"]))
        state = classify_click(row, mapping.get(item))
        row["state"] = state
        if item in mapping:
            states[state] += 1
        elif state != "unchanged":
            raise ValueError("水锅对照组异常")
    if cases or not mapping:
        raise ValueError("服务端交互测试不完整")
    return states


def summarize(probe, tags, quests):
    if probe["errors"]:
        raise ValueError("服务端交互测试不完整")
    states = water_states(probe) if "water" in probe else cauldron_states(probe)
    if len(probe["crafts"]) != 5:
        raise ValueError("高级装配机试配样本不完整")
    loot = probe["loot"]
    if not loot.get("diamondEntries") or not loot["checked"]:
        raise ValueError("战利品表正对照失败")
    targets = set(probe["targets"])
    tag_hits, unknown = [], []
    for entry in loot["tags"]:
        if entry["tag"] not in tags:
            unknown.append(entry)
        for item in sorted(targets.intersection(tags.get(entry["tag"], []))):
            tag_hits.append({**entry, "item": item})
    rewards = [{"quest": key, "item": r["item"]} for key, q in quests.items()
               for r in q.get("rewards", []) if r.get("item") in targets]
    return {"cases": sum(states.values()), "states": dict(states), "tagHits": tag_hits,
            "unknownTags": unknown, "rewards": rewards}


def first_crafts(server):
    for row in server.get("crafts", []):
        if row.get("target"):
            yield dict(row, chip=row["circuit"], omit="kubejs:advanced_sensor" if row["sensor"] == "minecraft:air" else None)


def runtime_notes(out):
    """Render the pack's structured observations without modifying their original proof."""
    for rid, record in (out.data.get("runtime") or {}).get("reconciliation", {}).items():
        observation = record.get("observation") or {}
        status, note = record.get("status"), record.get("note")
        if not note:
            continue
        if status == "empty_output" and record.get("missingOutput"):
            result = record["missingOutput"]
            english = f"Bread matched, but assembly produced an empty stack. The registry lacks {result}. No output counted."
        elif status == "display":
            english = "The output ID and count agree. The server preview discarded the legacy NBT custom name."
        elif status == "internal_id" and observation.get("internalId"):
            english = f"Recipe manager ID {rid} · internal ID {observation['internalId']}"
        elif status == "energy" and record.get("values"):
            amounts = record["values"][0]
            english = (f"Extra energy · declared {amounts['declared']} · server {amounts['effective']}. "
                       "Excludes the machine's base consumption.")
        elif status == "sample_match" and record.get("tested"):
            english = (f"{record['matched']}/{record['tested']} trials produced the expected output. "
                       "Only these combinations were tested.")
            materials = sorted(t["material"] for t in observation.get("trials", []) if t.get("matches") and t.get("material"))
            if materials:
                english += " Check the part paths for these materials · " + ", ".join(materials)
            if record.get("resolution") == "review":
                english += " Selection by the recipe manager is unverified."
        elif status == "empty_tag":
            rejected = []
            for trial in observation.get("trials", []):
                for c in trial.get("tagChecks", []):
                    if c.get("slot") not in trial.get("rejectedSlots", []):
                        continue
                    label = 'empty' if c.get('present') else 'not registered'
                    proof = f"Slot {int(c['slot']) + 1} rejected #{c['tag']} ({label})"
                    if c.get('controlMatches') and c.get('control'):
                        proof += f". Control #{c['control']} matched"
                    rejected.append(proof)
            if not rejected:
                continue
            english = ". ".join(rejected) + ". The original tag is retained. This recipe is blocked."
        else:
            continue
        out.runtime_note(rid, note, english)


def describe(out):
    runtime_notes(out)
    if source := out.health.get("solidifier"):
        out.fact(f"基础固化机 · {source}", f"Basic solidifier · {source}", section="coverage")
    probe = out.data.get("questReport", {}).get("serverProbe", {})
    result = probe.get("result")
    if not result:
        return
    for lang, text in out.text.items():
        zh = lang == "zh_cn"
        cases, washed = result["cases"], result["states"].get("washed", 0)
        rows = []
        if "water" in probe:
            controls = len(probe["water"]) - cases
            title = (f"丢水洗矿 {cases} 次 · 等量洗净 {washed} 次 · 对照通过 {controls} 次" if zh else
                     f"Water washing · {cases} trials · {washed} same-count washes · {controls} controls passed")
            for r in probe["water"]:
                state = ("水中" if zh else "Wet") if r["wet"] else ("干地" if zh else "Dry")
                rows.append(dict(text=[state + " · ", out.ref(r["input"]), f" × {r['count']} → ",
                                       out.ref(r["output"]), f" × {r['remaining']}"],
                                 warning=r.get("state", "washed") != "washed"))
        else:
            canceled = result["states"].get("interrupted", 0)
            title = (f"水锅右键 {cases} 次 · 洗净 {washed} 次 · 取消且无变化 {canceled} 次" if zh else
                     f"Cauldron · {cases} uses · {washed} washes · {canceled} canceled without change")
            for r in probe["clicks"]:
                state = ("已取消" if zh else "Canceled") if r["canceled"] else ("未取消" if zh else "Not canceled")
                parts = [out.ref(r["input"]), " × 2 · ", "水位 " if zh else "Water level ", str(r["level"]), " · ", state, " → "]
                for i, entry in enumerate(r["inventory"]):
                    parts.extend([", " if i else "", out.ref(entry["item"]), f" × {entry['count']}"])
                rows.append(dict(text=parts, code=r["after"]))
        text["probes"].append(dict(title=title, rows=rows))
        rows = []
        for r in probe["crafts"]:
            inputs = [out.ref(x) if x != "minecraft:air" else ("空槽" if zh else "Empty slot")
                      for x in (r["circuit"], r["sensor"])]
            output = out.ref(r["result"]) if r["result"] else ("未匹配" if zh else "No match")
            rows.append(dict(text=[inputs[0], " + ", inputs[1], " → ", output]))
        text["probes"].append(dict(title="高级装配机 · 工作台试配" if zh else "Advanced assembler · Crafting trials", rows=rows))


def lines(probe):
    result = probe["result"]
    states, loot = result["states"], probe["loot"]
    output = ["### 临时服务端交互实测", "",
              f"- NeoForge 模拟玩家主手右键水锅 {result['cases']} 次，洗净 {states.get('washed', 0)} 次，"
              f"取消且粉末、水位不变 {states.get('interrupted', 0)} 次，木棍对照 3 次通过。"]
    if "water" in probe:
        output[-1] = (f"- 物品实体丢水 {result['cases']} 次，原位等量洗净 {states.get('washed', 0)} 次，"
                      f"干地和木棍对照 {len(probe['water']) - result['cases']} 次通过。")
    for row in probe["crafts"]:
        output.append(f"- 高级装配机 · 电路 `{row['circuit']}` · 传感器 `{row['sensor']}`"
                      f" → `{row['result'] or '未匹配'}`")
    output.extend([f"- 核对 {len(probe['targets'])} 种物品，读取 {loot['checked']} 张战利品表，"
                   f"编码失败 {len(loot['failed'])} 张，直接命中 {len(loot['hits'])} 条，"
                   f"标签命中 {len(result['tagHits'])} 条，未解析标签 {len(result['unknownTags'])} 条，"
                   f"任务物品奖励命中 {len(result['rewards'])} 条。",
                   "- 动态生成、独立商店和自定义脚本仍需另查。", ""])
    if trades := probe.get("trades"):
        output.extend([f"- 村民与流浪商人 · 注册交易 {trades['listings']} 条，"
                       f"去重报价 {len(trades['offers'])} 条，跳过地图 {trades['maps']} 条，"
                       f"取样失败 {trades['failed']} 次。随机交易未穷举。", ""])
    return output


def codec_cases(records):
    from recipe_graph.extensions.modernfoundry import MATERIAL_CRAFT, sample_grid
    cases = []
    for record in records:
        kind, key = record["type"], record["id"]
        raw = record.get("json") or {}
        if not isinstance(raw, dict):
            continue
        if kind in ("modernfoundry:basin_casting_material", "modernfoundry:table_casting_material") and raw.get("result") in (
                "modernfoundry:fake_ingot", "modernfoundry:fake_storage_block"):
            mode = "casting"
        elif kind in MATERIAL_CRAFT:
            mode = "material"
        elif kind == "mekanism:reaction" and "energyRequired" in raw:
            mode = "energy"
        elif kind == "cookingforblockheads:toaster" and raw.get("ingredient") == {"item": "minecraft:bread"}:
            mode = "toast"
        elif kind == "hilt:crafting_shaped_retextured" and isinstance(raw.get("result"), dict) and "nbt" in raw["result"]:
            mode = "display"
        elif kind in ("modernfoundry:basin_tool_casting", "modernfoundry:fixed_material_swapping") and raw.get("id", key) != key:
            mode = "identity"
        else:
            continue
        cases.append([key, kind, mode, sample_grid(raw) if mode == "material" else []])
    return cases


def codec_evidence(record, live, change, sample, missing, tags):
    cases = codec_cases([record])
    if not cases or "error" in sample or sample.get("missing"):
        return
    key, kind, mode, grid = cases[0]
    if (sample.get("id"), sample.get("type"), sample.get("mode")) != (key, kind, mode) or live["type"] != kind:
        return
    raw = record["json"]
    fields = change.get("fields", [])
    if change and (change["staticType"] != kind or change["runtimeType"] != kind):
        return
    if mode == "toast":
        if (missing and raw.get("result") == {"item": missing} and "fallback" in live and sample.get("matchesBread") is True and sample.get("empty") is True
                and sample.get("output") == "minecraft:air" and sample.get("count") == 0):
            return "empty_output", f"面包匹配，但试制为空栈，注册表缺少 {missing}，不计入产出"
    elif mode == "energy" and fields == ["energyRequired"] and type(sample.get("energyRequired")) is int and sample["energyRequired"] != raw["energyRequired"]:
        return "energy", f"声明额外能耗 {raw['energyRequired']}，服务端读取 {sample['energyRequired']}，不含机器基础耗能"
    elif mode == "identity" and fields == ["id"] and isinstance(raw.get("id"), str) and sample.get("internalId") == raw["id"]:
        return "internal_id", f"配方管理器使用 {key}，对象内部仍为 {raw['id']}"
    elif mode in ("material", "display"):
        result = raw.get("result")
        if not isinstance(result, dict) or sample.get("empty") is not False:
            return
        if (sample.get("output"), sample.get("count")) != (result.get("id", result.get("item")), result.get("count", 1)):
            return "review", "实测产物或数量与模板不符"
        if mode == "display":
            nbt = result.get("nbt")
            if (fields == ["result"] and isinstance(nbt, dict) and set(nbt) == {"display"}
                    and isinstance(nbt["display"], dict) and set(nbt["display"]) == {"Name"}
                    and change["reason"] == "产物 NBT 未保留" and sample.get("customName") is False):
                return "display", "产物 ID 与数量一致，服务端预览未保留旧版 NBT 自定义名称"
            return
        if not change.get("emptyRuntimeBody") or not grid:
            return
        parts = raw.get("parts")
        if (sample.get("slots") != sum(map(len, grid)) or sample.get("parts") != (len(parts) if isinstance(parts, str) else parts)):
            return "review", "槽数或材料部件数与模板不符"
        trials = sample.get("trials")
        if sample.get("grid") != grid or not isinstance(trials, list):
            return "review", "材料试配记录不完整"
        scanned = sample.get("scannedMaterials")
        dynamic = any(item in ("modernfoundry:fake_ingot", "modernfoundry:fake_storage_block")
                      for line in grid for item in line)
        if dynamic and (type(scanned) is not int or scanned < len(trials) or any(
                not isinstance(t, dict) or not isinstance(t.get("material"), str) or not t["material"] or t.get("applied") == "modernfoundry:unknown"
                for t in trials)):
            return "review", "未核实输入堆栈的实际材料"
        if dynamic and len({t["material"] for t in trials}) != len(trials):
            return "review", "重复的材料样本"
        if not dynamic and (len(trials) != 1 or any(not isinstance(t, dict) or "material" in t for t in trials)):
            return "review", "普通材料试配记录不完整"
        if dynamic and not trials and type(scanned) is int and scanned > 0:
            return "no_material", f"遍历 {scanned} 个材料，部件未接受任何材料，仅核实了模板预览"
        if not trials or any(not isinstance(t, dict) or t.get("material") != t.get("applied")
                             or type(t.get("matches")) is not bool for t in trials):
            return "review", "材料样本与预期不符"
        hits = [t for t in trials if t["matches"]]
        if not hits:
            note = f"预览产物和槽数一致，{len(trials)} 个指定样本未匹配，保留阻塞"
            if not dynamic and tags:
                from recipe_graph.extensions.modernfoundry import empty_slots
                if proof := empty_slots(record, grid, trials[0], tags):
                    return "empty_tag", "服务端拒绝必需槽位。" + proof + "。保留原标签，该配方不可用"
                symbols = "".join(raw["pattern"])
                rejected = trials[0].get("rejectedSlots", [])
                # Rhino may serialize array indices as integral doubles.
                if isinstance(rejected, list) and all(type(i) in (float, int) and 0 <= i < len(symbols)
                                                       and int(i) == i for i in rejected):
                    for i in map(int, rejected):
                        ingredient = raw["key"].get(symbols[i])
                        tag = ingredient.get("tag") if isinstance(ingredient, dict) else None
                        if isinstance(tag, str) and not tags.get(tag):
                            item = grid[i // len(grid[0])][i % len(grid[0])]
                            note += f"。第 {i + 1} 槽拒绝样本 {item}，运行时未导出 #{tag} 的成员"
                            other = tag[:-1] if tag.endswith("s") else tag + "s"
                            if item in tags.get(other, []):
                                note += f"，样本属于近似标签 #{other}，未替换原标签"
            return "no_match", note
        if any(t.get("output") != sample["output"] or t.get("count") != sample["count"] for t in hits):
            return "review", "试制产物与预览不符"
        if any("selected" in t and t["selected"] != key for t in hits):
            return "review", "指定组合能直接组装，但服务端实际选中了其他配方"
        if sample["output"] in ("modernfoundry:fake_ingot", "modernfoundry:fake_storage_block") and any(
                not t.get("resultMaterial") or t["resultMaterial"] != t.get("material") for t in hits):
            return "review", "试制结果未保留输入材料"
        note = f"{len(hits)}/{len(trials)} 个样本匹配并组装出预期产物，仅验证指定组合"
        if dynamic:
            note += "。部件可达性见对应材料分支，试配材料为 " + "、".join(sorted(t["material"] for t in hits))
        return "sample_match", note


def install_probe(base):
    """Install in the disposable copy only. Parse literal input/output pairs, never execute source here."""
    scripts = base / 'kubejs/server_scripts'
    source = (scripts / 'unbound_ore_chain.js').read_text('utf8')
    table = re.search(r'(?ms)^\s*const\s+CAULDRON_WASH\s*=\s*\{(.*?)^\s*\}', source)
    if not table:
        raise ValueError('未找到洗矿输入表，请核对测试用例')
    cases = {}
    for line in table[1].splitlines():
        line = line.split('//', 1)[0].strip()
        if not line:
            continue
        pair = re.fullmatch(r"""['"]([a-z0-9_.:/-]+)['"]\s*:\s*['"]([a-z0-9_.:/-]+)['"],?""", line)
        if not pair or pair[1] in cases:
            raise ValueError('洗矿测试无法识别 ' + line)
        cases[pair[1]] = pair[2]
    if not cases:
        raise ValueError('洗矿测试用例为空')
    template = Path(__file__).with_name('interaction_probe.js').read_text('utf8')
    method = 'water' if 'LevelEvents.tick' in source and 'isInWater' in source else 'cauldron'
    template = template.replace('__WASH_MODE__', json.dumps(method))
    from recipe_graph.server.probes import common, mod_probe
    from recipe_graph.extensions.mekanism import factory_cases
    factories = mod_probe('mekanism')
    template = factories.replace('/*RG_FACTORIES*/[]', json.dumps(list(factory_cases()))) + '\n' + template
    template = '\n'.join([common('conflict'), mod_probe('new_horizoncore'),
                          mod_probe('ltxi'), common('trade'), mod_probe('modernfoundry'), template])
    template = template.replace('__CONFLICT_CASES__', '/*RG_CASES*/[]')
    with (scripts / 'zzzz_interaction_probe.js').open('x', encoding='utf8') as f:
        f.write(template.replace('__WASHING__', json.dumps(cases)))


def prepare_cases(text, doc, targets):
    """Scan deleted outputs too. A loot hit alone is never a first copy."""
    from recipe_graph.paths import rule_path
    graph = json.loads(rule_path("graph").read_text("utf8"))
    targets.update(x for x in graph.get("startupProbes", []) if not x.startswith(("@", "chem:", "fluid:")))
    targets.update(doc.get("removedOutputs", {}))
    fluids = sorted(set(doc["tags"].get("fluid", {}).get("c:creosote", [])))
    from recipe_graph.extensions.modernfoundry import slot_tags
    tags = {record["id"]: slots for record in doc.get("recipes", []) if (slots := slot_tags(record))}
    text = text.replace("/*RG_SLOT_TAGS*/{}", json.dumps(tags))
    return text.replace("/*RG_PRESS_FLUIDS*/[]", json.dumps(fluids))


def verify(results):
    if results['errors'] or not results['loot']['checked']:
        raise ValueError(f"交互测试导出失败 {results['errors']}")
    print('Interaction probes:', len(results.get('water', results['clicks'])), 'crafts:', len(results['crafts']))


def failure(result):
    if result and result["states"].get("washed", 0) != result["cases"]:
        return "服务端洗粉未全部产生预期结果，详见 cycle_report.json"
