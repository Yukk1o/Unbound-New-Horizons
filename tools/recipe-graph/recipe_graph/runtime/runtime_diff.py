"""Compare the static collector output with an optional live RecipeManager snapshot."""
from recipe_graph.extensions import for_type
from recipe_graph.extensions.kubejs import crafting_type
from collections import Counter, defaultdict, deque
import hashlib
from datetime import datetime
import json
from recipe_graph.adapters import ACTIVE
import struct
from pathlib import Path

from recipe_graph.paths import EXPORT_FILE, OUT_DIR, REPO_ROOT
from recipe_graph.graph.quantities import effective

KINDS = ('item', 'fluid', 'chemical')


def index(doc):
    rows = doc['recipes']
    result = {r['id']: r for r in rows}
    if not rows or len(result) != len(rows) or not all(isinstance(k, str) and k for k in result):
        raise ValueError('配方列表为空或 ID 重复、无效')
    for field in ('recipeCount', 'holderCount'):
        if doc.get('meta', {}).get(field, len(rows)) != len(rows):
            raise ValueError('快照数量与实际记录不符')
    return result


def ie_stack(value):
    if isinstance(value, list):
        return [ie_stack(v) for v in value]
    if not isinstance(value, dict):
        return value
    if set(value) == {'basePredicate', 'count'} and value['count'] == 1:
        return ie_stack(value['basePredicate'])
    if set(value) in ({'item', 'count'}, {'id', 'count'}) and value['count'] == 1:
        return {k: v for k, v in value.items() if k != 'count'}
    return value


def ie_secondary(value):
    if not isinstance(value, dict) or 'output' not in value:
        return value
    entry = dict(value, output=ie_stack(value['output']))
    if entry.get('conditions') == []:
        del entry['conditions']
    if set(entry) <= {'output', 'chance'} and entry.get('chance', 1) == 1:
        return entry['output']
    return entry


# Defaults omitted by the respective MapCodecs when encoding.
DEFAULTS = {
    **ACTIVE.defaults,
    'supplementaries:weathered_map': {'set_antique': False},
    'supplementaries:add_charges': {'charges_per_item': 1},
    'supplementaries:soap_clearing': {'dyed_items_amount': 1},
    'supplementaries:confetti_dye': {'max_colors': 4},
}


def block_state(block):
    if not isinstance(block, dict) or set(block) != {'Name'}:
        return block
    name = block['Name']
    if name in ('minecraft:lava', 'minecraft:water'):
        return dict(block, Properties={'level': '0'})
    if name in {f'minecraft:{tree}_leaves' for tree in
                ('oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry')}:
        return dict(block, Properties={'waterlogged': 'false', 'persistent': 'false', 'distance': '7'})
    return block


def f32(value):
    return struct.unpack('f', struct.pack('f', value))[0]


def mineral_pool(entries, tags=None):
    """Static IE weights are floats summed as doubles. Runtime already contains probabilities."""
    pool = []
    for entry in entries:
        if not isinstance(entry, dict):
            return entries
        if 'output' not in entry:
            entry = {'output': entry, 'chance': 1}
        weight = entry.get('chance', 1)
        if type(weight) not in (float, int) or not 0 < weight <= 1:
            return entries
        if tags is not None and entry.get('conditions'):
            conditions = entry['conditions']
            if not isinstance(conditions, list) or len(conditions) != 1 or not isinstance(conditions[0], dict):
                return entries
            value = conditions[0].get('value')
            tag = value.get('tag') if isinstance(value, dict) else None
            if not isinstance(tag, str) or conditions[0] != {
                    'type': 'neoforge:not', 'value': {'type': 'neoforge:tag_empty', 'tag': tag}}:
                return entries
            if not tags.get(tag):
                continue
        pool.append(dict(entry, chance=f32(weight)))
    if tags is not None and pool:
        total = sum(v['chance'] for v in pool)
        if not total:
            return entries
        for v in pool:
            v['chance'] = f32(v['chance'] / total)
    return pool


