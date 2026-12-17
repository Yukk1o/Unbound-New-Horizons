"""Pack-specific recipe, world and server conventions."""
import json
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


def restore_snapshot(snap, l0, data, apply_tag_spec):
    """Only the original pack snapshots need these corrections."""
    from recipe_graph.sources import world_sources
    if snap.get("format", 0) <= 3:
        l0["tags"]["item"].pop("amendments:sets_on_fire", None)
        legacy = json.loads((data / "l0_tag_removals.json").read_text("utf8"))
        for kind, tags in legacy.items():
            for key, removals in tags.items():
                apply_tag_spec(l0["tags"][kind], key, {"remove": removals})
    if "worldLoot" not in snap:
        l0["worldLoot"] = world_sources.bundled(l0["mods"])
    if "toolParts" not in snap and "modernfoundry" in l0["mods"]:
        l0["toolParts"] = json.loads((data / "tool_parts.json").read_text("utf8"))


RULES = Adapter(
    restore_snapshot=restore_snapshot,
    describe=probe.describe,
    normalize=normalize,
    legacy_recipes=frozenset({"endersdelight:chorus_pie_slice", "spaceploitation:grinding"}),
    defaults={
        'unbound:separating': {'oil': 125, 'time': 200},
        'unbound:electrolysis': {'rate': 2, 'energy': 32},
        'unbound:zero_g_forging': {'time': 240},
    },
    mirror=re.compile(r'kubejs:series_mirror/((?:basic|adv)_unboundmm_plate_roller)_([0-9]+)'),
    extension_options={"mmcr": {
        "fluidPorts": {"unboundmm:assembly_foundry"},
        "energyPools": {"unboundmm:void_miner"},
    }},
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
