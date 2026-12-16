"""Pack-specific recipe, world and server conventions."""
import re

from .. import Adapter
from . import probe


def normalize(kind, body):
    if kind.startswith('new_horizoncore:'):
        if body.get('isXEIHidden') is False:
            del body['isXEIHidden']
        if kind in ('new_horizoncore:corridor_life', 'new_horizoncore:habitat_life',
                    'new_horizoncore:oxygen_field') and body.get('outputs') == {}:
            del body['outputs']
    if kind.startswith('new_horizoncore:') and isinstance(body.get('duration'), float) and body['duration'] > 0:
        body['duration'] = int(body['duration'])
    if kind in ('unbound:zero_g_forging', 'unbound:separating'):
        field = 'ingredients' if kind == 'unbound:zero_g_forging' else 'choices'
        if isinstance(body.get(field), list):
            body[field] = [dict({'count': 1}, **v) if isinstance(v, dict) else v for v in body[field]]


def compat(root, library):
    from .compat import stage
    stage(root, library)


def supplement(folder):
    from .solidifier import supplement as load
    return load(folder)


RULES = Adapter(
    normalize=normalize,
    legacy_recipes=frozenset({"endersdelight:chorus_pie_slice", "spaceploitation:grinding"}),
    defaults={
        'unbound:separating': {'oil': 125, 'time': 200},
        'unbound:electrolysis': {'rate': 2, 'energy': 32},
        'unbound:zero_g_forging': {'time': 240},
    },
    mirror=re.compile(r'kubejs:series_mirror/((?:basic|adv)_unboundmm_plate_roller)_([0-9]+)'),
    fluid_ports={"unboundmm:assembly_foundry"},
    energy_pools={"unboundmm:void_miner"},
    assembly_types={"unbound:assembling", "unbound:advanced_assembling", "new_horizoncore:coking"},
    electrolysis={"unbound:electrolysis"},
    coking={"new_horizoncore:coking"},
    rings={"new_horizoncore:radial_rings"},
    creatures="unbound",
    probes={"ubnh": probe},
    compat=compat,
    solidifier=supplement,
)
