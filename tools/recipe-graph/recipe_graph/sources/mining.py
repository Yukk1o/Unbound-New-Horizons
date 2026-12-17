"""Extract placement, structure and block drop evidence for world acquisition."""
from recipe_graph.paths import DATA_DIR, REPO_ROOT
import argparse
from collections import defaultdict
import gzip
import json
from pathlib import Path
import re
import zipfile

from recipe_graph.sources.spawns import biome_index, ingest
from recipe_graph.graph.structures import read_nbt
from recipe_graph.sources.world_sources import modifiers
from recipe_graph.extensions import for_type

CACHE = DATA_DIR / 'mining.json.gz'
PATTERN = re.compile(r'data/([^/]+)/(worldgen/(?:biome|configured_feature|placed_feature|structure_set|structure|processor_list|template_pool)|tags/(?:block|worldgen/biome)|dimension|neoforge/biome_modifier|loot_table/blocks|structure)/(.+)\.(json|nbt)$')


def template_info(raw):
    root = read_nbt(raw)
    used = {b['state'] for b in root['blocks']}
    blocks = set()
    for palette in root.get('palettes', [root.get('palette', [])]):
        blocks.update(palette[i]['Name'] for i in used if i < len(palette))
    pools = {b['nbt']['pool'] for b in root['blocks'] if b.get('nbt', {}).get('pool')}
    from recipe_graph.sources.structure_loot import containers
    return dict(blocks=sorted(blocks), pools=sorted(pools), loot=containers(root))


def add(data, name, raw):
    from recipe_graph.collection.collect import load_json_text
    ns, group, path, ext = PATTERN.fullmatch(name).groups()
    key = ns + ':' + path
    if ext == 'nbt':
        if group == 'structure' and not path.startswith('multiblocks/'):
            data.setdefault(group, {})[key] = template_info(raw)
        return
    text = raw.decode('utf-8-sig')
    if group.startswith('worldgen/'):
        # Some template pools contain whole-line comments. Preserve URLs inside strings.
        text = re.sub(r'(?m)^[ \t]*//[^\n]*', '', text)
    obj = load_json_text(text)
    if group in ('worldgen/biome', 'tags/worldgen/biome', 'dimension', 'neoforge/biome_modifier'):
        ingest(data, name, obj)
        if group == 'worldgen/biome':
            data.setdefault('features', {})[key] = [x for stage in obj.get('features', []) for x in stage if isinstance(x, str)]
        return
    if group == 'tags/block':
        old = [] if obj.get('replace') else data.get(group, {}).get(key, [])
        obj = [x for x in old + [v if isinstance(v,str) else v['id'] for v in obj.get('values', [])]
               if x not in obj.get('remove', [])]
    data.setdefault(group, {})[key] = obj


def snapshot(client, mods):
    from recipe_graph.collection.collect import mod_archives
    data = {}
    def scan(jar):
        for name in sorted(jar.namelist()):
            if PATTERN.fullmatch(name):
                try:
                    add(data, name, jar.read(name))
                except json.JSONDecodeError:
                    data.setdefault("invalid", []).append(name)
    with zipfile.ZipFile(client) as jar:
        if json.loads(jar.read('version.json'))['id'] != '1.21.1':
            raise ValueError('需要 Minecraft 1.21.1')
        scan(jar)
    for jar in mod_archives(mods):
        scan(jar)
    CACHE.write_bytes(gzip.compress(json.dumps(data, sort_keys=True, separators=(',', ':')).encode(), mtime=0))


def load():
    data = json.loads(gzip.decompress(CACHE.read_bytes()))
    folder = REPO_ROOT / 'kubejs/data'
    for p in sorted(folder.rglob('*')):
        name = 'data/' + p.relative_to(folder).as_posix()
        if PATTERN.fullmatch(name):
            add(data, name, p.read_bytes())
    return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--client', required=True)
    parser.add_argument('--mods', required=True)
    args = parser.parse_args()
    snapshot(args.client, args.mods)

