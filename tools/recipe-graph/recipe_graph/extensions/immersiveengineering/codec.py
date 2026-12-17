"""Fluid, stack and mineral serialization rules for the IE MapCodecs."""
import struct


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


def codec(kind, body):
    if kind == 'immersiveengineering:cloche' and 'results' in body:
        body['results'] = ie_stack(body['results'])
    if kind in ('immersiveengineering:crusher', 'immersiveengineering:metal_press',
                'immersiveengineering:bottling_machine', 'immersiveengineering:blueprint'):
        for field in ('input', 'inputs', 'result', 'results'):
            if field in body:
                body[field] = ie_stack(body[field])
        if isinstance(body.get('secondaries'), list):
            body['secondaries'] = [ie_secondary(v) for v in body['secondaries']]


def compare_payloads(kind, static, runtime, tags):
    if kind == 'immersiveengineering:mineral_mix' and tags:
        for field in ('ores', 'spoils'):
            if isinstance(static.get(field), list) and isinstance(runtime.get(field), list):
                static[field] = mineral_pool(static[field], tags)
                runtime[field] = mineral_pool(runtime[field])
