// Only transient inventories. No level, controller or registered recipe is modified.
function rgMMSearch(s, obs) {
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
  function plan(recipe) {
    var slots = new Slots()
    slots.setSize(s.materials.length)
    var outputs = new Slots()
    outputs.setSize(16)
    for (var i=0;i<s.materials.length;i++) {
      if (s.materials[i].indexOf('fluid:')===0) throw Error('unsupported fluid hatch')
      slots.setStackInSlot(i,Item.of(s.materials[i],s.amounts[i]))
    }
    var caps = new List()
    caps.add(new Bus(slots,IO.INPUT))
    caps.add(new Bus(outputs,IO.OUTPUT))
    if (s.energy) caps.add(new Hatch(new Battery(10000000,10000000,10000000,10000000),IO.INPUT))
    return new Context(new Ports(caps)).planStartResult(recipe,1).successful()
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
}

function rgMBDSearch(manager, s, obs) {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var type = registry.RECIPE_TYPE.get(RL.parse(s.domain.substring(5)))
  var lookup = type.getLookup(manager)
  var MapType = Java.loadClass('java.util.HashMap')
  var SetType = Java.loadClass('java.util.HashSet')
  var keys = new MapType()
  var stacks = []
  for (var i=0;i<s.materials.length;i++) {
    var key = s.materials[i]
    stacks.push(key.indexOf('fluid:')===0 ? Fluid.of(key.substring(6),s.amounts[i]) : Item.of(key,s.amounts[i]))
  }
  // Same item/fluid keys as ItemSlotCapabilityTrait and FluidTankCapabilityTrait.
  var caps = lookup.getIndexedCapabilities().iterator()
  while (caps.hasNext()) {
    var cap = caps.next()
    var name = String(cap.name)
    if (name !== 'item' && name !== 'fluid') continue
    var available = new SetType()
    for (var n=0;n<stacks.length;n++) {
      if ((s.materials[n].indexOf('fluid:')===0) !== (name==='fluid')) continue
      available.add(name==='fluid' ? stacks[n].getFluid() : stacks[n].getItem())
    }
    keys.put(cap,available)
  }
  var entries = lookup.candidates(keys)
  obs.method = 'mbd2.lookup'
  for (var j=0;j<entries.size();j++) {
    var holder = entries.get(j)
    var channels = holder.value().inputs.entrySet().iterator()
    var left = s.amounts.slice()
    var ok = true
    while (ok && channels.hasNext()) {
      var entry = channels.next()
      var channel = String(entry.getKey().name)
      var contents = entry.getValue().iterator()
      while (ok && contents.hasNext()) {
        var content = contents.next()
        var need = content.getContent()
        if (channel === 'forge_energy') {
          ok = content.perTick && Number(need)<=s.energy
          continue
        }
        if (content.perTick || (channel !== 'fluid' && channel !== 'item')) {ok=false; break}
        var amount = channel==='fluid' ? need.amount() : need.count()
        for (var k=0;k<left.length && amount>0;k++) {
          if (!left[k] || (s.materials[k].indexOf('fluid:')===0)!==(channel==='fluid')) continue
          if (!need.ingredient().test(stacks[k])) continue
          var taken = Math.min(left[k],amount)
          left[k]-=taken
          amount-=taken
        }
        ok = amount===0
      }
    }
    if (ok) obs.matches.push(String(holder.id()))
  }
  if (obs.matches.length) obs.first = obs.matches[0]
}
