// Run only in the disposable world. A supplied lower tier is not a first copy.
function rgFactoryUpgrades(level,report) {
  var player=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').getMinecraft(level)
  var blocks=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK
  var RL=Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Hand=Java.loadClass('net.minecraft.world.InteractionHand')
  var Face=Java.loadClass('net.minecraft.core.Direction')
  var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Box=Java.loadClass('net.minecraft.world.phys.AABB')
  var Drop=Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
  var pos=level.getSharedSpawnPos().above(9), box=new Box(pos)
  if(!level.isEmptyBlock(pos)||player.isCreative()) throw Error('invalid test environment')
  var old=level.getBlockState(pos), inv=player.getInventory(), shift=player.isShiftKeyDown()
  var hit=new Hit(pos.getCenter(),Face.NORTH,pos,false)
  var cases=/*RG_FACTORIES*/[]
  report.factoryUpgrades=[]
  for(var i=0;i<cases.length;i++) {
    var row=cases[i]
    row.drops=[]
    report.factoryUpgrades.push(row)
    if(report.targets.indexOf(row.block)<0) report.targets.push(row.block)
    if(report.targets.indexOf(row.target)<0) report.targets.push(row.target)
    try {
      if(!level.getEntitiesOfClass(Drop,box).isEmpty()) throw Error('occupied drop area')
      inv.clearContent()
      var state=blocks.get(RL.parse(row.block)).defaultBlockState()
      if(state.isAir()||!level.setBlock(pos,state,3)) throw Error('cannot place machine')
      row.before=String(blocks.getKey(level.getBlockState(pos).getBlock()))
      player.setShiftKeyDown(true)
      player.setItemInHand(Hand.MAIN_HAND,Item.of(row.installer))
      if(player.getMainHandItem().isEmpty()) throw Error('missing installer')
      row.result=String(player.gameMode.useItemOn(player,level,player.getMainHandItem(),Hand.MAIN_HAND,hit))
      row.remaining=player.getMainHandItem().getCount()
      row.after=String(blocks.getKey(level.getBlockState(pos).getBlock()))
      if(row.after!==row.target) continue
      player.setShiftKeyDown(false)
      player.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:diamond_pickaxe'))
      row.mined=player.gameMode.destroyBlock(pos)
      var it=level.getEntitiesOfClass(Drop,box).iterator()
      while(it.hasNext()) {
        var entity=it.next(), stack=entity.getItem()
        row.drops.push([String(stack.id),stack.getCount()])
        entity.discard()
      }
    } catch(e) {row.error=String(e)} finally {
      player.setShiftKeyDown(shift)
      inv.clearContent()
      level.setBlock(pos,old,3)
    }
  }
}
