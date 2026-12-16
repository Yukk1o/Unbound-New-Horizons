"""Compare the static collector output with an optional live RecipeManager snapshot."""
from collections import defaultdict, deque
from datetime import datetime
import json
import re
from pathlib import Path

from quantities import effective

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


CRAFT = {'kubejs:shaped': 'minecraft:crafting_shaped', 'kubejs:shapeless': 'minecraft:crafting_shapeless'}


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


def tool_predicate(value):
    """A nested ingredient list is a union, including inside an intersection."""
    if isinstance(value, list):
        return [tool_predicate(v) for v in value]
    if isinstance(value, dict) and isinstance(value.get('children'), list):
        children = tool_predicate(value['children'])
        if value.get('type') == 'neoforge:compound' and len(value) == 2:
            return children
        return dict(value, children=children)
    return value


def codec_defaults(kind, body):
    if kind in ('modernfoundry:severing', 'modernfoundry:entity_melting'):
        entity = body.get('entity')
        if isinstance(entity, dict) and isinstance(entity.get('types'), list) and all(
                isinstance(v, str) for v in entity['types']):
            body['entity'] = dict(entity, types=sorted(entity['types']))
    if kind in ('modernfoundry:casting_basin', 'modernfoundry:casting_table'):
        stack = body.get('result')
        if isinstance(stack, dict) and set(stack) == {'item'}:
            body['result'] = stack['item']
    if kind.startswith('modernfoundry:'):
        conditions = body.get('conditions')
        if isinstance(conditions, list) and conditions and all(
                isinstance(v, dict) and v.get('type') in ('hilt:tag_filled', 'hilt:tag_combination_filled')
                for v in conditions):
            del body['conditions']
        if 'tools' in body:
            body['tools'] = tool_predicate(body['tools'])
        if kind == 'modernfoundry:part_builder':
            body.setdefault('pattern_item', {'tag': 'modernfoundry:patterns/default'})
        if kind == 'modernfoundry:crafting_overslime_modifier':
            body.setdefault('tools', {'tag': 'modernfoundry:modifiable/durability'})
    if kind == 'minecraft:stonecutting' and isinstance(body.get('result'), dict):
        # Redundant legacy count only. Surface conflicts with the actual result stack.
        if body.get('count') == body['result'].get('count', 1):
            body.pop('count', None)
    if kind == 'hilt:crafting_shaped_retextured':
        texture, key = body.get('texture'), body.get('key')
        if isinstance(texture, str) and isinstance(key, dict) and texture in key:
            body['texture'] = key[texture]
        body.setdefault('match_all', False)
    if kind.startswith('new_horizoncore:'):
        if body.get('isXEIHidden') is False:
            del body['isXEIHidden']
        if kind in ('new_horizoncore:corridor_life', 'new_horizoncore:habitat_life',
                    'new_horizoncore:oxygen_field') and body.get('outputs') == {}:
            del body['outputs']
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
    kind = CRAFT.get(kind, kind)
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
    if kind.startswith('new_horizoncore:') and isinstance(body.get('duration'), float) and body['duration'] > 0:
        body['duration'] = int(body['duration'])
    if kind in ('unbound:zero_g_forging', 'unbound:separating'):
        field = 'ingredients' if kind == 'unbound:zero_g_forging' else 'choices'
        if isinstance(body.get(field), list):
            body[field] = [dict({'count': 1}, **v) if isinstance(v, dict) else v for v in body[field]]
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


def signature(row):
    return json.dumps(canonical_numbers(payload(row)), sort_keys=True, separators=(',', ':'))


def mirror_permutations(left, right, changes):
    """Only accept a complete bijection within one numbered press family."""
    groups = defaultdict(list)
    for row in changes:
        key = row['id']
        match = re.fullmatch(r'kubejs:series_mirror/((?:basic|adv)_unboundmm_plate_roller)_([0-9]+)', key)
        if match:
            groups[match[1]].append(key)
    pairs = []
    for keys in groups.values():
        targets = defaultdict(deque)
        for key in keys:
            targets[signature(right[key])].append(key)
        matched = []
        for key in keys:
            options = targets[signature(left[key])]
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


def compare(static, runtime):
    meta = runtime.get('meta', {})
    if meta.get('source') == 'static-collect' or not meta.get('exportedAt'):
        raise ValueError('需要服务器导出的快照')
    left, right = index(static), index(runtime)
    result = dict(status='compared', exportedAt=meta['exportedAt'], staticCount=len(left), runtimeCount=len(right),
                  unchanged=0, normalized=[], changed=[], matchedAuto=[], unverified=[], tags={}, skippedTags=[])
    result["quantityWarnings"] = quantity_warnings(left, right if meta.get("format", 1) >= 2 else None)
    for key in sorted(left.keys() & right.keys()):
        a, b = payload(left[key]), payload(right[key])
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
    unmatched = right.keys() - left.keys()
    candidates = defaultdict(deque)
    for key in sorted(unmatched):
        if payload(right[key]) is not None and meta.get('format', 1) >= 2:
            candidates[signature(right[key])].append(key)
        elif payload(right[key]) is None:
            result['unverified'].append(key)
    result['staticOnly'] = []
    for key in sorted(left.keys() - right.keys()):
        row = left[key]
        if row.get('auto_id') and payload(row) is not None and candidates[signature(row)]:
            live = candidates[signature(row)].popleft()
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


def report(static, kubejs, output, path=None):
    source = path or kubejs / 'exported/ubnh_recipes.json'
    try:
        runtime = json.loads(source.read_text('utf-8-sig'))
        data = compare(static, runtime)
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