def column_variants(features, key, seen=()):
    if not isinstance(key, str) or key in seen:
        return
    obj = features.get(key, {})
    if obj.get("type") == "minecraft:block_column":
        yield key
    elif obj.get("type") == "minecraft:random_selector":
        for choice in obj["config"]["features"]:
            if choice["chance"] > 0:
                yield from column_variants(features, choice["feature"].get("feature"), seen + (key,))
            if choice["chance"] >= 1:
                return
        yield from column_variants(features, obj["config"]["default"].get("feature"), seen + (key,))


def surface_state(feature):
    """Only providers tied to an actual biome placement, not bonemeal-only features."""
    cfg = feature.get('config', {})
    kind = feature.get('type')
    if kind == 'minecraft:disk':
        rule = cfg.get('state_provider', {})
        if rule.get('rules') or not cfg.get('target'):
            return
        provider = rule.get('fallback', {})
    elif kind in ('minecraft:vegetation_patch', 'minecraft:waterlogged_vegetation_patch'):
        provider = cfg.get('ground_state', {})
    elif kind == 'minecraft:tree':
        provider = cfg.get('foliage_provider', {})
    elif kind == 'minecraft:random_patch' and cfg.get('tries', 128) > 0:
        child = cfg.get('feature', {})
        child = child.get('feature') if isinstance(child, dict) else None
        if not isinstance(child, dict) or child.get('type') != 'minecraft:simple_block':
            return
        provider = child.get('config', {}).get('to_place', {})
        if provider.get('state', {}).get('Name') != 'minecraft:sweet_berry_bush':
            return
    else:
        return
    if provider.get('type') == 'minecraft:simple_state_provider':
        return provider.get('state')


def vegetation_states(feature, configured, depth=0):
    """Only descend through vegetation-bearing placements, never arbitrary child JSON."""
    if depth > 6 or not isinstance(feature, dict) or feature.get('neoforge:conditions'):
        return
    kind, cfg = feature.get('type'), feature.get('config', {})
    if kind == 'minecraft:simple_random_selector':
        children = cfg.get('features', [])
    elif kind == 'minecraft:vegetation_patch' and cfg.get('vegetation_chance', 0) > 0:
        children = [cfg.get('vegetation_feature')]
    elif kind in ('minecraft:flower', 'minecraft:random_patch') and cfg.get('tries', 128) > 0:
        children = [cfg.get('feature')]
    elif kind == 'minecraft:simple_block' and depth:
        provider = cfg.get('to_place', {})
        typ = provider.get('type')
        if typ == 'minecraft:simple_state_provider':
            yield provider.get('state')
        elif typ == 'minecraft:weighted_state_provider':
            for entry in provider.get('entries', []):
                if entry.get('weight', 0) > 0:
                    yield entry.get('data')
        elif typ in ('minecraft:noise_provider', 'minecraft:dual_noise_provider'):
            yield from provider.get('states', [])
        return
    else:
        return
    for child in children:
        if not isinstance(child, dict) or any(p.get('count') == 0 for p in child.get('placement', [])):
            continue
        ref = child.get('feature')
        nested = configured.get(ref) if isinstance(ref, str) else ref
        yield from vegetation_states(nested, configured, depth + 1)


