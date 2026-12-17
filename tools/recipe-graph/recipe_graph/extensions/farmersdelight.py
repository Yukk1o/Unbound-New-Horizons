def balance(typ, raw, add):
    if typ == "farmersdelight:cutting":
        for obj in raw["ingredients"]:
            add(obj)
        for obj in raw["result"]:
            add(obj, True)
    else:
        return False
    return True