def codec_defaults(kind, body):
    for field, value in DEFAULTS.get(kind, {}).items():
        body.setdefault(field, value)
    if kind == 'supplementaries:confetti_dye' and body.get('max_dyes') == body['max_colors'] == 4:
        del body['max_dyes']
    if kind == 'forestry:bee_mutation' and isinstance(body.get('conditions'), list):
        body['conditions'] = [
            dict(c, blocks=[block_state(b) for b in c['blocks']])
            if isinstance(c, dict) and c.get('type') == 'forestry:requires_resource'
            and isinstance(c.get('blocks'), list) else c for c in body['conditions']]
    if kind == 'cyber_ware_port:assembly' and isinstance(body.get('inputs'), list):
        body['inputs'] = [{'count': 1, **v} if isinstance(v, dict) and 'ingredient' in v else v
                          for v in body['inputs']]
    if kind == 'immersiveengineering:cloche' and 'results' in body:
        body['results'] = ie_stack(body['results'])
    if kind == 'spaceploitation:planet_power' and 'inputs' in body:
        body['inputs'] = ie_stack(body['inputs'])
    if kind == 'spaceploitation:compressing' and 'ingredient' in body:
        body['ingredient'] = ie_stack(body['ingredient'])
    provider = for_type(kind)
    if hasattr(provider, "codec"):
        provider.codec(kind, body)
    if kind == 'minecraft:stonecutting' and isinstance(body.get('result'), dict):
        # Redundant legacy count only. Surface conflicts with the actual result stack.
        if body.get('count') == body['result'].get('count', 1):
            body.pop('count', None)
    if kind == 'farmersdelight:cooking':
        body.setdefault('cookingtime', 200)
    if kind == 'farmersdelight:cutting':
        tool = body.get('tool')
        if (isinstance(tool, dict) and tool.get('type') == 'neoforge:compound'
                and set(tool) <= {'type', 'ingredients', 'fabric:type'} and isinstance(tool.get('ingredients'), list)):
            body['tool'] = [{k: v for k, v in x.items() if k != 'fabric:type'} if isinstance(x, dict) else x
                            for x in tool['ingredients']]
    if kind in ('mekanism:enriching', 'mekanism:nucleosynthesizing', 'mekanism:metallurgic_infusing',
                'farmersdelight:cooking'):
        field = 'container' if kind == 'farmersdelight:cooking' else 'output'
        stack = body.get(field)
        if isinstance(stack, dict) and 'id' in stack and 'amount' not in stack:
            body[field] = {'count': 1, **stack}


