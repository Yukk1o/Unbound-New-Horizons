from recipe_graph.extensions.immersiveengineering.codec import ie_stack


def codec(kind, body):
    if kind == 'spaceploitation:planet_power' and 'inputs' in body:
        body['inputs'] = ie_stack(body['inputs'])
    if kind == 'spaceploitation:compressing' and 'ingredient' in body:
        body['ingredient'] = ie_stack(body['ingredient'])