def sapling_chance(table):
    # Vanilla shears or silk touch take the leaves. Bare hands reach the next branch.
    for pool in table.get('pools', []):
        if pool.get('conditions') or not pool.get('rolls', 1):
            continue
        for entry in pool.get('entries', []):
            if entry.get('type') != 'minecraft:alternatives' or entry.get('conditions'):
                continue
            children = entry.get('children', [])
            if len(children) != 2:
                continue
            first, second = children
            guards = first.get('conditions', [])
            if len(guards) != 1 or guards[0].get('condition') != 'minecraft:any_of':
                continue
            terms = guards[0].get('terms', [])
            if len(terms) != 2 or not all(t.get('condition') == 'minecraft:match_tool' for t in terms):
                continue
            if terms[0].get('predicate') != {'items': 'minecraft:shears'}:
                continue
            enchants = terms[1].get('predicate', {}).get('predicates', {}).get('minecraft:enchantments')
            if enchants != [{'enchantments': 'minecraft:silk_touch', 'levels': {'min': 1}}]:
                continue
            if second.get('type') != 'minecraft:item' or not second.get('name', '').endswith('_sapling'):
                continue
            cond = [c for c in second.get('conditions', []) if c.get('condition') != 'minecraft:survives_explosion']
            if len(cond) == 1 and cond[0].get('condition') == 'minecraft:table_bonus':
                chances = cond[0].get('chances', [])
                if chances and 0 < chances[0] <= 1:
                    yield second['name'], chances[0]


def feature_biomes(data, unknown):
    placed = defaultdict(set)
    for biome, features in data.get('features', {}).items():
        for key in features:
            placed[key].add(biome)
    dims, expand, _ = biome_index(data)
    for action in ('add_features', 'remove_features'):
        for rid, rule in data.get('neoforge/biome_modifier', {}).items():
            if rule.get('type') != 'neoforge:' + action:
                continue
            try:
                if rule.get('neoforge:conditions'):
                    raise ValueError('加载条件未确认')
                try:
                    biomes = expand(rule['biomes'])
                except ValueError as e:
                    # A missing optional tag cannot invalidate known members of a union.
                    tag = rule['biomes']
                    if not isinstance(tag, str) or not tag.startswith('#'):
                        raise
                    unknown[rid] = '群系标签部分未解析 ' + str(e)
                    biomes = set()
                    for part in data.get('tags/worldgen/biome', {}).get(tag[1:], []):
                        try:
                            biomes.update(expand(part))
                        except ValueError:
                            continue
                refs = rule['features']
                for key in refs if isinstance(refs, list) else [refs]:
                    if not isinstance(key, str) or key.startswith('#'):
                        raise ValueError('未解析特征组')
                    if action == 'add_features':
                        placed[key].update(biomes)
                    else:
                        placed[key].difference_update(biomes)
            except (KeyError, ValueError) as e:
                unknown[rid] = str(e)
    return placed, dims


