"""A trusted example for a press consuming one item per batch."""
PLUGIN_API = 1
MOD_ID = "demo_press"


def describe(out):
    out.name("demo_press:press", "示例压板", "Demo pressing")
    out.process("demo_press:press", input=("坯料", "Blank"))


def valid(kind, raw):
    return (kind == "demo_press:press" and set(raw) <= {"type", "feed", "product"}
            and all(isinstance(raw.get(k), str) and ":" in raw[k] and not raw[k].startswith("#")
                    for k in ("feed", "product")))


def reshape(kind, raw):
    if not valid(kind, raw):
        return {}
    return {"ingredient": raw["feed"], "result": raw["product"]}


def balance(kind, raw, add):
    if not valid(kind, raw):
        return False
    add(raw["feed"])
    add(raw["product"], out=True)
    return True
