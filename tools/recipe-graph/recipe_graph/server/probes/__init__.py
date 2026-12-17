"""Read server-side probes from trusted code packages only."""
from importlib.resources import files
import json

from recipe_graph.extensions import CRAFTING_SELECTORS, module, select


def common(name):
    if name not in {"conflict", "trade"}:
        raise ValueError(f"未知公共探针 {name}")
    return files(__package__).joinpath(name + ".js").read_text("utf8")


def mod_probe(mod_id):
    return files(module(mod_id)).joinpath("probe.js").read_text("utf8")


def bind_conflicts(script, cases, doc, config):
    """Install only trusted probe code for declared and server-loaded mods.

    A domain from a recipe is a lookup key. It never supplies a handler name.
    """
    handlers, sources = [], []
    for selector in CRAFTING_SELECTORS:
        key = json.dumps(selector)
        handlers.append(f"if (Platform.isLoaded({key})) report.conflictSelectors.push({key})")
    for name in select(dict.fromkeys(doc.get("extensions", ()))):
        provider = module(name)
        process = getattr(provider, "CONFLICT_MACHINE", None)
        grid = getattr(provider, "CONFLICT_GRID", {})
        if not process and not grid:
            continue
        sources.append(files(provider).joinpath("conflict.js").read_text("utf8"))
        key = json.dumps(name)
        handlers.append(f"if (Platform.isLoaded({key})) {{")
        if process:
            handlers.append(f"  machines[{key}] = {process.handler}")
        for domain, callback in grid.items():
            handlers.append(f"  grids[{json.dumps(domain)}] = {callback}")
        handlers.append("}")
        if hasattr(provider, "configure_probe"):
            for marker, values in provider.configure_probe(cases, config, doc).items():
                script = script.replace(marker, json.dumps(values))
    script = script.replace("/*RG_CONFLICT_HANDLERS*/", "\n  ".join(handlers))
    return "\n".join([*sources, script])
