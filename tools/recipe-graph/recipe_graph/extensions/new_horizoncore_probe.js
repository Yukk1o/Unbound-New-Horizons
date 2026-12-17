// Detached block entities in the disposable server. No inputs are added to the world.
function rgElectrodePress(level, report) {
  if (!Platform.isLoaded('new_horizoncore')) return
  var blockId = 'new_horizoncore:electrode_press'
  var probe = report.electrodePress = {block:blockId, trials:[]}
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var R = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var action = Java.loadClass('net.neoforged.neoforge.fluids.capability.IFluidHandler$FluidAction')
  var block = R.BLOCK.get(RL.parse(blockId))
  if (String(R.BLOCK.getKey(block)) !== blockId) throw Error('missing electrode press')
  var molds = ['kubejs:rod_mold','immersiveengineering:mold_rod']
  var powder = 'kubejs:dust_dense_coking_coal'
  var fluids = /*RG_PRESS_FLUIDS*/[]
  if (!fluids.length || fluids.length > 16) throw Error('missing or oversized creosote tag')
  function stack(slot) {
    return slot.isEmpty() ? [] : [String(slot.id), Number(slot.getCount())]
  }
  function run(name, mold, fluid, amount, count, rate) {
    var record = {name:name, mold:mold, fluid:fluid, amount:amount, powder:powder, count:count, rate:rate}
    probe.trials.push(record)
    var be = block.newBlockEntity(new Pos(0,level.getMaxBuildHeight()+16,0), block.defaultBlockState())
    be.setLevel(level)
    var items = be.items(), tank = be.tank(), energy = be.energy()
    if (items.getSlots() !== 3 || !items.getStackInSlot(2).isEmpty() || tank.getFluidAmount() ||
        energy.getEnergyStored()) throw Error('press not empty')
    if (name === 'full') {
      record.rejectsCoke = !items.isItemValid(0, Item.of('immersiveengineering:dust_coke'))
      record.rejectsWater = !tank.isFluidValid(Fluid.of('minecraft:water',500))
    }
    if (!items.insertItem(0,Item.of(powder,count),false).isEmpty()) throw Error('powder rejected')
    if (mold && !items.insertItem(1,Item.of(mold),false).isEmpty()) throw Error('mold rejected')
    record.filled = Number(tank.fill(Fluid.of(fluid,amount),action.EXECUTE))
    record.fluidId = String(R.FLUID.getKey(tank.getFluid().getFluid()))
    record.start = [stack(items.getStackInSlot(0)), stack(items.getStackInSlot(1))]
    var received = 0, tick = 0
    while (tick < 200) {
      tick++
      received += Number(energy.receiveEnergy(rate,false))
      be.serverTick()
      if (!items.getStackInSlot(2).isEmpty()) break
    }
    record.ticks = tick
    record.received = received
    record.stored = Number(energy.getEnergyStored())
    record.capacity = Number(energy.getMaxEnergyStored())
    record.canExtract = energy.canExtract()
    record.simulatedExtract = Number(energy.extractEnergy(1024,true))
    record.used = received - record.stored
    var data = be.data()
    record.progress = Number(data.get(4))
    record.duration = Number(data.get(5))
    record.state = Number(data.get(6))
    record.remaining = Number(tank.getFluidAmount())
    record.end = [stack(items.getStackInSlot(0)), stack(items.getStackInSlot(1)), stack(items.getStackInSlot(2))]
  }
  for (var i=0;i<fluids.length;i++)
    for (var j=0;j<molds.length;j++) run('full',molds[j],fluids[i],500,8,1024)
  run('no_mold','',fluids[0],500,8,1024)
  run('short_powder',molds[0],fluids[0],500,7,1024)
  run('short_fluid',molds[0],fluids[0],499,8,1024)
  run('no_power',molds[0],fluids[0],500,8,0)
}
