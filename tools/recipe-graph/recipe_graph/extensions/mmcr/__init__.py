import ast
import re
from recipe_graph.graph.balance_shapes import Unsupported
from recipe_graph.graph.process import MachineProbe
from recipe_graph.adapters import ACTIVE

CONFLICT_MACHINE = MachineProbe(
    handler="rgMMSearch", method="mmcr.search", label="独立控制器的搜索首选", mode="plan",
    completed=lambda run: run.get("inputs") is True and run.get("done") is True,
    materials=frozenset({"item"}),
)

PORTS = {"ItemInput": "item_input_bus", "ItemOutput": "item_output_bus",
         "EnergyInput": "energy_input_hatch", "EnergyOutput": "energy_output_hatch",
         "FluidInput": "fluid_input_hatch", "FluidOutput": "fluid_output_hatch"}


def mmcr(text):
    text = re.sub(r"//[^\n]*|/\*.*?\*/", "", text, flags=re.S)
    for key, body in re.findall(r"""event\.createStructure\(['"]([^'"]+)['"]\)(.*?)\.build\(\)""", text, re.S):
        slices = [ast.literal_eval(a) for a in re.findall(r"\.pattern\((\[.*?\])\)", body, re.S)]
        height, width = len(slices[0]), len(slices[0][0])
        if any(len(rows) != height or any(len(row) != width for row in rows) for rows in slices):
            raise ValueError("结构切片尺寸不一致 " + key)
        controller = re.search(r"""\.controller\(['"](.)['"]\)""", body)[1]
        blocks = {" ": None, controller: "mmcr:" + key.split(":")[1] + "_controller"}
        flexible = {}
        for symbol, expr in re.findall(r"""\.set\(['"](.)['"],(.*?)(?=\s*\.(?:set|modifier|controller)\()""", body, re.S):
            blocks[symbol] = re.search(r"""api.block\(['"]([^'"]+)['"]\)""", expr)[1]
            flexible[symbol] = {PORTS[p] for p in re.findall(r"api.anyOf(\w+)\(", expr)}
        limits = re.search(r"api.portRequirements\(\{(.*?)\}", body, re.S)[1]
        ports = {}
        for port, value in re.findall(r"(\w+):\s*(\[[^\]]+\]|\d+)", limits):
            n = ast.literal_eval(value)
            ports[port] = n if isinstance(n, list) else [n, None]
        layers = [[[blocks[ch] for ch in rows[y]] for rows in slices] for y in range(height)]
        # Pick a concrete layout with minimum ports, preferring the outer casing.
        positions = [(ch, y, z, x) for z, rows in enumerate(slices) for y, row in enumerate(rows)
                     for x, ch in enumerate(row) if flexible.get(ch)]
        positions.sort(key=lambda p: p[0] == "K")
        for port, (minimum, _) in ports.items():
            for _ in range(minimum):
                pos = next((p for p in positions if port in flexible[p[0]]), None)
                if not pos:
                    raise ValueError(f"{key} 缺少可放置 {port} 的位置")
                positions.remove(pos)
                _, y, z, x = pos
                layers[y][z][x] = "@port/" + port
        yield key, layers, ports


def energy_only(raw):
    if raw.get("recipe_pool") not in ACTIVE.energy_pools:
        return False
    reqs = raw.get("requirements")
    if not isinstance(reqs, list) or not all(isinstance(q, dict) for q in reqs):
        return False
    inputs = [q for q in reqs if q.get("io", "input") != "output"]
    return bool(inputs) and all(q.get("type") == "neoforge:energy" and q.get("io", "input") == "input"
                                and type(q.get("fe_per_tick")) is int and q["fe_per_tick"] > 0 for q in inputs)


def structures(result, cache, KUBE, template):
    scripts = sorted((KUBE / "server_scripts").glob("*.js"))
    for file in scripts:
        for key, layers, ports in mmcr(file.read_text("utf8")):
            result[key] = {"layers": layers, "source": file.name, "ports": ports, "tools": []}


