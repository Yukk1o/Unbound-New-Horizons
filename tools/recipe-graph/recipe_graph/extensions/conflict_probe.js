// Disposable server only. Query existing managers with temporary stacks, never register recipes.
function rgConflicts(server, report) {
  var cases = __CONFLICT_CASES__
  var checks = []
  report.conflicts = checks
  report.conflictSelectors = []
  if (Platform.isLoaded('polymorph')) report.conflictSelectors.push('polymorph')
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
        if (sample.domain.indexOf('mmcr:') === 0) rgMMSearch(sample, obs)
        else rgMBDSearch(manager, sample, obs, level)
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
      } else if (Platform.isLoaded('mekanism')) {
        var Mek = Java.loadClass('mekanism.common.recipe.MekanismRecipeType')
        var provider = Mek.CRUSHING
        var stack = Item.of(sample.grid[0], sample.count)
        var cache = provider.getInputCache()
        var chosen = cache.findFirstRecipe(level, stack)
        var recipes = manager.getAllRecipesFor(provider.getRecipeType()).iterator()
        while (recipes.hasNext()) {
          var holder = recipes.next()
          var recipe = holder.value()
          if (recipe.test(stack)) obs.matches.push(String(holder.id()))
          if (chosen && recipe.equals(chosen)) obs.selected = String(holder.id())
        }
        if (chosen) {
          var out = chosen.getOutput(stack)
          obs.output = [String(out.id), Number(out.getCount())]
        }
      }
    } catch (error) {
      obs.error = String(error)
    }
  }
  console.info('[RG-CONFLICT] '+JSON.stringify(checks))
}
