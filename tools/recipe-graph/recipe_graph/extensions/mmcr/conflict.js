// Only transient inventories. No level, controller or registered recipe is modified.
function rgMMSearch(manager, s, obs, level) {
  var Registry = Java.loadClass('cn.howxu.mmcr.api.recipe.RecipeRegistry')
  var Ports = Java.loadClass('cn.howxu.mmcr.api.capability.CapabilitySnapshot')
  var Task = Java.loadClass('cn.howxu.mmcr.api.recipe.RecipeSearchTask')
  var Snapshot = Java.loadClass('cn.howxu.mmcr.internal.runtime.ControllerRuntimeSnapshot')
  var Bus = Java.loadClass('cn.howxu.mmcr.internal.capability.ItemBusCapability')
  var Hatch = Java.loadClass('cn.howxu.mmcr.internal.capability.EnergyHatchCapability')
  var IO = Java.loadClass('cn.howxu.mmcr.util.IOType')
  var Slots = Java.loadClass('net.neoforged.neoforge.items.ItemStackHandler')
  var Battery = Java.loadClass('net.neoforged.neoforge.energy.EnergyStorage')
  var List = Java.loadClass('java.util.ArrayList')
  var pool = Java.loadClass('net.minecraft.resources.ResourceLocation').parse(s.domain.substring(5))
  var recipes = Registry.catalogForPool(pool).orderedRecipes()
  var empty = Java.loadClass('java.util.Collections')
  // Standalone controller, one operation, no modifiers. Never assume a linked host.
  var Module = Java.loadClass('cn.howxu.mmcr.internal.multiblock.ModuleConnectionStatus')
  var snapshot = new Snapshot(null,0,0,0,empty.emptyMap(),empty.emptyMap(),empty.emptySet(),
    Module.notRequired(),0,null,null,new List(),new List(),new List(),'','',0,false,false,0,0,1)
  var Context = Java.loadClass('cn.howxu.mmcr.api.recipe.CraftingContext')
  var Value = Java.loadClass('cn.howxu.mmcr.api.recipe.RecipeSearchTask$PlanningValue')
  function plan(recipe, run, seed) {
    var slots = new Slots()
    slots.setSize(s.materials.length)
    var outputs = new Slots()
    outputs.setSize(16)
    if (seed) {
      for (var n=0;n<outputs.getSlots();n++) outputs.setStackInSlot(n,Item.of(seed))
    }
    for (var i=0;i<s.materials.length;i++) {
      if (s.materials[i].indexOf('fluid:')===0) throw Error('unsupported fluid hatch')
      slots.setStackInSlot(i,Item.of(s.materials[i],s.amounts[i]))
    }
    var caps = new List()
    caps.add(new Bus(slots,IO.INPUT))
    caps.add(new Bus(outputs,IO.OUTPUT))
    if (s.energy) caps.add(new Hatch(new Battery(10000000,10000000,10000000,10000000),IO.INPUT))
    var ctx = new Context(new Ports(caps))
    var planned = ctx.planStartResult(recipe,1)
    if (!run) return planned.successful()
    var result = {inputs:planned.plan().commitInputs(),outputs:[]}
    if (!result.inputs) return result
    var finish = ctx.planOutputs(recipe,recipe.machineOutputs(),1)
    result.done = finish.successful() && finish.plan().commitOutputs()
    for (var k=0;k<outputs.getSlots();k++) {
      var stack = outputs.getStackInSlot(k)
      var count=Number(stack.getCount())-(seed?1:0)
      if (seed && (String(stack.id)!==seed || count<0)) throw Error('seed changed')
      if (count>0) result.outputs.push([String(stack.id),count])
    }
    return result
  }
  obs.method = 'mmcr.search'
  var possible = new List()
  var plans = new List()
  for (var j=0;j<recipes.size();j++) {
    var recipe = recipes.get(j)
    if (recipe.requiredHostIds().isEmpty() && plan(recipe)) {
      possible.add(recipe)
      plans.add(Value.success(recipe.id()))
      obs.matches.push(String(recipe.id()))
    }
  }
  var first = Task.forPlanningValues(snapshot,pool,0,0,possible,plans).compute()
  if (first.success()) obs.first = String(first.recipe().id())
  else obs.failure = String(first.failure())
  if (!first.success() || possible.size()>32) return
  try {
    obs.execution = plan(first.recipe(),true)
    obs.execution.id = obs.first
    obs.trials = []
    for (var a=0;a<possible.size();a++) {
      var chosen=possible.get(a)
      if (String(chosen.id())===obs.first) continue
      var trial=plan(chosen,true)
      trial.id=String(chosen.id())
      if (trial.outputs.length===1 && Item.of(trial.outputs[0][0]).getMaxStackSize()>1) {
        var seed=trial.outputs[0][0]
        var filtered=new List()
        var values=new List()
        for (var b=0;b<possible.size();b++) {
          var candidate=possible.get(b)
          if (plan(candidate,false,seed)) {
            filtered.add(candidate)
            values.add(Value.success(candidate.id()))
          }
        }
        var picked=Task.forPlanningValues(snapshot,pool,0,0,filtered,values).compute()
        if (picked.success()) {
          trial.seeded=plan(picked.recipe(),true,seed)
          trial.seeded.id=String(picked.recipe().id())
        }
      }
      obs.trials.push(trial)
    }
  } catch(e) {obs.executionError=String(e)}
}