def ore_sources(data, unknown, patch_blocks=(), columns=None, surfaces=None, plants=None):
    placed, dims = feature_biomes(data, unknown)
    audited = json.loads((DATA_DIR / 'vanilla_plants.json').read_text('utf8'))
    for key, biomes in sorted(placed.items()):
        placement = data.get('worldgen/placed_feature', {}).get(key, {})
        ref = placement.get('feature')
        feature = ref if isinstance(ref, dict) else data.get('worldgen/configured_feature', {}).get(ref, {})
        if any(p.get('count') == 0 for p in placement.get('placement', [])):
            continue
        if plants is not None and biomes and not placement.get('neoforge:conditions'):
            for state in vegetation_states(feature, data.get('worldgen/configured_feature', {})):
                if isinstance(state, dict) and state.get('Name'):
                    for dim in sorted({d for b in biomes for d in dims[b]}):
                        plants.append((dim, key, state))
        if surfaces is not None and (state := surface_state(feature)) and state.get('Name'):
            for dim in sorted({d for b in biomes for d in dims[b]}):
                surfaces.append((dim, key, state))
        # Compare both layers, including the cane column's survival/water predicates.
        # A configured feature alone (e.g. bonemeal vegetation) is not a spawn.
        if rule := audited['placements'].get(key):
            dim = rule['dimension']
            if placement != rule['placement'] or feature != audited['features'][rule['placement']['feature']]:
                unknown[key] = '植被生成配置已变化，需重新核对'
            elif any(b in biomes and dim in dims[b] for b in rule['biomes']):
                if feature['type'] == 'minecraft:nether_forest_vegetation':
                    for entry in feature['config']['state_provider']['entries']:
                        if entry['weight'] > 0:
                            yield dim, entry['data']['Name'], key
                elif feature['type'] == 'minecraft:kelp':
                    yield dim, 'minecraft:kelp', key
                else:
                    yield dim, 'minecraft:sugar_cane', key
        # BambooFeature places the block in Java. Require the audited jungle placement;
        # the ordinary mining path still checks its loot table and tool requirements.
        if (key == "minecraft:bamboo" and "minecraft:bamboo_jungle" in biomes
                and "minecraft:overworld" in dims["minecraft:bamboo_jungle"]
                and feature == {"type": "minecraft:bamboo", "config": {"probability": 0.2}}
                and placement == {"feature": "minecraft:bamboo_some_podzol", "placement": [
                    {"type": "minecraft:noise_based_count", "noise_factor": 80.0,
                     "noise_offset": 0.3, "noise_to_count_ratio": 160},
                    {"type": "minecraft:in_square"},
                    {"type": "minecraft:heightmap", "heightmap": "WORLD_SURFACE_WG"},
                    {"type": "minecraft:biome"}]}):
            yield "minecraft:overworld", "minecraft:bamboo", key
        if feature.get('type') == 'minecraft:random_patch':
            cfg = feature['config']
            nested = cfg.get('feature')
            if not isinstance(nested, dict) or cfg.get('tries', 128) <= 0:
                continue
            child = nested.get('feature')
            if columns is not None and isinstance(child, str):
                for variant in column_variants(data['worldgen/configured_feature'], child):
                    if variant in data.get('interactions', {}).get('columns', {}):
                        for dim in {d for b in biomes for d in dims[b]}:
                            columns.add((dim, key, variant))
            if not isinstance(child, dict) or child.get('type') != 'minecraft:simple_block':
                continue
            provider = child['config']['to_place']
            block = provider.get('state', {}).get('Name')
            if provider.get('type') == 'minecraft:simple_state_provider' and block in patch_blocks:
                for dim in sorted({d for b in biomes for d in dims[b]}):
                    yield dim, block, key
        kind = feature.get('type')
        deposit = getattr(for_type(kind), 'mineral_deposit', None)
        if deposit and not placement.get('neoforge:conditions'):
            settings = data.get('worldLoot', {}).get('oreSettings', {})
            for dim in sorted({d for b in biomes for d in dims[b]}):
                habitats = {b for b in biomes if dim in dims[b]}
                if block := deposit(key, placement, feature, settings, habitats):
                    yield dim, block, key
        if kind in ('immersiveengineering:ie_ore', 'mekanism:ore'):
            settings = data.get('worldLoot', {}).get('oreSettings', {})
            if kind == 'immersiveengineering:ie_ore':
                vein = feature['config']['type']['veinType'].lower()
                setting = 'immersiveengineering:' + vein
            else:
                setting = key.split(':', 1)[1]
                if not setting.startswith('ore_' + feature['config']['ore_type']['type'] + '_'):
                    setting = key
            if setting not in settings:
                unknown[key] = '矿脉配置未核实'
            if not settings.get(setting):
                continue
        elif kind not in ('minecraft:ore', 'minecraft:scattered_ore'):
            continue
        for dim in sorted({d for b in biomes for d in dims[b]}):
            for target in feature['config']['targets']:
                yield dim, target['state']['Name'], key


