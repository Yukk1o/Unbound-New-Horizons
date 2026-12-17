// Inspect the post-modifier biome registry and evaluate drops for explicit states.
// No block placement or assumption that an actual chunk contains a plant.
function rgLtxi(server, report) {
  if (!Platform.isLoaded('ltxi')) return
  var result = {biomes: {}, drops: {}, errors: []}
  report.ltxi = result
  try {
    var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
    var biomes = server.registryAccess().registryOrThrow(Registries.BIOME)
    var it = biomes.keySet().iterator()
    while (it.hasNext()) {
      var key = it.next()
      var stages = biomes.get(key).getGenerationSettings().features().iterator()
      while (stages.hasNext()) {
        var entries = stages.next().iterator()
        while (entries.hasNext()) {
          var ref = entries.next().unwrapKey()
          if (!ref.isPresent()) continue
          var id = String(ref.get().location())
          if (id.indexOf('bilevine') < 0 && id.indexOf('gloom_shroom') < 0 && id.indexOf('spark_fruit') < 0) continue
          if (!result.biomes[id]) result.biomes[id] = []
          result.biomes[id].push(String(key))
        }
      }
    }
  } catch (e) { result.errors.push('biomes ' + e) }
  try {
    var Blocks = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK
    var BlockClass = Java.loadClass('net.minecraft.world.level.block.Block')
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var props = Java.loadClass('net.minecraft.world.level.block.state.properties.BlockStateProperties')
    var level = server.overworld()
    var pos = level.getSharedSpawnPos()
    var cases = ['ltxi:bilevine', 'ltxi:bilevine_plant', 'ltxi:gloom_shroom']
    for (var j = 0; j < cases.length; j++) {
      var name = cases[j]
      var block = Blocks.get(RL.parse(name))
      if (String(Blocks.getKey(block)) !== name) throw Error('missing ' + name)
      for (var b = 0; b < (j < 2 ? 2 : 1); b++) {
        var state = block.defaultBlockState()
        if (j < 2) {
          var target = 'berries=' + (b === 1 ? 'true' : 'false')
          if (String(state).indexOf(target) < 0) state = state.cycle(props.BERRIES)
          if (String(state).indexOf(target) < 0) throw Error('state ' + state)
        }
        var items = BlockClass.getDrops(state, level, pos, null).iterator()
        var found = []
        while (items.hasNext()) found.push(String(items.next().id))
        result.drops[name + (j < 2 ? '/' + b : '')] = found
      }
    }
  } catch(e) { result.errors.push('drops ' + e) }
}