def payload(row):
    raw = row.get('json')
    if not isinstance(raw, dict) or row.get('error') or 'fallback' in row:
        return None
    # Serializers encode the body only. Load conditions have already run.
    body = {k: v for k, v in raw.items() if k not in ('type', 'neoforge:conditions')}
    kind = raw.get('type', row['type'])
    kind = crafting_type(kind)
    if body.get('id') == row['id']:
        del body['id']
    body.pop('fabric:load_conditions', None)
    body.pop('neoforge:load_conditions', None)
    if body.get('category') == 'misc':
        del body['category']
    if body.get('show_notification') is True:
        del body['show_notification']
    result = body.get('result')
    if isinstance(result, dict) and 'id' in result and 'amount' not in result and 'count' not in result:
        body['result'] = dict(result, count=1)
    if kind in ('immersiveengineering:crusher', 'immersiveengineering:metal_press',
                'immersiveengineering:bottling_machine', 'immersiveengineering:blueprint'):
        for field in ('input', 'inputs', 'result', 'results'):
            if field in body:
                body[field] = ie_stack(body[field])
        if isinstance(body.get('secondaries'), list):
            body['secondaries'] = [ie_secondary(v) for v in body['secondaries']]
    craft_times = {'ltxi:material_fusing': 200, 'ltxi:assembling': 400,
                   'ltxi:garden_simulating': 600, 'ltxi:electro_centrifuging': 200}
    if kind in craft_times:
        body.setdefault('craft_time', craft_times[kind])
    if kind == 'enderio:sag_milling' and isinstance(body.get('outputs'), list):
        body['outputs'] = [{k: v for k, v in out.items() if k != 'chance' or v != 1}
                           if isinstance(out, dict) else out for out in body['outputs']]
    ACTIVE.normalize(kind, body)
    if kind == 'mmcr:machine_recipe':
        if isinstance(body.get('tick_time'), float) and body['tick_time'] > 0:
            body['tick_time'] = int(body['tick_time'])
        if isinstance(body.get('requirements'), list):
            body['requirements'] = [{'io': 'input', **r} if isinstance(r, dict) else r for r in body['requirements']]
            for req in body['requirements']:
                if isinstance(req, dict) and req.get('type') == 'minecraft:item' and isinstance(req.get('stack'), dict):
                    req['stack'] = {'count': 1, **req['stack']}
                if isinstance(req, dict) and req.get('type') == 'minecraft:fluid':
                    fluid = req.get('fluid')
                    if isinstance(fluid, dict) and fluid.get('type') == 'neoforge:single' and 'fluid' in fluid:
                        req['fluid'] = {k: v for k, v in fluid.items() if k != 'type'}
    if kind in ('minecraft:smelting', 'minecraft:blasting', 'minecraft:smoking', 'minecraft:campfire_cooking'):
        if 'cookingTime' in body and 'cookingtime' not in body:
            body['cookingtime'] = body.pop('cookingTime')
    if kind == 'minecraft:crafting_shapeless' and isinstance(body.get('ingredients'), list):
        body['ingredients'] = sorted(body['ingredients'], key=lambda x: json.dumps(x, sort_keys=True))
    codec_defaults(kind, body)
    return [kind, body]


def canonical_numbers(value):
    # Codec JSON emits 0.0 for JS 0. Keep booleans, strings and non-integral chances intact.
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, list):
        return [canonical_numbers(v) for v in value]
    if isinstance(value, dict):
        return {k: canonical_numbers(v) for k, v in value.items()}
    return value


def signature(normalized):
    return json.dumps(canonical_numbers(normalized), sort_keys=True, separators=(',', ':'))


def mirror_permutations(left, right, changes):
    """Only accept a complete bijection within one numbered press family."""
    groups = defaultdict(list)
    for row in changes:
        key = row['id']
        match = ACTIVE.mirror and ACTIVE.mirror.fullmatch(key)
        if match:
            groups[match[1]].append(key)
    pairs = []
    for keys in groups.values():
        targets = defaultdict(deque)
        for key in keys:
            targets[signature(payload(right[key]))].append(key)
        matched = []
        for key in keys:
            options = targets[signature(payload(left[key]))]
            if not options:
                break
            matched.append(dict(static=key, runtime=options.popleft()))
        else:
            pairs.extend(matched)
    return pairs


def quantity_warnings(static, runtime=None):
    rows = []
    for key, record in sorted(static.items()):
        warnings = []
        corrected = effective(record, warnings)
        if not warnings:
            continue
        live = payload(runtime[key]) if runtime and key in runtime else None
        verified = live == payload(dict(record, json=corrected)) if live is not None else None
        rows.extend(dict(w, verified=verified) for w in warnings)
    return rows


def difference_reason(row, verified):
    """Keep the original discrepancy, even when its calculation is verified."""
    if row['staticType'] != row['runtimeType']:
        return '配方类型变化'
    if row['id'] in verified:
        return '数量按服务端值计算，已核对'
    if row['emptyRuntimeBody']:
        return '服务端编码为空，需另验配方行为'
    if row['fields'] == ['energyRequired']:
        return '能耗字段差异'
    if row['fields'] == ['id']:
        return '配方内部 ID 差异'
    if row['fields'] == ['result']:
        a = row['static'].get('result')
        b = row['runtime'].get('result')
        if isinstance(a, dict) and 'nbt' in a and {k: v for k, v in a.items() if k != 'nbt'} == b:
            return '产物 NBT 未保留'
    return '原料、产物或其他字段待核对'


