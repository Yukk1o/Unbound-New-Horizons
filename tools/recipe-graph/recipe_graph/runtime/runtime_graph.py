"""Prepare graph input from a fresh runtime export, keeping the static baseline intact."""
from recipe_graph.paths import EXPORT_FILE, OUT_DIR
import argparse
import hashlib
import json
from pathlib import Path
import shutil

from recipe_graph.extensions import activate, for_type
from recipe_graph.extensions.kubejs import crafting_type, dynamic
from recipe_graph.runtime.runtime_diff import KINDS, index, payload


def live_document(static, runtime, aliases=None):
    activate(static.get("extensions", ()), static.get("plugins"))
    if runtime['meta'].get('source') != 'runtime' or runtime['meta'].get('format') != 2:
        raise ValueError('需要格式 2 的服务端快照')
    records, skipped, supplemented = [], [], []
    baseline = index(static)
    for key, row in index(runtime).items():
        if payload(row) is None:
            skipped.append(key)
            continue
        raw = row['json']
        # MBD2 stores the machine type inside the codec payload.
        kind = raw.get('type', row['type'])
        kind = crafting_type(kind)
        layer = 'runtime'
        if raw == {} and kind in getattr(for_type(kind), "MATERIAL_CRAFT", ()):
            candidate = baseline.get(key, {})
            template = candidate.get('json')
            if (candidate.get('type') == kind and isinstance(template, dict)
                    and template.get('type', kind) == kind and template.get('result')
                    and (template.get('ingredients') if kind.endswith('shapeless_materials')
                         else template.get('key') and template.get('pattern'))):
                raw, layer = template, 'static-material-template'
                supplemented.append(key)
        record = {'id': key, 'type': kind, 'json': {**raw, 'type': kind}, 'layer': layer}
        source = baseline.get((aliases or {}).get(key, key), {})
        if source.get("craftActions") and crafting_type(source.get("type")) == kind:
            record["craftActions"] = source["craftActions"]
        elif dynamic(row):
            record['craftActions'] = row.get('craftActions') or ['unknown']
        records.append(record)
    if not records:
        raise ValueError('未导出可分析配方')
    fallback = [k for k in KINDS if not runtime.get('tags', {}).get(k)]
    tags = {k: (static['tags'] if k in fallback else runtime['tags']).get(k, {}) for k in KINDS}
    return {**({"extensions": static["extensions"]} if "extensions" in static else {}),
            **({"plugins": static["plugins"]} if "plugins" in static else {}),
            'registeredItems': runtime.get('registeredItems') or [],
            'removedOutputs': static.get('removedOutputs', {}),
            'interactions': static.get('interactions', {}),
            'washing': static.get('washing', []), 'worldLoot': static.get('worldLoot', {}),
            'toolParts': static.get('toolParts', {}), 'recipes': records, 'tags': tags, 'mobDrops': static['mobDrops'],
            'meta': {'source': 'runtime', 'recipeCount': len(records), 'skipped': skipped, 'materialTemplates': sorted(supplemented),
                     'staticTagFallback': fallback, 'exportedAt': runtime['meta']['exportedAt']}}


def prepare(folder, snapshot):
    def read(path):
        return json.loads(path.read_text('utf-8-sig'))
    static = read(folder / EXPORT_FILE)
    diff = read(folder / 'runtime_diff.json')
    aliases = {p['runtime']: p['static'] for kind in ('matchedAuto', 'renumbered') for p in diff.get(kind, [])}
    content = snapshot.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    if diff.get('snapshotSha256', digest) != digest:
        raise ValueError('快照与对账报告摘要不一致')
    data = live_document(static, json.loads(content.decode('utf-8-sig')), aliases)
    probe = snapshot.with_name('interaction_probe.json')
    from recipe_graph.adapters import PROBE
    if PROBE and probe.is_file():
        observed = read(probe)
        if observed.get('codecSnapshot', digest) != digest:
            raise ValueError('交互实测与快照摘要不一致')
        if observed.get('codecSnapshot') == digest == diff.get('snapshotSha256') and not diff.get('probeWarning'):
            data['meta']['probeSnapshot'] = digest
            rows = observed.get('codecEvidence', [])
            samples = {s['id']: s for s in rows if isinstance(s, dict) and isinstance(s.get('id'), str)}
            if len(samples) != len(rows):
                raise ValueError('配方实测 ID 重复或缺失')
            for record in data['recipes']:
                sample = samples.get(record['id'])
                if sample and sample.get('type') == record['type'] and 'error' not in sample and not sample.get('missing'):
                    if sample.get('mode') == 'casting' and record['layer'] == 'runtime':
                        record['castingProbe'] = sample
                    elif sample.get('mode') == 'material' and sample == diff.get('reconciliation', {}).get(record['id'], {}).get('observation'):
                        record['craftProbe'] = sample
                        finding = diff['reconciliation'][record['id']]
                        if finding.get('status') == 'empty_tag' and finding.get('resolution') == 'blocked':
                            record['verifiedEmptyTag'] = finding['note']
        if data['meta'].get('probeSnapshot') == digest:
            data.setdefault('interactions', {})['server'] = observed
            data['washing'] = PROBE.verified_washing(data['washing'], observed)
    live = folder / 'live'
    live.mkdir(exist_ok=True)
    if diff.get('exportedAt') != data['meta']['exportedAt']:
        raise ValueError('快照与对账报告时间不一致')
    diff['graphSource'] = data['meta']
    baseline = index(static)
    for record in data['recipes']:
        key = record['id']
        evidence = diff.get('reconciliation', {}).get(key, {})
        if (record.get('craftProbe') and record['layer'] == 'static-material-template'
                and evidence.get('status') == 'sample_match' and evidence['observation'].get('scannedMaterials')):
            record['materialSampleMatched'] = True
        source = baseline.get(aliases.get(key, key), {})
        for field in ('file', 'jar'):
            if source.get(field):
                record[field] = source[field]
    shutil.copyfile(folder / 'mods.json', live / 'mods.json')
    for key, obj in [(Path(EXPORT_FILE).stem, data), ('tags_final', data['tags']), ('runtime_diff', diff)]:
        (live / (key + '.json')).write_text(json.dumps(obj, ensure_ascii=False), 'utf8')
    print(data['meta'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--out', type=Path, default=OUT_DIR)
    args = parser.parse_args()
    prepare(args.out, args.snapshot)
