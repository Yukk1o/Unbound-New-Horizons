"""Base, unenchanted yields of individual loot entries, not expected drops per kill."""
import json
from pathlib import Path
from zipfile import ZipFile

from recipe_graph.paths import DATA_DIR

SNAPSHOT = DATA_DIR / 'vanilla_drop_counts.json'


def bounds(value):
    if type(value) in (float, int) and value >= 0 and int(value) == value:
        return int(value), int(value)
    if isinstance(value, dict) and value.get('type') == 'minecraft:uniform':
        a, b = value.get('min'), value.get('max')
        if all(type(x) in (int, float) and x >= 0 and int(x) == x for x in (a, b)) and a <= b:
            return int(a), int(b)
    return None


def entry_range(entry):
    result = (1, 1)
    for fn in entry.get('functions', []):
        if not isinstance(fn, dict) or fn.get('conditions'):
            return None
        kind = fn.get('function')
        if kind == 'minecraft:set_count':
            amount = bounds(fn.get('count'))
            if not amount:
                return None
            result = tuple(a + b for a, b in zip(amount, result)) if fn.get('add') else amount
        elif kind not in ('minecraft:enchanted_count_increase', 'minecraft:apply_bonus',
                          'minecraft:explosion_decay', 'minecraft:copy_components', 'minecraft:furnace_smelt'):
            return None
    return result


def mob_counts(table):
    rows = {}
    if not isinstance(table, dict) or table.get('functions'):
        return rows
    for pool in table.get('pools', []):
        if pool.get('functions') or bounds(pool.get('rolls', 1)) != (1, 1):
            continue
        for entry in pool.get('entries', []):
            if entry.get('type') != 'minecraft:item' or not entry.get('name'):
                continue
            interval = entry_range(entry)
            if interval and interval[1]:
                conditions = pool.get('conditions', []) + entry.get('conditions', [])
                rows.setdefault(entry['name'], []).append(dict(min=interval[0], max=interval[1], conditions=conditions))
    return rows


def block_quantity(table, item):
    """The mining scanner already checked the selected tool and state branch."""
    pools = table.get('pools', [])
    if len(pools) != 1 or table.get('functions'):
        return None
    pool = pools[0]
    if pool.get('functions') or bounds(pool.get('rolls', 1)) != (1, 1) or len(pool.get('entries', [])) != 1:
        return None
    entry = pool['entries'][0]
    choices = entry.get('children', []) if entry.get('type') == 'minecraft:alternatives' else [entry]
    matches = [e for e in choices if e.get('type') == 'minecraft:item' and e.get('name') == item]
    if len(matches) == 1 and (value := entry_range(matches[0])) and value[0] == value[1] > 0:
        return value[0]
    return None


def vanilla(client):
    with ZipFile(client) as jar:
        version = json.loads(jar.read('version.json')).get('id') if 'version.json' in jar.namelist() else None
        prefix = 'data/minecraft/loot_table/entities/'
        rows = {}
        for name in sorted(jar.namelist()):
            if name.startswith(prefix) and name.endswith('.json') and '/' not in name[len(prefix):]:
                drops = mob_counts(json.loads(jar.read(name)))
                if drops:
                    rows['minecraft:' + Path(name).stem] = drops
    return {'version': version, 'entities': rows}


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('client', type=Path)
    parser.add_argument('--out', type=Path, default=SNAPSHOT)
    args = parser.parse_args()
    args.out.write_text(json.dumps(vanilla(args.client), ensure_ascii=False, indent=2) + '\n', encoding='utf8')
