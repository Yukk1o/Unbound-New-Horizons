import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from recipe_graph.adapters.project.probe import codec_cases, codec_evidence
from recipe_graph.paths import EXPORT_FILE
from recipe_graph.reporting.diagnose import Report
from recipe_graph.runtime.runtime_diff import report
from recipe_graph.runtime.runtime_graph import prepare
from recipe_graph.sources.source_rules import classify
from tests.ubnh.test_runtime import snapshot


class CodecEvidenceTests(unittest.TestCase):
    def test_machine_targets_have_first_copy_reports(self):
        from recipe_graph.paths import MACHINES, rule_path
        probes = json.loads(MACHINES.read_text('utf8'))['firstMachineProbes']
        targets = json.loads(rule_path('graph').read_text('utf8'))['startupProbes']
        self.assertFalse(set(probes) - set(targets))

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
            self.assertEqual(diff['resolutionCounts'], {'blocked': 1})
            ai = Report(dict(recipes={}, views=dict(graph={}), runtime=diff)).query('recipe', rid)
            self.assertFalse(ai['inGraph'])
            self.assertEqual(ai['runtimeEvidence']['codecError'], 'codec encode failed')
            for bad in (run([sample, sample]), run([None]), run([sample], 'wrong')):
                self.assertIn('probeWarning', bad)
                self.assertEqual(bad['evidenceCounts'], {'review': 1})
                self.assertEqual(bad['resolutionCounts'], {'review': 1})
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
        self.assertEqual(check(trials=[dict(hit, selected="a:competitor")]), 'review')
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
            self.assertIn('材料分支', graph['blockedReason'])
            self.assertNotIn('testedGrid', graph)
            path.write_bytes(path.read_bytes() + b' ')
            with self.assertRaisesRegex(ValueError, '摘要'):
                prepare(folder, path)

    def test_casting_requires_same_material_winner_amount_and_cast(self):
        from recipe_graph.extensions.modernfoundry import material_variants
        part, ingot = 'modernfoundry:fake_storage_block', 'modernfoundry:fake_ingot'
        mat = 'modernfoundry:invar'
        tags = {'fluid': {'a:molten': ['a:liquid']}, 'item': {'a:casts': ['a:cast']}}
        mapping = dict(type='modernfoundry:material_fluid', json=dict(output=mat, fluid=dict(tag='a:molten', amount=90)))
        trial = dict(matches=True, selected='a:basin', station='modernfoundry:scorched_basin', cast='minecraft:air',
                     consumed=False, material=mat, count=1, output=part, amount=810, required=810, fluid='a:liquid')
        basin = dict(id='a:basin', type='modernfoundry:basin_casting_material', json=dict(result=part, item_cost=9),
                     castingProbe=dict(trials=[trial, trial]))
        hit = dict(matches=True, selected='a:unpack', output=ingot, count=9, material=mat)
        craft = dict(id='a:unpack', type='modernfoundry:crafting_shapeless_materials', materialSampleMatched=True,
                     json=dict(ingredients=[dict(item=part)], parts=1), craftProbe=dict(grid=[[part]], trials=[hit]))
        records = [mapping, basin, craft]
        cast, convert = material_variants(records, tags)
        self.assertEqual(cast['outputs'], convert['inputs'][0]['alts'])
        self.assertEqual(cast['inputs'][0]['count'], 810)
        self.assertTrue(cast['inputs'][1]['machine'])
        self.assertEqual(convert['outputs'], ['@material/' + ingot + '/' + mat])
        hit['material'] = 'a:other'
        self.assertEqual(material_variants(records, tags), [cast])
        hit.update(material=mat, selected='a:other')
        self.assertEqual(material_variants(records, tags), [cast])
        for change in [dict(selected='other'), dict(required=90, amount=90), dict(cast='a:cast'),
                       dict(fluid='a:other'), dict(output=ingot), dict(matches=False)]:
            basin['castingProbe']['trials'] = [dict(trial, **change)]
            self.assertFalse(material_variants(records, tags))
        basin.update(type='modernfoundry:table_casting_material', json=dict(result=ingot, item_cost=1, cast=dict(tag='a:casts')))
        trial.update(station='modernfoundry:scorched_table', cast='a:cast', output=ingot, amount=90, required=90)
        basin['castingProbe']['trials'] = [trial]
        self.assertTrue(material_variants(records, tags)[0]['inputs'][2]['tool'])
        trial['consumed'] = True
        self.assertFalse(material_variants(records, tags))
        basin['json']['cast_consumed'] = True
        self.assertFalse(material_variants(records, tags)[0]['inputs'][2]['tool'])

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
        self.assertIn('近似标签 #c:strings', result[1])
        self.assertNotIn('近似标签', codec_evidence(row, row, change, sample, None, {'c:strings': ['a:y']})[1])
        self.assertNotIn('#c:string', codec_evidence(row, row, change, sample, None, {})[1])
        check = dict(slot=0, tag="c:string", present=False, members=0, control="c:strings", controlMatches=True)
        tags = {"c:strings": ["minecraft:string"]}

        def evaluate(checks, exported=tags):
            trial = dict(sample["trials"][0], tagChecks=checks)
            return codec_evidence(row, row, change, dict(sample, trials=[trial]), None, exported)

        self.assertEqual(evaluate([check])[0], "empty_tag")
        self.assertIn("未注册", evaluate([check])[1])
        self.assertIn("已注册但无成员", evaluate([dict(check, present=True)])[1])
        self.assertEqual(evaluate([check], {**tags, "c:string": ["a:member"]})[0], "no_match")
        for invalid in [[], [check, check], [dict(check, slot=1)], [dict(check, slot=False)],
                        [dict(check, members=False)], [dict(check, members=1)], [dict(check, tag="c:strings")],
                        [dict(check, controlMatches=False)], [dict(check, control="c:unknown")]]:
            self.assertEqual(evaluate(invalid)[0], "no_match")
        raw["key"]["s"]["component"] = "extra"
        self.assertEqual(evaluate([check])[0], "no_match")

    def test_resolution_requires_actual_manager_selection_and_all_verified_values(self):
        from recipe_graph.runtime.runtime_diff import resolution
        sample = dict(trials=[dict(matches=True)])
        self.assertEqual(resolution('r', 'sample_match', sample, {}, None)[0], "review")
        sample["trials"][0]["selected"] = "r"
        self.assertEqual(resolution('r', 'sample_match', sample, {}, None),
                         ("sample", dict(matched=1, selected=1, tested=1)))
        amount = dict(verified=True, declared=9, effective=1, field="count")
        self.assertEqual(resolution("r", "quantity", None, {}, [amount])[0], "value")
        self.assertEqual(resolution("r", "quantity", None, {}, [amount, dict(amount, verified=False)])[0], "review")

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