def compare(static, runtime):
    meta = runtime.get('meta', {})
    if meta.get('source') == 'static-collect' or not meta.get('exportedAt'):
        raise ValueError('需要服务器导出的快照')
    left, right = index(static), index(runtime)
    result = dict(status='compared', exportedAt=meta['exportedAt'], staticCount=len(left), runtimeCount=len(right),
                  unchanged=0, normalized=[], changed=[], matchedAuto=[], unverified=[], tags={}, skippedTags=[])
    result["quantityWarnings"] = quantity_warnings(left, right if meta.get("format", 1) >= 2 else None)
    registered = runtime.get('registeredItems')
    items = set(registered) if isinstance(registered, list) and all(isinstance(i, str) for i in registered) else set()
    result['missingOutputs'] = {}
    result['registryConflicts'] = {}
    for key in sorted(left.keys() & right.keys()):
        item = left[key].get('missingOutput')
        if item and 'minecraft:bread' in items:
            field = 'registryConflicts' if item in items else 'missingOutputs'
            result[field][key] = item
        a, b = payload(left[key]), payload(right[key])
        if a and b and a[0] == b[0] == 'immersiveengineering:mineral_mix':
            tags = static.get('tags', {}).get('item')
            for field in ('ores', 'spoils'):
                if tags and isinstance(a[1].get(field), list) and isinstance(b[1].get(field), list):
                    a[1][field] = mineral_pool(a[1][field], tags)
                    b[1][field] = mineral_pool(b[1][field])
        if a is None or b is None or meta.get('format', 1) < 2:
            result['unverified'].append(key)
        elif a == b:
            result['unchanged'] += 1
            if left[key]['json'] != right[key]['json']:
                result['normalized'].append(key)
        else:
            fields = [k for k in sorted(a[1].keys() | b[1].keys())
                      if k not in a[1] or k not in b[1] or a[1][k] != b[1][k]]
            result['changed'].append(dict(id=key, fields=fields, staticType=a[0], runtimeType=b[0],
                                          static={k: a[1][k] for k in fields if k in a[1]},
                                          runtime={k: b[1][k] for k in fields if k in b[1]},
                                          emptyRuntimeBody=not right[key]['json']))
    result['renumbered'] = mirror_permutations(left, right, result['changed'])
    moved = {pair['static'] for pair in result['renumbered']}
    result['changed'] = [row for row in result['changed'] if row['id'] not in moved]
    verified = {w['id'] for w in result['quantityWarnings'] if w['verified'] is True}
    for row in result['changed']:
        row['reason'] = difference_reason(row, verified)
        source = left[row['id']]
        row['origin'] = source.get('file') or source.get('jar') or source.get('layer')
    unmatched = right.keys() - left.keys()
    candidates = defaultdict(deque)
    for key in sorted(unmatched):
        normalized = payload(right[key])
        if normalized is None:
            result['unverified'].append(key)
        elif meta.get('format', 1) >= 2:
            candidates[signature(normalized)].append(key)
    result['staticOnly'] = []
    for key in sorted(left.keys() - right.keys()):
        row = left[key]
        normalized = payload(row) if row.get('auto_id') and candidates else None
        if normalized is not None and (matches := candidates.get(signature(normalized))):
            live = matches.popleft()
            unmatched.remove(live)
            result['matchedAuto'].append(dict(static=key, runtime=live))
        else:
            result['staticOnly'].append(key)
    result['runtimeOnly'] = sorted(unmatched)
    for kind in KINDS:
        a, b = static['tags'].get(kind), runtime.get('tags', {}).get(kind)
        if not isinstance(a, dict) or not isinstance(b, dict) or (a and not b):
            result['skippedTags'].append(kind)
            continue
        changes = {}
        for tag in sorted(a.keys() | b.keys()):
            if not isinstance(a.get(tag, []), list) or not isinstance(b.get(tag, []), list):
                raise ValueError('无效标签 ' + tag)
            old, new = set(a.get(tag, [])), set(b.get(tag, []))
            if old != new or tag not in a or tag not in b:
                changes[tag] = dict(added=sorted(new - old), removed=sorted(old - new),
                                    status='runtimeOnly' if tag not in a else 'staticOnly' if tag not in b else 'changed')
        result['tags'][kind] = changes
    return result


