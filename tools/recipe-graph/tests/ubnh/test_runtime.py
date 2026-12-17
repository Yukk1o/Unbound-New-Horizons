import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from recipe_graph.server.ci_server import install_mods, run
from recipe_graph.runtime.runtime_diff import compare, report


def recipe(key, value=1, **extra):
    return dict(id=key, type="a:mix", json={"count": value}, **extra)


def snapshot(*recipes):
    return dict(meta=dict(exportedAt="2026-12-16T00:00:00Z", format=2, source="runtime", recipeCount=len(recipes),
                          encodedCount=len(recipes)), recipes=recipes, tags={"item": {"a:x": ["a:y"]}})


def jar(mid):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("META-INF/neoforge.mods.toml", f'[[mods]]\nmodId="{mid}"')
    return buf.getvalue()


class RuntimeTests(unittest.TestCase):
    def test_unmatched_payload_once_and_fifo(self):
        from recipe_graph.runtime import runtime_diff as diff
        left = snapshot(*(recipe(k, auto_id=True) for k in ('c', 'b', 'a')), recipe('manual'))
        right = snapshot(recipe('y'), recipe('x'), recipe('broken', error='failed'))
        with patch.object(diff, 'payload', wraps=diff.payload) as normalize, \
                patch.object(diff, 'signature', wraps=diff.signature) as sign:
            result = compare(left, right)
        self.assertEqual(normalize.call_count, 6)
        self.assertEqual(sign.call_count, 5)
        self.assertEqual(result['matchedAuto'], [dict(static='a', runtime='x'), dict(static='b', runtime='y')])
        self.assertEqual(result['staticOnly'], ['c', 'manual'])
        self.assertEqual(result['unverified'], ['broken'])
        right['meta']['format'] = 1
        self.assertFalse(compare(left, right)['matchedAuto'])

    def test_mineral_pool_checks_filtered_weights_and_runtime_probability(self):
        kind = 'immersiveengineering:mineral_mix'
        ore = {'id': 'a:ore'}
        drop = {'type': 'neoforge:not', 'value': {'type': 'neoforge:tag_empty', 'tag': 'a:empty'}}
        raw = dict(id='a:test', type=kind, json={'ores': [
            {'output': ore, 'chance': .8}, {'output': ore, 'chance': .2},
            {'output': ore, 'chance': .2}, {'output': ore, 'chance': .2, 'conditions': [drop]}],
            'spoils': [{'output': ore, 'chance': .6}]})
        live = dict(id='a:test', type=kind, json={'ores': [
            {'output': ore, 'chance': p} for p in (.6666667, .16666667, .16666667)], 'spoils': [ore]})
        self.assertEqual(compare(snapshot(raw), snapshot(live))['unchanged'], 1)
        self.assertEqual(raw['json']['ores'][0]['chance'], .8)
        live['json']['ores'][0]['chance'] = .6666666
        self.assertEqual(compare(snapshot(raw), snapshot(live))['changed'][0]['fields'], ['ores'])
        live['json']['ores'][0]['chance'] = .6666667
        drop['value']['tag'] = 'a:x'
        self.assertTrue(compare(snapshot(raw), snapshot(live))['changed'])

    def test_codec_defaults_preserve_nondefault_values(self):
        from recipe_graph.runtime.runtime_diff import payload
        def body(kind, **fields):
            return payload(dict(id='x:test', type=kind, json=fields))
        kind = 'unbound:separating'
        self.assertEqual(body(kind, oil=125, time=200), body(kind))
        self.assertNotEqual(body(kind, oil=126), body(kind))
        kind = 'forestry:bee_mutation'
        def water(**extra):
            block = dict(Name='minecraft:water', **extra)
            return body(kind, conditions=[dict(type='forestry:requires_resource', blocks=[block])])
        self.assertEqual(water(), water(Properties={'level': '0'}))
        self.assertNotEqual(water(), water(Properties={'level': '1'}))
        kind = 'supplementaries:confetti_dye'
        self.assertNotEqual(body(kind, max_dyes=5), body(kind, max_colors=4))

    def test_missing_toast_is_blocked_but_fallback_is_not_verified(self):
        from recipe_graph.collection.collect import mark_missing_outputs
        from recipe_graph.graph.recipes import normalize_all
        item = 'x:toast'
        raw = dict(id='a:test', type='cookingforblockheads:toaster',
                   json={'result': {'item': item}, 'ingredient': {'item': 'minecraft:bread'}})
        mark_missing_outputs({'a:test': raw}, set())
        self.assertNotIn('missingOutput', raw)
        mark_missing_outputs({'a:test': raw}, {item})
        self.assertIn(item, normalize_all([raw], {})[0][0]['blockedReason'])
        live = snapshot(dict(id='a:test', type=raw['type'], fallback={'ingredients': []}))
        live['registeredItems'] = ['minecraft:bread']
        diff = compare(snapshot(raw), live)
        self.assertEqual(diff['missingOutputs'], {'a:test': item})
        self.assertEqual(diff['unverified'], ['a:test'])
        live['registeredItems'].append(item)
        self.assertEqual(compare(snapshot(raw), live)['registryConflicts'], {'a:test': item})

    def test_codec_specific_predicates_and_defaults(self):
        from recipe_graph.runtime.runtime_diff import payload
        def norm(kind, **fields):
            return payload(dict(id="x:test", type=kind, json=fields))
        kind = "modernfoundry:severing"
        a = {"types": ["a:spider", "a:cave"]}
        b = {"types": list(reversed(a["types"]))}
        self.assertEqual(norm(kind, entity=a), norm(kind, entity=b))
        self.assertEqual(a["types"][0], "a:spider")
        self.assertNotEqual(norm(kind, entity=a, chance=.1), norm(kind, entity=b, chance=.2))
        self.assertNotEqual(norm(kind, entity=a), norm(kind, entity={"types": ["a:spider"]}))
        self.assertNotEqual(norm("x:other", entity=a), norm("x:other", entity=b))
        kind = "minecraft:stonecutting"
        item = {"id": "x:slab"}
        self.assertEqual(norm(kind, result=item, count=1), norm(kind, result=item))
        self.assertNotEqual(norm(kind, result=item, count=2), norm(kind, result=item))
        kind = "hilt:crafting_shaped_retextured"
        key = {"#": {"tag": "a:stone"}}
        self.assertEqual(norm(kind, key=key, texture="#"), norm(kind, key=key, texture=key["#"], match_all=False))
        self.assertNotEqual(norm(kind, key=key, texture="#"), norm(kind, key=key, texture="#", match_all=True))
        self.assertNotEqual(norm("farmersdelight:cooking", cookingtime=201), norm("farmersdelight:cooking"))
        self.assertNotEqual(norm("modernfoundry:casting_table", result={"item": "x:y", "count": 2}),
                            norm("modernfoundry:casting_table", result="x:y"))

    def test_codec_defaults_keep_quantities_and_probabilities(self):
        def body(kind, **fields):
            return dict(id='x:test', type=kind, json=fields)
        def same(a, b):
            return compare(snapshot(a), snapshot(b))['unchanged'] == 1
        kind = 'immersiveengineering:crusher'
        item = {'item': 'x:dust'}
        raw = body(kind, result={'basePredicate': item, 'count': 1},
                   secondaries=[{'output': item, 'chance': 1, 'conditions': []}])
        live = body(kind, result=item, secondaries=[item])
        self.assertTrue(same(raw, live))
        raw['json']['result']['count'] = 2
        self.assertFalse(same(raw, live))
        kind = 'enderio:sag_milling'
        self.assertTrue(same(body(kind, outputs=[{'item': item, 'chance': 1}]), body(kind, outputs=[{'item': item}])))
        self.assertFalse(same(body(kind, outputs=[{'item': item, 'chance': 0.5}]), body(kind, outputs=[{'item': item}])))
        kind = 'new_horizoncore:basic_arc_furnacing'
        self.assertTrue(same(body(kind, duration=17.77), body(kind, duration=17)))
        self.assertFalse(same(body(kind, duration=17.77), body(kind, duration=18)))

    def test_trend_detects_replaced_ids_and_skipped_tags(self):
        from recipe_graph.runtime.runtime_trend import trend
        old = compare(snapshot(recipe('one')), snapshot(recipe('two')))
        new = compare(snapshot(recipe('three')), snapshot(recipe('two')))
        old['tags']['fluid'] = {'x:water': {}}
        rows = trend(new, old)
        self.assertEqual(rows['staticOnly']['added'], ['three'])
        self.assertEqual(rows['staticOnly']['removed'], ['one'])
        self.assertEqual(rows['tags']['removed'], [])
        self.assertNotIn('added', trend(new)['runtimeOnly'])

    def test_declared_nested_packs(self):
        from recipe_graph.collection.collect import scan_mods
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as pack:
            pack.writestr('data/x/recipe/one.json', '{"type":"x:inner"}')
            pack.writestr('data/x/recipe/two.json', '{"type":"x:inner"}')
            pack.writestr('data/c/tags/item/dusts/test.json', '{"values":["x:dust"]}')
        with tempfile.TemporaryDirectory() as tmp:
            with zipfile.ZipFile(Path(tmp) / 'outer.jar', 'w') as parent:
                parent.writestr('META-INF/jarjar/metadata.json', json.dumps({'jars': [
                    {'path': 'META-INF/jarjar/pack.jar'}, {'path': 'absent.jar'}]}))
                parent.writestr('META-INF/jarjar/pack.jar', buf.getvalue())
                parent.writestr('META-INF/jarjar/unused.jar', jar('unused'))
                parent.writestr('data/x/recipe/two.json', '{"type":"x:outer"}')
            data, stats = scan_mods(tmp)
            self.assertEqual((stats['jars'], stats['nested_jars'], stats['jarjar_skipped']), (1, 1, 1))
            self.assertNotIn('unused', data['mods'])
            self.assertEqual(data['recipes']['x:one']['jar'], 'outer.jar!/META-INF/jarjar/pack.jar')
            self.assertEqual(data['recipes']['x:two']['type'], 'x:outer')
            self.assertEqual(data['tags']['item']['c:dusts/test'], ['x:dust'])

    def test_enderio_furnace_mirror(self):
        from recipe_graph.extensions.enderio import enderio_smelting
        mods = {"enderio": {"jar": "enderio-8.2.14-beta.jar"}}
        furnace = {"type": "minecraft:smelting", "auto_id": True, "json": {
            "ingredient": [{"item": "x:a"}, {"item": "x:b"}], "result": {"id": "x:c", "count": 3}}}
        recipes = {"x:ore": furnace, "x:blast": dict(furnace, type="minecraft:blasting")}
        self.assertFalse(enderio_smelting(recipes, {}))
        rid = "enderio:smelting/x/ore"
        mirrors = enderio_smelting(recipes, mods)
        self.assertEqual(list(mirrors), [rid])
        self.assertEqual(mirrors[rid]["json"]["inputs"][0]["type"], "neoforge:compound")
        self.assertEqual(mirrors[rid]["json"]["output"]["count"], 3)
        self.assertTrue(mirrors[rid]["auto_id"])
        self.assertFalse(enderio_smelting({**recipes, **mirrors}, mods))

    def test_mirror_permutation_requires_complete_match(self):
        def mirror(n, count):
            return recipe("kubejs:series_mirror/basic_unboundmm_plate_roller_" + str(n), count)
        left = snapshot(mirror(1, 2), mirror(2, 3), mirror(3, 3))
        right = snapshot(mirror(1, 3.0), mirror(2, 2), mirror(3, 3))
        result = compare(left, right)
        self.assertEqual(len(result["renumbered"]), 2)
        self.assertFalse(result["changed"])
        right["recipes"][1]["json"]["count"] = 4
        result = compare(left, right)
        self.assertEqual(len(result["changed"]), 2)
        self.assertFalse(result["renumbered"])
        self.assertEqual(len(compare(snapshot(recipe("a"), recipe("b", 2)),
                                     snapshot(recipe("b"), recipe("a", 2)))["changed"]), 2)

    def test_auto_id_numeric_defaults(self):
        def match(kind, a, b):
            static = dict(id="auto", type=kind, json=a, auto_id=True)
            live = dict(id="live", type=kind, json=b)
            return bool(compare(snapshot(static), snapshot(live))["matchedAuto"])
        self.assertTrue(match("ltxi:material_fusing", {"craft_time": 200}, {}))
        self.assertFalse(match("ltxi:material_fusing", {"craft_time": 201}, {}))
        self.assertTrue(match("ltxi:garden_simulating", {"consume_chance": 0}, {"consume_chance": 0.0}))
        self.assertFalse(match("ltxi:garden_simulating", {"consume_chance": 0}, {"consume_chance": False}))
        self.assertFalse(match("ltxi:garden_simulating", {"consume_chance": 0}, {"consume_chance": 0.01}))
        self.assertTrue(match("immersiveengineering:bottling_machine",
                              {"results": [{"id": "x:test", "count": 1}]}, {"results": [{"id": "x:test"}]}))
        self.assertFalse(match("immersiveengineering:bottling_machine",
                               {"results": [{"id": "x:test", "count": 2}]}, {"results": [{"id": "x:test"}]}))

    def test_first_tag_member_is_guarded(self):
        from recipe_graph.collection.collect import apply_tag_order
        tag = "c:ingots/silver"
        members = ["enderio_evolution:silver_ingot", "immersiveengineering:ingot_silver"]
        mods = {"enderio_evolution": {"jar": "enderio_evolution-3.1.6-NeoForge-1.21.1.jar"},
                "immersiveengineering": {"jar": "ImmersiveEngineering-1.21.1-12.4.2-194.jar"}}
        tags = {tag: members}
        apply_tag_order(tags, {}, {})
        self.assertEqual(tags[tag], members)
        apply_tag_order(tags, mods, {tag: []})
        self.assertEqual(tags[tag], members)
        apply_tag_order(tags, mods, {})
        self.assertEqual(tags[tag], members[::-1])
        tags[tag] = members + ["other:silver"]
        apply_tag_order(tags, mods, {})
        self.assertEqual(tags[tag], members + ["other:silver"])

    def test_diff(self):
        a = snapshot(recipe("changed"), recipe("same"), recipe("gone", 3), recipe("auto", auto_id=True),
                     recipe("auto2", auto_id=True), recipe("bad"))
        a["tags"]["item"]["a:x"] = ["a:z"]
        b = snapshot(recipe("changed", 2), recipe("same"), recipe("generated"), recipe("new", 4),
                     {"id": "bad", "fallback": {}})
        diff = compare(a, b)
        self.assertEqual(diff["unchanged"], 1)
        self.assertEqual(diff["changed"][0]["fields"], ["count"])
        self.assertEqual(diff["unverified"], ["bad"])
        self.assertEqual(diff["runtimeOnly"], ["new"])
        self.assertEqual(diff["staticOnly"], ["auto2", "gone"])
        self.assertEqual(diff["tags"]["item"]["a:x"]["added"], ["a:y"])
        self.assertEqual(diff["skippedTags"], ["fluid", "chemical"])

    def test_missing_or_incomplete(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            doc = snapshot(recipe("one"))
            report(doc, root, root)
            output = root / "runtime_diff.json"
            self.assertEqual(json.loads(output.read_text("utf8"))["status"], "missing")
            doc["meta"]["holderCount"] = 2
            raw = root / "input.json"
            raw.write_text(json.dumps(doc))
            report(doc, root, root, raw)
            self.assertEqual(json.loads(output.read_text("utf8"))["status"], "invalid")

    def test_replacement_by_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "patched.jar").write_bytes(jar("replace_me"))
            with zipfile.ZipFile(io.BytesIO(), "w") as z:
                z.writestr("overrides/mods/original.jar", jar("replace_me"))
                z.writestr("overrides/mods/client.jar", jar("sodium"))
                z.writestr("overrides/mods/keep.jar", jar("retained"))
                install_mods(z, root, root / "mods")
            self.assertEqual(sorted(x.name for x in (root / "mods").iterdir()), ["keep.jar", "patched.jar"])

    def test_server_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"MINECRAFT_EULA": ""}), patch("recipe_graph.server.ci_server.subprocess.Popen") as popen:
            base = Path(tmp)
            with self.assertRaises(SystemExit):
                run(base)
            popen.assert_not_called()
            os.environ["MINECRAFT_EULA"] = "true"
            proc = popen.return_value
            proc.returncode = 0
            def running():
                dest = base / "kubejs/exported/ubnh_recipes.json"
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(json.dumps(snapshot(recipe("x"))))
                return None
            proc.poll.side_effect = running
            run(base)
            proc.communicate.assert_called_once_with("stop\n", timeout=90)
            with self.assertRaises(ValueError):
                run(base)


