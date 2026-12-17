// Test isolated block entities. Display entries supply candidates only.
function rgMaterialCasting(server,recipe,obs) {
  var RL=Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Pos=Java.loadClass('net.minecraft.core.BlockPos')
  var registry=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var Parts=Java.loadClass('modernmods.modernfoundry.library.tools.part.IMaterialItem')
  var Container=Java.loadClass('modernmods.modernfoundry.smeltery.block.entity.inventory.CastingContainerWrapper')
  var access=server.registryAccess(), level=server.overworld()
  var entries=recipe.getRecipes(access), trials=obs.trials=[]
  var station=obs.type==='modernfoundry:basin_casting_material'?'modernfoundry:scorched_basin':'modernfoundry:scorched_table'
  var block=registry.BLOCK.get(RL.parse(station))
  for(var i=0;i<entries.size();i++) {
    var entry=entries.get(i), fluids=entry.getFluids(), casts=entry.getCastItems()
    for(var j=0;j<fluids.size();j++) for(var k=0;k<(entry.hasCast()?casts.size():1);k++) {
      var fluid=fluids.get(j), cast=entry.hasCast()?casts.get(k).copy():Item.of('minecraft:air')
      var test={station:station,cast:String(cast.id),consumed:Boolean(entry.isConsumed()),
                fluid:String(registry.FLUID.getKey(fluid.getFluid())),amount:Number(fluid.getAmount())}
      trials.push(test)
      var be=block.newBlockEntity(new Pos(0,level.getMaxBuildHeight()+16,0),block.defaultBlockState())
      if(!cast.isEmpty()) be.setItem(0,cast)
      var input=new Container(be)
      input.setFluid(fluid)
      test.matches=Boolean(recipe.matches(input,level))
      if(!test.matches) continue
      test.required=Number(recipe.getFluidAmount(input))
      var result=recipe.assemble(input,access)
      test.output=String(result.id)
      test.count=Number(result.getCount())
      test.material=String(Parts.getMaterialFromStack(result).getId())
      var winner=server.getRecipeManager().getRecipeFor(recipe.getType(),input,level)
      if(winner.isPresent()) test.selected=String(winner.get().id())
    }
  }
}