RESOLUTIONS = {
    "value": "已核实生效值", "metadata": "元数据差异", "sample": "仅指定组合通过",
    "blocked": "已实测阻塞", "review": "待复核",
}


def resolution(key, status, sample, record, warnings):
    """Scope the evidence separately from raw JSON differences and recipe availability."""
    if status == "quantity" and warnings and all(w["verified"] is True for w in warnings):
        return "value", {"values": [{k: w[k] for k in ("field", "declared", "effective")} for w in warnings]}
    if status == "energy":
        return "value", {"values": [dict(field="energyRequired", declared=record["json"]["energyRequired"],
                                        effective=sample["energyRequired"])]}
    if status in ("internal_id", "display"):
        return "metadata", {}
    if status in ("empty_output", "empty_tag"):
        return "blocked", {}
    if status == "sample_match":
        hits = [t for t in sample["trials"] if t.get("matches") is True]
        wins = sum(t.get("selected") == key for t in hits)
        return ("sample" if wins and wins == len(hits) else "review"), dict(
            matched=len(hits), selected=wins, tested=len(sample["trials"]))
    return "review", {}


def reconcile(data, static, runtime, source, digest):
    """Keep the raw codec comparison intact. Only attach observations from the exact snapshot."""
    from recipe_graph.adapters import PROBE
    data['snapshotSha256'] = digest
    sidecar = source.with_name('interaction_probe.json')
    observations = {}
    if hasattr(PROBE, 'codec_evidence') and sidecar.is_file():
        try:
            probe = json.loads(sidecar.read_text('utf-8-sig'))
            if probe.get('codecSnapshot') == digest:
                samples = probe.get('codecEvidence', [])
                if not isinstance(samples, list) or not all(isinstance(v, dict) and isinstance(v.get('id'), str) for v in samples):
                    raise ValueError('invalid probe samples')
                observations = {v['id']: v for v in samples}
                if len(samples) != len(observations):
                    observations = {}
                    data['probeWarning'] = '配方实测 ID 重复'
            elif probe.get('codecEvidence'):
                data['probeWarning'] = '实测与运行时快照不匹配'
        except (ValueError, OSError, TypeError, KeyError, AttributeError):
            data['probeWarning'] = '配方实测文件不可读'
    left, right = index(static), index(runtime)
    errors = {e.get('id'): e.get('error') for e in runtime['meta'].get('errors') or [] if isinstance(e, dict)}
    amounts = defaultdict(list)
    for warning in data['quantityWarnings']:
        amounts[warning['id']].append(warning)
    findings = {}
    changes = {row['id']: row for row in data['changed']}
    for key in sorted(set(changes) | set(data['unverified'])):
        change = changes.get(key, {})
        status, note = 'review', change.get('reason') or errors.get(key) or '编码无法核对'
        if amounts.get(key) and all(w["verified"] is True for w in amounts[key]):
            status = 'quantity'
        extra = {}
        if key in observations and key in left and key in right:
            sample = observations[key]
            result = PROBE.codec_evidence(left[key], right[key], change, sample, data['missingOutputs'].get(key),
                                          runtime.get('tags', {}).get('item', {}))
            extra['observation'] = sample
            if result:
                status, note = result
            elif sample.get('error'):
                note = '实测失败，保留原差异 · ' + str(sample['error'])[:200]
        if key in errors:
            extra['codecError'] = errors[key]
        if key in data['missingOutputs']:
            extra['missingOutput'] = data['missingOutputs'][key]
        outcome, details = resolution(key, status, extra.get('observation'), left.get(key), amounts.get(key))
        if status == 'sample_match' and outcome == 'review':
            note += '。缺少配方管理器选中本配方的记录'
        findings[key] = dict(status=status, note=note, resolution=outcome, resolutionLabel=RESOLUTIONS[outcome],
                             **details, **extra)
    data['reconciliation'] = findings
    data['evidenceCounts'] = dict(Counter(x['status'] for x in findings.values()))
    data['resolutionCounts'] = dict(Counter(x['resolution'] for x in findings.values()))