def structure_sources(data, unknown, bindings=None):
    dims, expand, _ = biome_index(data)
    active = {s['structure'] for group in data.get('worldgen/structure_set', {}).values()
              for s in group.get('structures', []) if s.get('weight', 1) > 0}
    templates = data.get('structure', {})
    pools = data.get('worldgen/template_pool', {})
    for key in sorted(active):
        obj = data.get('worldgen/structure', {}).get(key, {})
        try:
            worlds = {d for b in expand(obj['biomes']) for d in dims[b]}
        except (KeyError, ValueError) as e:
            unknown[key] = str(e)
            continue
        todo = [obj['start_pool']] if isinstance(obj.get('start_pool'), str) else []
        seen, used, processors = set(), set(), set()
        while todo:
            pool = todo.pop()
            if pool in seen or pool == 'minecraft:empty':
                continue
            seen.add(pool)
            if pool not in pools:
                unknown[pool] = '缺少模板池'
                continue
            p = pools[pool]
            if p.get('fallback'):
                todo.append(p['fallback'])
            entries = [v['element'] for v in p['elements'] if v['weight'] > 0]
            while entries:
                entry = entries.pop()
                entries.extend(entry.get('elements', []))
                name = entry.get('location')
                if isinstance(name, str) and name in templates and isinstance(entry.get("processors"), str):
                    processors.add(entry["processors"])
                if isinstance(name, str) and name in templates and name not in used:
                    used.add(name)
                    todo.extend(templates[name]['pools'])
        # Vanilla code selects these template folders directly.
        folder = {'minecraft:ruined_portal':'ruined_portal', 'minecraft:shipwreck':'shipwreck',
                  'minecraft:end_city':'end_city', 'minecraft:igloo':'igloo',
                  'minecraft:ocean_ruin':'underwater_ruin', 'minecraft:woodland_mansion':'woodland_mansion'}.get(obj.get('type'))
        if folder:
            used.update(x for x in templates if x.startswith('minecraft:' + folder + '/'))
        handler = getattr(for_type(obj.get("type", "")), "structure_blocks", None)
        if handler and (yield from handler(data, key, obj, worlds)):
            continue
        if not used:
            unknown[key] = '未解析生成模板'
        for dim in sorted(worlds):
            if bindings is not None:
                bindings[dim, key] = (used, processors)
            for name in sorted(used):
                for block in templates[name]['blocks']:
                    yield dim, block, key, name

def block_drops(table, item_tags=None, state=None):
    """Only unconditional drops, standard Silk Touch and shears branches."""
    def condition(c):
        kind = c.get('condition')
        if kind == 'minecraft:block_state_property' and state and c.get('block') == state['Name']:
            if all(state.get('Properties', {}).get(k) == v for k, v in c.get('properties', {}).items()):
                return ''
        if kind == 'minecraft:survives_explosion':
            return ''
        if kind == 'minecraft:inverted' and condition(c.get('term', {})) == '@ability/silk_touch':
            return ''
        if kind == 'minecraft:match_tool':
            predicate = c.get('predicate', {})
            ench = predicate.get('predicates', {}).get('minecraft:enchantments', [])
            if len(ench) == 1 and ench[0].get('enchantments') == 'minecraft:silk_touch':
                return '@ability/silk_touch'
            if predicate.get('items') == 'minecraft:shears':
                return 'minecraft:shears'
        return None

    def walk(entry, inherited):
        required = inherited + [condition(c) for c in entry.get('conditions', [])]
        if None in required:
            return
        if entry.get('type') == 'minecraft:alternatives':
            for e in entry['children']:
                yield from walk(e, required)
                if not e.get('conditions') or any(condition(c) is None for c in e['conditions']):
                    break
        elif entry.get('type') == 'minecraft:tag' and not entry.get('expand', False) and not entry.get('functions'):
            for item in (item_tags or {}).get(entry.get('name'), []):
                yield item, tuple(sorted(set(filter(None, required))))
        elif entry.get('type') == 'minecraft:item' and entry.get('name'):
            if any(f.get('function') not in ('minecraft:apply_bonus', 'minecraft:explosion_decay',
                                              'minecraft:set_count', 'minecraft:limit_count', 'minecraft:copy_components')
                   for f in entry.get('functions', [])):
                return
            yield entry['name'], tuple(sorted(set(filter(None, required))))

    for pool in table.get('pools', []):
        if not pool.get('rolls', 1):
            continue
        for entry in pool.get('entries', []):
            yield from walk(entry, [condition(c) for c in pool.get('conditions', [])])