BLOCKED = {"mmcr:machine_recipe": "原料或生产条件未解析"}


def zero_input(kind, row, raw):
    if kind == "mmcr:machine_recipe" and energy_only(raw) and row.get("structure") == raw["recipe_pool"] and any(
            s.get("machine") and s["alts"] == ["@built/" + raw["recipe_pool"]] for s in row["inputs"]):
        return "structure", "该加工需完整多方块及供电，未模拟供电能力"


def conflict_process(kind, raw, tags):
    if kind != "mmcr:machine_recipe":
        return
    from recipe_graph.graph.process import Process, positive
    pool = raw["recipe_pool"]
    if not isinstance(pool, str) or not pool or raw.keys() - {
            "type", "id", "recipe_pool", "requirements", "parallelized", "tick_time", "neoforge:conditions"}:
        raise ValueError
    process = Process("mmcr:" + pool, tags)
    for req in raw["requirements"]:
        io = req.get("io", "input")
        if io not in ("input", "output") or req.get("chance", 1) != 1:
            raise ValueError
        if req["type"] == "neoforge:energy":
            if io != "input" or req.keys() - {"type", "io", "fe_per_tick"}:
                raise ValueError
            process.conditions["fePerTick"] = positive(req["fe_per_tick"])
            continue
        resource = {"minecraft:item": "item", "minecraft:fluid": "fluid"}[req["type"]]
        if io == "output":
            if req.keys() - {"type", "io", "stack", "chance"}:
                raise ValueError
            process.add(req["stack"], resource, output=True)
        else:
            key = "count" if resource == "item" else "amount"
            if req.keys() - {"type", "io", resource, key, "chance"}:
                raise ValueError
            value = req[resource]
            if resource == "fluid" and value.get("type") == "neoforge:single":
                value = {k: v for k, v in value.items() if k != "type"}
            process.add(value, resource, amount=req.get(key))
    return process


def balance(typ, raw, add):
    if typ != "mmcr:machine_recipe":
        return False
    for req in raw["requirements"]:
        if "energy" in req["type"]:
            continue
        if req["type"] not in ("minecraft:item", "minecraft:fluid") or req.get("per_tick"):
            raise Unsupported
        io = req.get("io", "input")
        if io not in ("input", "output"):
            raise Unsupported
        kind = req["type"].split(":")[1]
        if kind == "fluid" and isinstance(req.get("fluid"), dict):
            # The quantity lives on the requirement, outside the fluid predicate.
            fluid = req["fluid"]
            if fluid.get("type") not in (None, "neoforge:single") or "amount" not in req:
                raise Unsupported
            if "amount" in fluid and fluid["amount"] != req["amount"]:
                raise Unsupported
            value = {k: v for k, v in fluid.items() if k != "type"}
            add(dict(value, amount=req["amount"]), io == "output", kind=kind, chance=req.get("chance", 1))
        else:
            add(req, io == "output", kind=kind)
    return True


def disabled_pool(record, rules):
    if record["type"] == "mmcr:machine_recipe":
        pool = record["json"].get("recipe_pool")
        if pool in rules.get("disabledPools", []):
            return pool


def codec(kind, body):
    if kind == 'mmcr:machine_recipe':
        if isinstance(body.get('tick_time'), float) and body['tick_time'] > 0:
            body['tick_time'] = int(body['tick_time'])
        if isinstance(body.get('requirements'), list):
            body['requirements'] = [{'io': 'input', **r} if isinstance(r, dict) else r for r in body['requirements']]
            for req in body['requirements']:
                if isinstance(req, dict) and req.get('type') == 'minecraft:item' and isinstance(req.get('stack'), dict):
                    req['stack'] = {'count': 1, **req['stack']}
                if isinstance(req, dict) and req.get('type') == 'minecraft:fluid':
                    fluid = req.get('fluid')
                    if isinstance(fluid, dict) and fluid.get('type') == 'neoforge:single' and 'fluid' in fluid:
                        req['fluid'] = {k: v for k, v in fluid.items() if k != 'type'}
