"""Prepare graph input from a fresh runtime export, keeping the static baseline intact."""
import argparse
import json
from pathlib import Path
import shutil

from runtime_diff import CRAFT, KINDS, index, payload


def live_document(static, runtime):
    if runtime['meta'].get('source') != 'runtime' or runtime['meta'].get('format') != 2:
        raise ValueError('需要格式 2 的服务端快照')
    records, skipped = [], []
    for key, row in index(runtime).items():
        if payload(row) is None:
            skipped.append(key)
            continue
        raw = row['json']
        # MBD2 stores the machine type inside the codec payload.
        kind = raw.get('type', row['type'])
        kind = CRAFT.get(kind, kind)
        records.append({'id': key, 'type': kind, 'json': {**raw, 'type': kind}, 'layer': 'runtime'})
    if not records:
        raise ValueError('未导出可分析配方')
    fallback = [k for k in KINDS if not runtime.get('tags', {}).get(k)]
    tags = {k: (static['tags'] if k in fallback else runtime['tags']).get(k, {}) for k in KINDS}
    return {'recipes': records, 'tags': tags, 'mobDrops': static['mobDrops'],
            'meta': {'source': 'runtime', 'recipeCount': len(records), 'skipped': skipped,
                     'staticTagFallback': fallback, 'exportedAt': runtime['meta']['exportedAt']}}


def prepare(folder, snapshot):
    def read(path):
        return json.loads(path.read_text('utf-8-sig'))
    data = live_document(read(folder / 'ubnh_recipes.json'), read(snapshot))
    live = folder / 'live'
    live.mkdir(exist_ok=True)
    diff = read(folder / 'runtime_diff.json')
    if diff.get('exportedAt') != data['meta']['exportedAt']:
        raise ValueError('快照与对账报告时间不一致')
    diff['graphSource'] = data['meta']
    shutil.copyfile(folder / 'mods.json', live / 'mods.json')
    for key, obj in [('ubnh_recipes', data), ('tags_final', data['tags']), ('runtime_diff', diff)]:
        (live / (key + '.json')).write_text(json.dumps(obj, ensure_ascii=False), 'utf8')
    print(data['meta'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--out', type=Path, default=Path(__file__).parent / 'out')
    args = parser.parse_args()
    prepare(args.out, args.snapshot)