def expand_block_tag(tags, name):
    def expand(key, seen=()):
        if key in seen:
            return set()
        values = set()
        for value in tags.get(key, []):
            if value.startswith('#'):
                values.update(expand(value[1:], seen + (key,)))
            else:
                values.add(value)
        return values
    return expand(name)


def pickaxe_rules(tags):
    def expand(key):
        return expand_block_tag(tags, key)
    pick = expand('minecraft:mineable/pickaxe')
    levels = ['wooden', 'golden', 'stone', 'iron', 'diamond', 'netherite']
    invalid = {k: expand('minecraft:incorrect_for_' + ('gold' if k == 'golden' else k) + '_tool') for k in levels}
    for level, name in [(2, 'stone'), (3, 'iron'), (4, 'diamond')]:
        need = expand('minecraft:needs_' + name + '_tool')
        pick.update(need)
        for k in levels[:level]:
            invalid[k].update(need)
    return {b: ['minecraft:' + k + '_pickaxe' for k in levels if b not in invalid[k]] for b in pick}


def placement_evidence(data, locations):
    """Distinguish modeled placement from unbound references without adding roots."""
    owners = data.get("interactions", {}).get("server", {}).get("loot", {}).get("owners", {})
    targets = {row["block"] for entry in owners.values() for row in entry["blocks"]
               if row["block"] == row["item"] and row["block"] in data.get("loot_table/blocks", {})}
    # Machines may lack a block loot table (e.g. wrench-only dismantling).
    targets.update(x for x in data.get("firstProbes", []) if x.count(":") == 1 and not x.startswith("@"))
    if not targets or not data.get("structure") or not data.get("worldgen/configured_feature"):
        return {}
    result = {key: {"locations": [], "references": []} for key in sorted(targets)}
    for (dim, block, kind), sources in sorted(locations.items()):
        if block in targets:
            result[block]["locations"].append({"dimension": dim, "kind": kind, "sources": sources})

    # A template without a resolved dimension, or a feature without a verified
    # placement, warrants review. Never make the block reachable just from its ID.
    def strings(obj, group):
        if isinstance(obj, str):
            yield obj
        elif isinstance(obj, list):
            for child in obj:
                yield from strings(child, group)
        elif isinstance(obj, dict):
            for field, child in obj.items():
                # Growth substrates constrain placement, they are not generated.
                if group == "worldgen/configured_feature" and field in ("can_be_placed_on", "cant_be_placed_on"):
                    continue
                yield from strings(child, group)

    tags = data.get("tags/block", {})
    expanded = {}
    for group in ("structure", "worldgen/configured_feature", "worldgen/placed_feature",
                  "worldgen/processor_list", "worldgen/template_pool", "worldgen/structure",
                  "dimension", "neoforge/biome_modifier"):
        for key, record in sorted(data.get(group, {}).items()):
            values = set(record.get("blocks", [])) if group == "structure" else set(strings(record, group))
            matches = targets.intersection(values)
            for value in values:
                if value.startswith("#") and value[1:] in tags:
                    if value not in expanded:
                        expanded[value] = targets.intersection(expand_block_tag(tags, value[1:]))
                    matches.update(expanded[value])
            for block in matches:
                result[block]["references"].append(group + "/" + key)
    return result


