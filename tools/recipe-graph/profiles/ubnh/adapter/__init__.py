"""Pack-specific recipe, world and server conventions."""
import re

from recipe_graph.adapters import Adapter
from . import probe

PACK_ID = "ubnh"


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
    rings={"new_horizoncore:radial_rings"},
    creatures="unbound",
    probes={"ubnh": probe},
    compat=compat,
    solidifier=supplement,
    extensions={key: f"{__name__}.extensions.{key}" for key in ("unbound", "new_horizoncore")},
    resources={"unbound": re.compile(r"assets/unbound/ships\.json")},
    commands={"solidifier": __name__ + ".solidifier"},
    # The server compatibility step moves one renderer mixin to the client list.
    server_digests={"ltxi": "2b5de82740c893489e95f4849ea7b0a4a35d9f5132cdd958278d9e4fa7626c4a"},
)
