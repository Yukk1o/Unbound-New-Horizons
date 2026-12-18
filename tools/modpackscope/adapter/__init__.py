"""Static rules for UBNH TEST-0.2.3."""
from recipe_graph.adapters import Adapter

from .solidifier import supplement

PACK_ID = "ubnh"


def describe(out):
    if source := out.health.get("solidifier"):
        out.fact(f"基础固化机 · {source}", f"Basic solidifier · {source}", section="coverage")


RULES = Adapter(
    describe=describe,
    legacy_recipes=frozenset({"endersdelight:chorus_pie_slice", "spaceploitation:grinding"}),
    extension_options={"mmcr": {
        "fluidPorts": {"unboundmm:assembly_foundry"},
        "energyPools": {"unboundmm:void_miner"},
    }},
    rings={"new_horizoncore:radial_rings"},
    creatures="unbound",
    solidifier=supplement,
    extensions={key: f"{__name__}.extensions.{key}" for key in ("unbound", "new_horizoncore")},
)
