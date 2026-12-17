// Only the registered crushing type uses this cache.
function rgMekCrushing(manager, sample, obs, level) {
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
