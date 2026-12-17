"""UBNH cauldron and simulated player checks."""
import json
import re
from recipe_graph.paths import PROFILE_DIR
"""Interpret the disposable server's interaction observations without granting items."""
from collections import Counter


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
    template = (PROFILE_DIR / 'interaction_probe.js').read_text('utf8')
    method = 'water' if 'LevelEvents.tick' in source and 'isInWater' in source else 'cauldron'
    template = template.replace('__WASH_MODE__', json.dumps(method))
    from pathlib import Path
    extensions = Path(__file__).parents[2] / 'extensions'
    template = (extensions / 'trade_probe.js').read_text('utf8') + '\n' + template
    template = (extensions / 'ltxi_probe.js').read_text('utf8') + '\n' + template
    template = (extensions / 'conflict_probe.js').read_text('utf8') + '\n' + template
    template = (extensions / 'process_probe.js').read_text('utf8') + '\n' + template
    template = template.replace('__CONFLICT_CASES__', '/*RG_CASES*/[]')
    with (scripts / 'zzzz_interaction_probe.js').open('x', encoding='utf8') as f:
        f.write(template.replace('__WASHING__', json.dumps(cases)))


def verify(results):
    if results['errors'] or not results['loot']['checked']:
        raise ValueError(f"交互测试导出失败 {results['errors']}")
    print('Interaction probes:', len(results.get('water', results['clicks'])), 'crafts:', len(results['crafts']))


def failure(result):
    if result and result["states"].get("washed", 0) != result["cases"]:
        return "服务端洗粉未全部产生预期结果，详见 cycle_report.json"
