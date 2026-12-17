import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from recipe_graph.adapters.ubnh.probe import codec_cases, codec_evidence
from recipe_graph.paths import EXPORT_FILE
from recipe_graph.reporting.diagnose import Report
from recipe_graph.runtime.runtime_diff import report
from recipe_graph.runtime.runtime_graph import prepare
from recipe_graph.sources.source_rules import classify
from tests.ubnh.test_runtime import snapshot


class CodecEvidenceTests(unittest.TestCase):
    def test_toast_needs_same_snapshot_and_registry(self):
        rid = 'cookingforblockheads:croptopia/toast'
        kind = 'cookingforblockheads:toaster'
        item = 'croptopia:toast'
        row = dict(id=rid, type=kind, json=dict(ingredient=dict(item='minecraft:bread'), result=dict(item=item)),
                   missingOutput=item)
        sample = dict(id=rid, type=kind, mode='toast', matchesBread=True, output='minecraft:air', count=0, empty=True)
        live = snapshot(dict(id=rid, type=kind, fallback={'ingredients': []}))
        live['registeredItems'] = ['minecraft:bread']
        live['meta']['errors'] = [dict(id=rid, error='codec encode failed')]
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / 'snapshot.json'
            path.write_bytes(json.dumps(live).encode())
            digest = hashlib.sha256(path.read_bytes()).hexdigest()

            def run(samples, sha=digest):
                probe = dict(codecSnapshot=sha, codecEvidence=samples)
                (root / 'interaction_probe.json').write_text(json.dumps(probe), 'utf8')
                report(snapshot(row), root, root, path)
                diff = json.loads((root / 'runtime_diff.json').read_text('utf8'))
                self.assertEqual(diff['unverified'], [rid])
                return diff

            diff = run([sample])
            self.assertEqual(diff['evidenceCounts'], {'empty_output': 1})
            ai = Report(dict(recipes={}, views=dict(graph={}), runtime=diff)).query('recipe', rid)
            self.assertFalse(ai['inGraph'])
            self.assertEqual(ai['runtimeEvidence']['codecError'], 'codec encode failed')
            for bad in (run([sample, sample]), run([None]), run([sample], 'wrong')):
                self.assertIn('probeWarning', bad)
                self.assertEqual(bad['evidenceCounts'], {'review': 1})
            live['registeredItems'].append(item)
            path.write_bytes(json.dumps(live).encode())
            self.assertEqual(run([sample], hashlib.sha256(path.read_bytes()).hexdigest())['evidenceCounts'], {'review': 1})

    def test_material_conversion_checks_actual_components(self):
        output = 'modernfoundry:fake_ingot'
        raw = dict(ingredients=[dict(item='modernfoundry:fake_storage_block')], parts=1, result=dict(item=output, count=9))
        kind = 'modernfoundry:crafting_shapeless_materials'
        row = dict(id='a:test', type=kind, json=raw)
        key, _, mode, grid = codec_cases([row])[0]
        material = 'modernfoundry:invar'
        hit = dict(matches=True, output=output, count=9, material=material, applied=material, resultMaterial=material)
        sample = dict(id=key, mode=mode, type=kind, output=output, count=9, slots=1, parts=1,
                      empty=False, grid=grid, scannedMaterials=98, trials=[hit])
        change = dict(staticType=kind, runtimeType=kind, emptyRuntimeBody=True)

        def check(**override):
            return codec_evidence(row, row, change, dict(sample, **override), None, {})[0]

        self.assertEqual(check(), 'sample_match')
        self.assertEqual(check(trials=[]), 'no_material')
        self.assertEqual(check(trials=[hit, hit]), 'review')
        self.assertEqual(check(grid=[]), 'review')
        for fields in [dict(count=1), dict(applied='modernfoundry:unknown'), dict(resultMaterial=None)]:
            self.assertEqual(check(trials=[dict(hit, **fields)]), 'review')
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            static = dict(snapshot(row), mobDrops={})
            (folder / EXPORT_FILE).write_text(json.dumps(static), 'utf8')
            (folder / 'mods.json').write_text('{}', 'utf8')
            path = folder / 'snapshot.json'
            path.write_bytes(json.dumps(snapshot(dict(row, json={}))).encode())
            probe = dict(codecSnapshot=hashlib.sha256(path.read_bytes()).hexdigest(), codecEvidence=[sample])
            (folder / 'interaction_probe.json').write_text(json.dumps(probe), 'utf8')
            report(static, folder, folder, path)
            prepare(folder, path)
            records = json.loads((folder / 'live' / EXPORT_FILE).read_text('utf8'))['recipes']
            graph = dict(id=key, type=kind, inputs=[])
            classify([graph], records, set())
            self.assertIn('获取路径', graph['blockedReason'])
            self.assertNotIn('testedGrid', graph)
            path.write_bytes(path.read_bytes() + b' ')
            with self.assertRaisesRegex(ValueError, '摘要'):
                prepare(folder, path)

    def test_specific_slot_and_missing_tag(self):
        kind = 'modernfoundry:crafting_shaped_materials'
        raw = dict(pattern=['s'], key={'s': dict(tag='c:string')}, parts='s', result=dict(item='a:boots'))
        row = dict(id='a:b', type=kind, json=raw)
        sample = dict(id='a:b', type=kind, mode='material', grid=[['minecraft:string']], slots=1, parts=1,
                      output='a:boots', count=1, empty=False, trials=[dict(matches=False, rejectedSlots=[0.0])])
        change = dict(staticType=kind, runtimeType=kind, emptyRuntimeBody=True)
        result = codec_evidence(row, row, change, sample, None, {'c:strings': ['minecraft:string']})
        self.assertEqual(result[0], 'no_match')
        self.assertIn('#c:string', result[1])
        self.assertNotIn('#c:string', codec_evidence(row, row, change, sample, None, {})[1])

    def test_fields_must_be_isolated(self):
        cases = [('mekanism:reaction', dict(energyRequired=1000), 'energyRequired', dict(energyRequired=0), 'energy'),
                 ('modernfoundry:basin_tool_casting', dict(id='a:c'), 'id', dict(internalId='a:c'), 'internal_id'),
                 ('hilt:crafting_shaped_retextured', dict(result=dict(id='a:x', nbt=dict(display=dict(Name='X')))),
                  'result', dict(customName=False, empty=False, count=1, output='a:x'), 'display')]
        for kind, raw, field, values, expected in cases:
            row = dict(type=kind, id='a:b', json=raw)
            sample = dict(id='a:b', type=kind, mode=codec_cases([row])[0][2], **values)
            change = dict(staticType=kind, runtimeType=kind, fields=[field], reason='产物 NBT 未保留')
            self.assertEqual(codec_evidence(row, row, change, sample, None, {})[0], expected)
            change['fields'].append('ingredients')
            self.assertIsNone(codec_evidence(row, row, change, sample, None, {}))
