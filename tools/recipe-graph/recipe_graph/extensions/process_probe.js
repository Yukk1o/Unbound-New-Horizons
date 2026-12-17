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

function rgMBDSearch(manager, s, obs, level) {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var type = registry.RECIPE_TYPE.get(RL.parse(s.domain.substring(5)))
  var lookup = type.getLookup(manager)
  var MapType = Java.loadClass('java.util.HashMap')
  var SetType = Java.loadClass('java.util.HashSet')
  var keys = new MapType()
  var stacks = [], kinds = [], chemical = -1
  for (var i=0;i<s.materials.length;i++) {
    var key = s.materials[i]
    if (key.indexOf('chem:')===0) {
      if (!s.template || chemical!==-1) throw Error('unsupported chemical sample')
      var chemicals=Java.loadClass('mekanism.api.MekanismAPI').CHEMICAL_REGISTRY
      var Stack=Java.loadClass('mekanism.api.chemical.ChemicalStack')
      var substance=chemicals.get(RL.parse(key.substring(5)))
      if (String(chemicals.getKey(substance))!==key.substring(5)) throw Error('unknown chemical '+key)
      stacks.push(new Stack(substance,s.amounts[i]))
      kinds.push('mek_chemical')
      chemical=i
    } else {
      var liquid=key.indexOf('fluid:')===0
      stacks.push(liquid ? Fluid.of(key.substring(6),s.amounts[i]) : Item.of(key,s.amounts[i]))
      kinds.push(liquid?'fluid':'item')
    }
  }
  // Same item/fluid keys as ItemSlotCapabilityTrait and FluidTankCapabilityTrait.
  var caps = lookup.getIndexedCapabilities().iterator()
  while (caps.hasNext()) {
    var cap = caps.next()
    var name = String(cap.name)
    if (name !== 'item' && name !== 'fluid' && name !== 'mek_chemical') continue
    var available = new SetType()
    for (var n=0;n<stacks.length;n++) {
      if (kinds[n]!==name) continue
      available.add(name==='fluid' ? stacks[n].getFluid() : name==='mek_chemical' ? stacks[n].getChemical() : stacks[n].getItem())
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
        if (content.perTick || (channel !== 'fluid' && channel !== 'item' && channel!=='mek_chemical')) {ok=false; break}
        var amount = channel==='item' ? need.count() : need.amount()
        for (var k=0;k<left.length && amount>0;k++) {
          if (!left[k] || kinds[k]!==channel) continue
          if (!(channel==='mek_chemical' ? need.testType(stacks[k]) : need.ingredient().test(stacks[k]))) continue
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
  if (!s.block || (!s.template && !obs.matches.length) || obs.matches.length>32) return
  obs.block=s.block
  if (s.ports) obs.ports=s.ports
  // Detached block entities, never installed in the world. The level supplies
  // the profiler and recipe manager. A new instance isolates each experiment.
  function run(cached, seed, reverse, omitChemical) {
    var block = registry.BLOCK.get(RL.parse(s.block))
    var Pos = Java.loadClass('net.minecraft.core.BlockPos')
    var be = block.newBlockEntity(new Pos(0,level.getMaxBuildHeight()+16,0),block.defaultBlockState())
    be.setLevel(level)
    var machine = be.getMetaMachine()
    var logic = machine.getRecipeLogic()
    var ports = {}
    var table = logic.getRecipeCapabilitiesProxy()
    if (s.ports && table.isEmpty()) {
      for (var q=0;q<s.ports.length;q++) {
        var part=registry.BLOCK.get(RL.parse(s.ports[q]))
        var port=part.newBlockEntity(new Pos(q+1,level.getMaxBuildHeight()+16,0),part.defaultBlockState())
        port.setLevel(level)
        table.putAll(port.getMetaMachine().getRecipeCapabilitiesProxy())
      }
    }
    var cells = table.cellSet().iterator()
    while(cells.hasNext()) {
      var cell = cells.next()
      ports[String(cell.getRowKey())+'_'+String(cell.getColumnKey().name)] = cell.getValue().get(0).trait
    }
    if (String(machine.getRecipeType())!==s.domain.substring(5)) throw Error('machine type mismatch')
    var out=ports.OUT_item && ports.OUT_item.storage
    if (seed && out && seed.indexOf('fluid:')!==0) {
      try {
        var def=ports.OUT_item.getDefinition()
        var IO=Java.loadClass('com.lowdragmc.mbd2.api.capability.recipe.IO')
        var io=def.getCapabilityIO()
        var sides=[io.getFrontIO(),io.getBackIO(),io.getLeftIO(),io.getRightIO(),io.getTopIO(),io.getBottomIO()]
        var access={item:seed,gui:String(def.getGuiIO()),guiInput:def.getGuiIO().support(IO.IN),insert:[]}
        for(var side=0;side<sides.length;side++) {
          var handler=ports.OUT_item.getCapContent(sides[side])
          access.insert.push(!!handler && handler.insertItem(0,Item.of(seed),true).isEmpty())
        }
        if(!obs.outputAccess) obs.outputAccess=[]
        obs.outputAccess.push(access)
      } catch(accessError) {obs.accessError=String(accessError)}
    }
    if (seed && out) {
      for (var o=0;o<out.getSlots();o++) out.setStackInSlot(o,Item.of(seed))
    }
    var tank=ports.OUT_fluid && ports.OUT_fluid.storages[0]
    if (seed && tank && !out) tank.setFluid(Fluid.of(seed.substring(6),1))
    // A seeded run has no injected cache. Remove all seed items before
    // measuring net output, then re-feed the same machine with empty outputs.
    function cycle(cached, seed) {
      var slot=0
      if (!ports.IN_forge_energy) throw Error('missing power port')
      var power=ports.IN_forge_energy.storage
      power.receiveEnergy(100000000,false)
      var result={outputs:[]}
      for(var index=0;index<stacks.length;index++) {
        var h=reverse?stacks.length-1-index:index
        if (kinds[h]==='mek_chemical') {
          if (!ports.IN_mek_chemical) throw Error('missing chemical input port')
          var chemicalTank=ports.IN_mek_chemical.storages[0]
          if (!chemicalTank.getStack().isEmpty()) throw Error('chemical tank not empty')
          if (!omitChemical) chemicalTank.setStack(stacks[h].copy())
          result.chemicalInput=Number(chemicalTank.getStack().getAmount())
        }
        else if (kinds[h]==='fluid') ports.IN_fluid.storages[0].setFluid(stacks[h].copy())
        else ports.IN_item.storage.setStackInSlot(slot++,stacks[h].copy())
      }
      if (cached) logic.setLastRecipe(manager.byKey(RL.parse(cached)).get().value().copy())
      logic.findAndHandleRecipe()
      result.id=String(logic.getLastOriginRecipe() || (logic.getLastRecipe() && logic.getLastRecipe().id))
      result.duration=logic.getDuration()
      var t=0
      while(t<1200 && logic.isWorking()) {
        t++
        power.receiveEnergy(100000000,false)
        logic.serverTick()
      }
      result.ticks=t
      result.status=String(logic.getStatus())
      if (chemical!==-1) result.chemicalRemaining=Number(ports.IN_mek_chemical.storages[0].getStack().getAmount())
      if (!out && tank) {
        var fluid=tank.getFluid()
        var name='fluid:'+String(registry.FLUID.getKey(fluid.getFluid()))
        var volume=fluid.getAmount()-(seed?1:0)
        if(seed && (name!==seed || volume<0)) throw Error('seed changed')
        if(volume>0) result.outputs.push([name,volume])
        tank.setFluid(Java.loadClass('net.neoforged.neoforge.fluids.FluidStack').EMPTY)
        return result
      }
      if (!out) throw Error("missing item output")
      result.slots=out.getSlots()
      for (var u=0;u<out.getSlots();u++) {
        var made=out.getStackInSlot(u)
        var count=Number(made.getCount())-(seed?1:0)
        if (seed && (String(made.id)!==seed || count<0)) throw Error('seed changed')
        if (count>0) result.outputs.push([String(made.id),count])
        out.setStackInSlot(u,Item.of('minecraft:air'))
      }
      return result
    }
    logic.valid()
    try {
      var first=cycle(cached,seed)
      if (seed && first.outputs.length) first.repeat=cycle(null,null)
      return first
    } finally {logic.inValid()}
  }
  try {
    obs.execution=run(null)
    if (chemical!==-1) obs.withoutChemical=run(null,null,false,true)
    if(s.template) return  // First-copy probes use only a fresh machine.
    if(stacks.length>1) obs.reversed=run(null,null,true)
    obs.trials=[]
    for(var c=0;c<obs.matches.length;c++) {
      var id=obs.matches[c]
      if(id===obs.execution.id) continue
      // Synthetic cache only tests engine capability, never player access.
      var alt=run(id)
      alt.requested=id
      if (alt.outputs.length===1 && alt.id===id) alt.seeded=run(null,alt.outputs[0][0])
      obs.trials.push(alt)
    }
  } catch(e) {obs.executionError=String(e)}
}