class NormalizationTests(unittest.TestCase):
    def test_codec_defaults_preserve_recipe_changes(self):
        row = {'id': 'x:r', 'type': 'minecraft:crafting_shaped',
               'json': {'result': {'id': 'x:out'}, 'key': {'A': {'tag': 'x:steel'}}}}
        other = dict(row, type='kubejs:shaped', json={**row['json'], 'id': 'x:r', 'category': 'misc',
                     'result': {'id': 'x:out', 'count': 1}})
        self.assertEqual(compare(snapshot(row), snapshot(other))['unchanged'], 1)
        other['json']['result']['count'] = 2
        self.assertEqual(compare(snapshot(row), snapshot(other))['changed'][0]['fields'], ['result'])
        other['json']['id'] = 'x:different'
        self.assertIn('id', compare(snapshot(row), snapshot(other))['changed'][0]['fields'])

    def test_live_types_and_exclusions(self):
        from recipe_graph.runtime.runtime_graph import live_document
        live = snapshot({'id': 'm:x', 'type': 'mbd2:mbd_recipe_serializer', 'json': {'type': 'm:machine'}},
                        {'id': 'm:drop', 'fallback': {}})
        baseline = dict(snapshot(recipe('old')), mobDrops={'items': {}})
        baseline['tags']['fluid'] = {'test': ['m:water']}
        result = live_document(baseline, live)
        self.assertEqual([r['type'] for r in result['recipes']], ['m:machine'])
        self.assertEqual(result['meta']['skipped'], ['m:drop'])
        self.assertEqual(result['tags']['fluid'], baseline['tags']['fluid'])

    def test_log_deduplication(self):
        from recipe_graph.server.server_log import analyze
        errors = analyze(['[main/ERROR] [RecipeManager/]: ' + text + ' x:id: invalid'
                          for text in ['Error parsing recipe', 'Parsing error loading recipe']])
        self.assertEqual(errors['配方解析失败']['x:id']['count'], 2)

    def test_installer_separates_renaming_and_runtime_libraries(self):
        from recipe_graph.server.installer_check import inspect
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            libs = base / 'libraries'
            libs.mkdir()
            for name in ('used', 'unused'):
                with zipfile.ZipFile(libs / (name + '.jar'), 'w') as z:
                    z.writestr(name + '.class', b'')
            lines = ['Processor: net.neoforged:AutoRenamingTool', "Can't Find Class: used",
                     "Can't Find Class: unused", "Can't Find Class: unknown",
                     "Processor: patch", "Can't Find Class: elsewhere"]
            result = inspect(base, lines, '-DlegacyClassPath=libraries/used.jar:libraries/test.jar')
            self.assertEqual(result['reported'], 3)
            self.assertIn('used', result['onLaunchPath'])
            self.assertIn('unused', result['otherLibraries'])
            self.assertEqual(result['absent'], ['unknown'])

    def test_compat_only_removes_unavailable_entries(self):
        from recipe_graph.adapters.project.compat import omit
        for name, mod in [
            ('data/mmcr/loot_table/blocks/create_stress_input_interface.json', 'create'),
            ('data/mmcr/loot_table/blocks/eae_me_extended_input_interface.json', 'extendedae'),
            ('data/mmcr/loot_table/blocks/appflux_me_flux_output_interface.json', 'appflux'),
            ('data/productivebees/recipe/centrifuge/enderio_evolution/crude_steel.json', 'productivebees'),
        ]:
            self.assertTrue(omit(name, set()))
            self.assertFalse(omit(name, {mod}))
        self.assertFalse(omit('data/endersdelight/recipe/cutting/chorus_pie.json', set()))
        self.assertFalse(omit('data/mmcr/loot_table/blocks/item_input_bus.json', set()))