def report(static, kubejs, output, path=None):
    source = path or kubejs / 'exported' / EXPORT_FILE
    try:
        content = source.read_bytes()
        runtime = json.loads(content.decode('utf-8-sig'))
        data = compare(static, runtime)
        reconcile(data, static, runtime, source, hashlib.sha256(content).hexdigest())
        stamp = datetime.fromisoformat(data['exportedAt']).timestamp()
        data['stale'] = any(p.stat().st_mtime > stamp for folder in ('server_scripts', 'startup_scripts', 'data')
                            for p in (kubejs / folder).rglob('*') if p.is_file())
    except FileNotFoundError:
        data = dict(status='missing', message='未找到运行时快照，本次仅静态分析')
    except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError) as exc:
        data = dict(status='invalid', message='运行时快照不可用，已保留静态分析。' + str(exc))
    if data['status'] == 'compared':
        data['message'] = (f"导出于 {data['exportedAt']}。同 ID 归一化一致 {data['unchanged']}，"
                           f"自动 ID 对齐 {len(data['matchedAuto'])}，镜像编号互换 {len(data['renumbered'])}，内容差异 {len(data['changed'])}，"
                           f"仅静态 {len(data['staticOnly'])}，仅运行时 {len(data['runtimeOnly'])}，"
                           f"无法核对内容 {len(data['unverified'])}，标签差异 {sum(map(len, data['tags'].values()))}。")
        if data.get('probeWarning'):
            data['message'] += ' ' + data['probeWarning'] + '，未采用该探针数据。'
        if data.get('resolutionCounts'):
            data['message'] += ' 同 ID 差异核查结果为' + '、'.join(
                f"{label} {data['resolutionCounts'].get(key, 0)}" for key, label in RESOLUTIONS.items()) + '。'
        if data['missingOutputs']:
            data['message'] += f" 服务端注册表确认 {len(data['missingOutputs'])} 条静态配方产物未注册，已阻止用于可达性推导。"
        if data['registryConflicts']:
            data['message'] += f" {len(data['registryConflicts'])} 条产物已注册，请更新静态缺失清单。"
        if data['stale']:
            data['message'] += ' 部分本地文件比快照新，请在重载后复核。'
        if data['skippedTags']:
            data['message'] += ' 未比较的标签表 ' + '、'.join(data['skippedTags'])
    if "quantityWarnings" not in data:
        data["quantityWarnings"] = quantity_warnings({r["id"]: r for r in static.get("recipes", [])})
    warnings = data["quantityWarnings"]
    if warnings:
        verified = sum(row["verified"] is True for row in warnings)
        data["message"] += f" 数量告警 {len(warnings)} 项，其中 {verified} 项按计算值核对一致。"
    (output / 'runtime_diff.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), 'utf8')
    return data['message']


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--summary", type=Path)
    args = parser.parse_args()
    static = json.loads((args.out / EXPORT_FILE).read_text("utf8"))
    message = report(static, REPO_ROOT / "kubejs", args.out, args.snapshot)
    print(message)
    if args.summary:
        with args.summary.open("a", encoding="utf8") as stream:
            print(message, file=stream)
    if json.loads((args.out / "runtime_diff.json").read_text("utf8"))["status"] != "compared":
        raise SystemExit(1)