def build(data, cfg, terrain):
    unknown = {p: 'JSON 解析失败' for p in data.get('invalid', [])}
    locations = defaultdict(dict)
    for dim, names in terrain.items():
        for name in names:
            locations[dim, name, 'mine']['terrain'] = ''
    for dim, block, event, note in data.get("eventBlocks", ()):
        locations[dim, block, 'salvage'][event] = note
    extra = defaultdict(list)
    for name, (block, item, chance, notes) in modifiers(data.get('worldLoot', {}), unknown):
        extra[block].append((name, item, chance, notes))
    columns = set()
    surfaces, plants = [], []
    for dim, block, source in ore_sources(data, unknown, extra, columns, surfaces, plants):
        locations[dim, block, 'mine'][source] = ''
    for dim, key, state in surfaces:
        if state['Name'] != 'minecraft:sweet_berry_bush':
            locations[dim, state['Name'], 'mine'][key] = ''
    if data.get('worldLoot', {}).get('surfaces'):
        dims, _, _ = biome_index(data)
        for biome, blocks in data['worldLoot']['surfaces'].items():
            for dim in sorted(dims.get(biome, ())):
                for block in blocks:
                    locations[dim, block, 'mine']['surface/' + biome] = ''
    bindings = {}
    for dim, block, source, template in structure_sources(data, unknown, bindings):
        locations[dim, block, 'salvage'].setdefault(source, template)
    tags = data.get('tags/block', {})
    tools = pickaxe_rules(tags)
    flowers = expand_block_tag(tags, 'minecraft:flowers') | {'minecraft:azalea'}
    plant_sources = defaultdict(dict)
    for dim, key, state in plants:
        block = state['Name']
        if block not in flowers or block in tools:
            continue
        table = data.get('loot_table/blocks', {}).get(block, {})
        # Do not infer drops from the block ID. Tall plants require the lower half.
        for item, conditions in block_drops(table, data.get('itemTags'), state):
            if item == block and not conditions:
                plant_sources[dim, block][key] = state.get('Properties', {}).get('half', '')

    recipes, starts, skipped = [], [], set()

    def slot(values, **kw):
        return {'raw': values, 'alts': values, **kw}

    def recipe(rid, kind, inputs, output, **kw):
        recipes.append({'id': rid, 'type': 'recipe_graph:' + kind, 'inputs': inputs,
                        'outputs': [output], 'machineState': 'hand', 'ok': True, **kw})

    for dim, rule in cfg.items():
        if rule.get('start'):
            starts.append('@dim/' + dim)
        elif rule.get('requires'):
            recipe('@travel/' + dim, 'travel', [slot([x]) for x in rule['requires']], '@dim/' + dim)
    for (dim, block), sources in sorted(plant_sources.items()):
        if (dim, block, 'mine') in locations and (block, ()) in set(block_drops(
                data.get('loot_table/blocks', {}).get(block, {}), data.get('itemTags'))):
            continue
        notes = ['群系植被生成 · 采集下半部' if 'lower' in sources.values() else '群系植被生成']
        recipe(f'@mine/{dim}/plant/{block}', 'mine', [slot(['@dim/' + dim])], block,
               mining={'dimension': dim, 'block': block, 'sources': sources, 'conditions': notes})
    events = data.get('interactions', {})
    for dim, key, variant in sorted(columns):
        probe = events['columns'][variant]
        root = probe['states'][0]
        for item, high in sorted(probe['high'].items()):
            low = probe['low'].get(item, 0)
            notes = [f'整株破坏 · 抽样掉落 {low}–{high} · 需实际生成植株']
            if 'age' in root.get('Properties', {}):
                notes.append('生长阶段 ' + str(root['Properties']['age']))
            recipe(f'@mine/{dim}/{key}/{variant}/{item}', 'mine', [slot(['@dim/' + dim])], item,
                   mining={'dimension': dim, 'block': root['Name'], 'sources': {key: variant},
                           'conditions': notes + [probe['file']]})
    for dim, key, state in surfaces:
        block = state['Name']
        if block != 'minecraft:sweet_berry_bush':
            continue
        table = data.get('loot_table/blocks', {}).get(block, {})
        for i, (item, conditions) in enumerate(sorted(set(block_drops(table, state=state)))):
            if not conditions and item == 'minecraft:sweet_berries':
                recipe(f'@mine/{dim}/{key}/bush/{i}', 'mine', [slot(['@dim/' + dim])], item,
                       mining={'dimension': dim, 'block': block, 'sources': {key: ''},
                               'conditions': ['生成时成熟度 ' + str(state.get('Properties', {}).get('age'))]})
    for (dim, block, kind), evidence in sorted(locations.items()):
        if block in ('minecraft:air', 'minecraft:structure_void', 'minecraft:jigsaw', 'minecraft:structure_block',
                     'minecraft:water', 'minecraft:lava', 'minecraft:bedrock', 'minecraft:barrier'):
            continue
        table = data.get('loot_table/blocks', {}).get(block, {})
        drops = sorted(set(block_drops(table, data.get('itemTags'))))
        if block.endswith('_leaves'):
            for item, chance in sorted(set(sapling_chance(table))):
                recipe(f'@{kind}/{dim}/{block}/sapling/{item}', kind, [slot(['@dim/' + dim])], item,
                       outputChances={item: chance},
                       mining={'dimension': dim, 'block': block, 'sources': evidence,
                               'conditions': [f'徒手破坏树叶 · 基础概率 {chance:.2%}']})
        for name, item, chance, notes in extra.get(block, []):
            inputs = [slot(['@dim/' + dim])]
            if block in tools:
                inputs.append(slot(tools[block], tool=True))
            recipe(f'@{kind}/{dim}/{block}/modifier/{name}', kind, inputs, item,
                   outputChances={item: chance},
                   mining={'dimension': dim, 'block': block, 'sources': evidence,
                           'modifier': name, 'conditions': notes})
        if not drops and block not in extra:
            skipped.add(block)
        for i, (item, conditions) in enumerate(drops):
            inputs = [slot(['@dim/' + dim])]
            if block in tools:
                inputs.append(slot(tools[block], tool=True))
            elif block.endswith('_ore') or block.split(':')[-1].startswith(('ore_', 'deepslate_ore_')):
                unknown[block] = '缺少矿石采掘等级，未放行'
                inputs.append(slot(['@ability/mine/' + block], tool=True))
            inputs.extend(slot([x], tool=True) for x in conditions)
            describe = getattr(for_type(block), "mining_notes", None)
            notes = describe(block, evidence, conditions) if describe else []
            if kind == 'salvage':
                notes.extend(note for source, note in evidence.items() if source.startswith('@event/'))
            recipe(f'@{kind}/{dim}/{block}/{i}', kind, inputs, item,
                   mining={'dimension': dim, 'block': block, 'sources': evidence, 'conditions': notes})
    for r in recipes:
        block = r.get('mining', {}).get('block')
        if block in events.get('tools', {}):
            choices = events['tools'][block]
            if choices:
                r['inputs'].append(slot(choices, tool=True))
            else:
                r['blockedReason'] = '破坏事件清除了掉落，未发现可用工具'
    from recipe_graph.sources.loot_counts import block_quantity
    for r in recipes:
        if r["type"] != "recipe_graph:salvage" or not r.get("mining", {}).get("block"):
            continue
        table = data.get("loot_table/blocks", {}).get(r["mining"]["block"], {})
        if amount := block_quantity(table, r["outputs"][0]):
            r["blockYield"] = amount
    from recipe_graph.sources.structure_loot import rewards
    recipes.extend(rewards(data, bindings, data.get("structureLoot", [])))
    villages = [{"dimension": dim, "structure": key, "template": name,
                 "variant": "minecraft:" + name.split("/")[1]}
                for (dim, key), (used, _) in sorted(bindings.items()) for name in sorted(used)
                if name.startswith("minecraft:village/") and name.endswith("/villagers/unemployed")
                and len(name.split("/")) == 4]
    return recipes, {'placements': placement_evidence(data, locations), 'villages': villages,
                     'starts': starts, 'skippedBlocks': sorted(skipped), 'unresolved': unknown,
                     'dimensions': {k: v.get('name', k) for k, v in cfg.items()},
                     'sources': {r['id']: r['mining'] for r in recipes if 'mining' in r}}
