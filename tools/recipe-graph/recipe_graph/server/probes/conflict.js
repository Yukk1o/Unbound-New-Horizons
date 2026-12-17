// Disposable server only. Query existing managers with temporary stacks, never register recipes.
function rgConflicts(server, report) {
  var cases = __CONFLICT_CASES__
  var checks = []
  report.conflicts = checks
  report.conflictSelectors = []
  var grids = Object.create(null), machines = Object.create(null)
  /*RG_CONFLICT_HANDLERS*/
  var level = server.overworld()
  var manager = server.getRecipeManager()
  for (var i = 0; i < cases.length; i++) {
    var sample = cases[i]
    var obs = {domain:sample.domain, grid:sample.grid, count:sample.count, width:sample.width, matches:[]}
    checks.push(obs)
    try {
      if (sample.materials) {
        obs.materials = sample.materials
        obs.amounts = sample.amounts
        obs.energy = sample.energy
        var id = sample.domain.split(':')[0]
        if (!machines[id] || sample.domain.length <= id.length + 1 || sample.domain.indexOf(':') < 1)
          throw Error('No machine probe registered for ' + sample.domain)
        machines[id](manager, sample, obs, level)
      } else if (sample.domain === 'minecraft:crafting') {
        var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput')
        var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
        var List = Java.loadClass('java.util.ArrayList')
        var stacks = new List()
        for (var j=0;j<sample.grid.length;j++) stacks.add(Item.of(sample.grid[j] || 'minecraft:air'))
        var input = Input.of(sample.width, sample.grid.length/sample.width, stacks)
        var matches = manager.getRecipesFor(Type.CRAFTING, input, level).iterator()
        while (matches.hasNext()) obs.matches.push(String(matches.next().id()))
        // Vanilla automated crafting has its own recipe cache. Never infer modded automation from it.
        obs.crafter = {}
        try {
          var Crafter = Java.loadClass('net.minecraft.world.level.block.CrafterBlock')
          var auto = Crafter.getPotentialResults(level, input)
          if (auto.isPresent()) {
            obs.crafter.selected = String(auto.get().id())
            var made = auto.get().value().assemble(input, server.registryAccess())
            obs.crafter.output = [String(made.id), Number(made.getCount())]
          }
        } catch (autoError) {
          obs.crafter.error = String(autoError)
        }
        var selected = manager.getRecipeFor(Type.CRAFTING, input, level)
        if (selected.isPresent()) {
          obs.selected = String(selected.get().id())
          var result = selected.get().value().assemble(input, server.registryAccess())
          obs.output = [String(result.id), Number(result.getCount())]
        }
      } else {
        var handler = grids[sample.domain]
        if (!handler) throw Error('No grid probe registered for ' + sample.domain)
        handler(manager, sample, obs, level)
      }
    } catch (error) {
      obs.error = String(error)
    }
  }
  console.info('[RG-CONFLICT] '+JSON.stringify(checks))
}
