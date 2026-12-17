"""The texture selects an existing pattern ingredient, not an additional slot."""


def reshape(kind, raw):
    if kind == 'hilt:crafting_shaped_retextured' and isinstance(raw.get('key'), dict):
        texture = raw.get('texture')
        if isinstance(texture, dict) and texture in raw['key'].values():
            return {k: v for k, v in raw.items() if k != 'texture'}
    return raw


def codec(kind, body):
    if kind == 'hilt:crafting_shaped_retextured':
        texture, key = body.get('texture'), body.get('key')
        if isinstance(texture, str) and isinstance(key, dict) and texture in key:
            body['texture'] = key[texture]
        body.setdefault('match_all', False)
