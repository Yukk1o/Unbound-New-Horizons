// Only copied to disposable CI worlds by ci_server.py.
var rgProbeTicks = 0
function rgClick(level, report) {
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory')
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Face = Java.loadClass('net.minecraft.core.Direction')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks')
  var Cauldron = Java.loadClass('net.minecraft.world.level.block.LayeredCauldronBlock')
  var Hooks = Java.loadClass('net.neoforged.neoforge.common.CommonHooks')
  var player = Fake.getMinecraft(level)
  var pos = level.getSharedSpawnPos().above(8)
  var old = level.getBlockState(pos)
  var inv = player.getInventory()
  var hit = new Hit(pos.getCenter(), Face.UP, pos, false)
  var cases = ['minecraft:stick'].concat(Object.keys(report.washing))
  try {
    for (var i = 0; i < cases.length; i++) {
      var id = cases[i]
      for (var n = 1; n <= 3; n++) {
        inv.clearContent()
        var block = Blocks.WATER_CAULDRON.defaultBlockState().setValue(Cauldron.LEVEL, Java.loadClass('java.lang.Integer').valueOf(String(n)))
        level.setBlock(pos, block, 3)
        player.setItemInHand(Hand.MAIN_HAND, Item.of(id, 2))
        var before = String(level.getBlockState(pos))
        var event = Hooks.onRightClickBlock(player, Hand.MAIN_HAND, pos, hit)
        var stacks = []
        for (var j = 0; j < inv.getContainerSize(); j++) {
          var stack = inv.getItem(j)
          if (!stack.isEmpty()) stacks.push({item:String(stack.id), count:stack.getCount()})
        }
        report.clicks.push({input:id, level:n, before:before, after:String(level.getBlockState(pos)),
          canceled:event.isCanceled(), inventory:stacks})
      }
    }
  } finally {
    inv.clearContent()
    level.setBlock(pos, old, 3)
  }
}

function rgCraft(server, level, report) {
  var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput')
  var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var List = Java.loadClass('java.util.ArrayList')
  // Supply a synthetic grid only. Matching does not grant the ingredients to the graph.
  report.firstCrafts = []
  var boards = ['kubejs:epoxy_resin_circuit_board', 'kubejs:integrated_circuit']
  var chips = ['ltxi:t1_circuit', 'unbound:micro_elite_circuit']
  for (var a=0; a<chips.length; a++) {
    for (var missing=-1; missing<boards.length; missing++) {
      var parts = [chips[a], 'kubejs:silver_bolt', chips[a], 'kubejs:diode', boards[0], boards[1],
        'kubejs:capacitor', 'kubejs:silver_bolt', 'kubejs:capacitor']
      if (missing >= 0) parts[4+missing] = 'minecraft:air'
      var list = new List()
      for (var k=0; k<parts.length; k++) list.add(Item.of(parts[k]))
      var sample = Input.of(3, 3, list)
      var found = server.getRecipeManager().getRecipeFor(Type.CRAFTING, sample, level)
      var output = found.isPresent() ? found.get().value().assemble(sample,server.registryAccess()) : null
      report.firstCrafts.push({target:'ltxi:t2_circuit',chip:chips[a],omit:boards[missing]||null,
        grid:parts,recipe:found.isPresent()?String(found.get().id()):null,
        result:output?String(output.id):null,count:output?output.getCount():0})
    }
  }
  var conveyor = 'kubejs:basic_conveyor_belt', piston = 'kubejs:basic_electric_piston'
  var bottle = 'minecraft:glass_bottle'
  var board = 'immersiveengineering:fiberboard'
  var factories = [
    ['mekanism:basic_sawing_factory',board,board,board,board],
    ['mekanism:basic_infusing_factory','kubejs:basic_mechanical_arm','kubejs:basic_electric_pump',conveyor,'mekanism:basic_chemical_tank'],
    ['mekanism:basic_crushing_factory',conveyor,conveyor,piston,piston],
    ['mekanism:basic_injecting_factory',bottle,bottle,bottle,bottle]
  ]
  var probes = ['ltxi:t2_circuit','unbound:elite_integrated_circuit','ltxi:t1_circuit','minecraft:air']
  for (var f=0; f<factories.length; f++) {
    var factory = factories[f]
    for (var v=0; v<probes.length; v++) {
      var part = probes[v]
      var matrix = [factory[1],part,factory[2],'minecraft:iron_ingot','kubejs:modern_machine_casing',
        'minecraft:iron_ingot',factory[3],part,factory[4]]
      var stacks = new List()
      for (var h=0; h<matrix.length; h++) stacks.add(Item.of(matrix[h]))
      var test = Input.of(3,3,stacks)
      var hit = server.getRecipeManager().getRecipeFor(Type.CRAFTING,test,level)
      var made = hit.isPresent()?hit.get().value().assemble(test,server.registryAccess()):null
      report.firstCrafts.push({target:factory[0],chip:part,omit:part==='minecraft:air'?'#c:circuits/mv':null,
        grid:matrix,recipe:hit.isPresent()?String(hit.get().id()):null,
        result:made?String(made.id):null,count:made?made.getCount():0})
    }
  }
  var variants = ['ltxi:t2_circuit', 'unbound:elite_integrated_circuit', 'ltxi:t1_circuit', 'minecraft:air']
  for(var i=0; i<variants.length+1; i++){
    var circuit = variants[i] || variants[0]
    var sensor = i === variants.length ? 'minecraft:air' : 'kubejs:advanced_sensor'
    var grid = ['kubejs:titanium_plate', 'kubejs:elite_machine_casing', 'kubejs:titanium_plate',
      'kubejs:advanced_mechanical_arm', circuit, 'kubejs:advanced_mechanical_arm',
      'kubejs:advanced_conveyor_belt', sensor, 'kubejs:advanced_conveyor_belt']
    var items = new List()
    for(var j=0; j<grid.length; j++) items.add(Item.of(grid[j]))
    var input = Input.of(3, 3, items)
    var match = server.getRecipeManager().getRecipeFor(Type.CRAFTING, input, level)
    var made=match.isPresent()?match.get().value().assemble(input,server.registryAccess()):null
    report.crafts.push({count:made?Number(made.getCount()):0,target:'unbound:advanced_assembler',grid:grid,circuit:circuit, sensor:sensor, recipe:match.isPresent()?String(match.get().id()):null,
      result:made?String(made.id):null})
  }
}

// Probe actual output blocks in the temporary CI world. Do not grant input ports.
function rgPortClicks(level, report) {
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory')
  var Face = Java.loadClass('net.minecraft.core.Direction')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var blocks = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var player = Fake.getMinecraft(level)
  var pos = level.getSharedSpawnPos().above(8)
  if (!level.isEmptyBlock(pos)) throw Error('occupied test position')
  var old = level.getBlockState(pos)
  var hit = new Hit(pos.getCenter(), Face.NORTH, pos, false)
  var inv = player.getInventory()
  var Pose = Java.loadClass('net.minecraft.world.entity.Pose')
  var previousPose=player.getPose()
  var previousShift=player.isShiftKeyDown()
  var ItemEntity=Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
  var Box=Java.loadClass('net.minecraft.world.phys.AABB')
  var box=new Box(pos)
  var tools = ['new_horizoncore:composite_alloy_wrench','new_horizoncore:titanium_wrench','mekanism:configurator']
  var types = ['item','fluid','energy','chemical']
  report.portClicks = []
  for (var i=0;i<types.length;i++) {
    var prefix='new_horizoncore:lv_'+types[i]+'_port_'
    for (var j=0;j<tools.length*2+1;j++) {
      var mining=j===tools.length*2
      var row={block:prefix+'out', target:prefix+'in', tool:mining?tools[0]:tools[Math.floor(j/2)],
        action:mining?'mine':'use', crouch:j%2===1}
      report.portClicks.push(row)
      try {
        inv.clearContent()
        var state=blocks.get(RL.parse(row.block)).defaultBlockState()
        if (state.isAir() || !level.setBlock(pos,state,3)) throw Error('missing output block')
        player.setShiftKeyDown(row.crouch)
        player.setPose(row.crouch ? Pose.CROUCHING : Pose.STANDING)
        if (player.isCrouching()!==row.crouch) throw Error('wrong pose')
        player.setItemInHand(Hand.MAIN_HAND, Item.of(row.tool))
        if (player.getMainHandItem().isEmpty()) throw Error('tool not installed')
        if (mining) {
          if (!level.getEntitiesOfClass(ItemEntity,box).isEmpty()) throw Error('occupied drop area')
          row.result=String(player.gameMode.destroyBlock(pos))
          row.drops=[]
          var drops=level.getEntitiesOfClass(ItemEntity,box).iterator()
          while(drops.hasNext()) {
            var drop=drops.next()
            row.drops.push(String(drop.getItem().id))
            drop.discard()
          }
        } else {
          row.result=String(player.gameMode.useItemOn(player,level,player.getMainHandItem(),Hand.MAIN_HAND,hit))
        }
        row.after=String(blocks.getKey(level.getBlockState(pos).getBlock()))
        row.rotated=String(state)!==String(level.getBlockState(pos)) && row.after===row.block
        row.items=[]
        for(var k=0;k<inv.getContainerSize();k++) {
          var stack=inv.getItem(k)
          if(!stack.isEmpty()) row.items.push(String(stack.id))
        }
      } catch(e) {row.error=String(e)}
      finally {
        player.setPose(previousPose)
        player.setShiftKeyDown(previousShift)
        inv.clearContent()
        level.setBlock(pos,old,3)
      }
    }
  }
  console.info('[RG-PORTS] '+JSON.stringify(report.portClicks))
}

function rgLoot(server, report) {
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var Loot = Java.loadClass('net.minecraft.world.level.storage.loot.LootTable')
  var Ops = Java.loadClass('net.minecraft.resources.RegistryOps')
  var JsonOps = Java.loadClass('com.mojang.serialization.JsonOps')
  var registry = server.reloadableRegistries().lookup().lookupOrThrow(Registries.LOOT_TABLE)
  var ops = JsonOps.INSTANCE
  try { ops = Ops.create(ops, server.registryAccess()) } catch (ignored) {}
  var it = registry.listElements().iterator()
  var scan = report.loot
  var parents = {}
  var wanted = {}
  report.targets.forEach(function(id){wanted[id]=true})
  scan.containerTables={}
  var referenced={}, otherHits={}
  function visit(node, id) {
    if (node.type === 'minecraft:item' && node.name === 'minecraft:diamond') scan.diamondEntries++
    if (node.type === 'minecraft:item' && node.name) {
      if (wanted[node.name]) scan.hits.push({table:id, item:node.name})
      else {
        if (!otherHits[node.name]) otherHits[node.name]=[]
        otherHits[node.name].push(id)
      }
    }
    if (node.type === 'minecraft:tag' && node.name) scan.tags.push({table:id, tag:node.name})
    if (node.type === 'minecraft:loot_table') {
      if (typeof node.value === 'string') {
        var ref = node.value.indexOf(':')<0 ? 'minecraft:'+node.value : node.value
        if (!parents[ref]) parents[ref]=[]
        parents[ref].push(id)
      } else if (node.value) visit(node.value,id)
    }
    var children = node.pools || node.entries || node.children || []
    for (var i = 0; i < children.length; i++) visit(children[i],id)
  }
  while (it.hasNext()) {
    var entry = it.next()
    var id = String(entry.key().location())
    try {
      var result = Loot.DIRECT_CODEC.encodeStart(ops,entry.value()).result().orElseThrow()
      var encoded=JSON.parse(String(result))
      visit(encoded, id)
      // Preserve conditions, weights and nested references, including pack overrides.
      if (encoded.type==='minecraft:chest' || id.indexOf(':chests/')>=0) scan.containerTables[id]=encoded
      else referenced[id]=encoded
      scan.checked++
    } catch (e) {
      scan.failed.push(id)
      if (scan.failed.length === 1) console.warn('[RG-LOOT] '+e)
    }
  }
  // A chest can delegate to a generic loot table. Preserve only relevant descendants.
  var pending=Object.keys(parents), changed=true
  while (changed) {
    changed=false
    for (var p=0;p<pending.length;p++) {
      var refId=pending[p]
      if (scan.containerTables[refId] || !referenced[refId]) continue
      if (parents[refId].some(function(parent){return !!scan.containerTables[parent]})) {
        scan.containerTables[refId]=referenced[refId]
        changed=true
      }
    }
  }
  // The runtime graph can expose new prerequisites after this server shuts down.
  scan.index={version:1, checked:scan.checked, items:otherHits}
  // Resolve actual table ownership, including shared and nonstandard table IDs.
  // Publish only after the complete registry walk. Missing evidence stays unknown.
  try {
    var builtins=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
    var blocks=builtins.BLOCK.iterator()
    var owners={}
    var hits=scan.hits.concat(scan.tags)
    for (var j=0;j<hits.length;j++) {
      var key=hits[j].table
      if (!owners[key]) owners[key]={blocks:[],parents:parents[key]||[]}
    }
    while (blocks.hasNext()) {
      var block=blocks.next()
      var table=String(block.getLootTable().location())
      if (owners[table]) owners[table].blocks.push({
        block:String(builtins.BLOCK.getKey(block)),item:String(builtins.ITEM.getKey(block.asItem()))
      })
    }
    Object.keys(owners).forEach(function(key){if(!owners[key].blocks.length)delete owners[key]})
    scan.owners=owners
  } catch(e) {
    scan.ownerError=String(e)
    console.warn('[RG-OWNERS] '+e)
  }
}

// Read the recipe holder independently of its JSON encoder. Test isolated inputs without awarding the result.
function rgCodecEvidence(server, report) {
  var cases = /*RG_CODEC*/[]
  var slotTags = /*RG_SLOT_TAGS*/{}
  var observations = report.codecEvidence = []
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Single = Java.loadClass('net.minecraft.world.item.crafting.SingleRecipeInput')
  var Components = Java.loadClass('net.minecraft.core.component.DataComponents')
  var manager = server.getRecipeManager(), access = server.registryAccess()
  for (var i=0;i<cases.length;i++) {
    var key=cases[i][0], mode=cases[i][2], obs={id:key, type:cases[i][1], mode:mode}
    observations.push(obs)
    try {
      var holder=manager.byKey(RL.parse(key))
      if (!holder.isPresent()) {obs.missing=true;continue}
      var recipe=holder.get().value()
      if (mode==='casting') {rgMaterialCasting(server,recipe,obs);continue}
      if (mode==='energy') {obs.energyRequired=Number(recipe.getEnergyRequired());continue}
      if (mode==='identity') {obs.internalId=String(recipe.getId());continue}
      var stack=recipe.getResultItem(access)
      if (mode==='toast') {
        var input=new Single(Item.of('minecraft:bread'))
        obs.matchesBread=Boolean(recipe.matches(input,server.overworld()))
        stack=recipe.assemble(input,access)
      }
      obs.output=String(stack.id)
      obs.count=Number(stack.getCount())
      obs.empty=Boolean(stack.isEmpty())
      if (mode==='display') obs.customName=Boolean(stack.has(Components.CUSTOM_NAME))
      if (mode==='material') {
        obs.slots=Number(recipe.getIngredients().size())
        obs.parts=Number(recipe.getPartCount())
        var grid=cases[i][3]
        if (!grid.length) continue
        var Input=Java.loadClass('net.minecraft.world.item.crafting.CraftingInput')
        var List=Java.loadClass('java.util.ArrayList')
        var materialItem=grid[0][0]
        var fake=['modernfoundry:fake_ingot','modernfoundry:fake_storage_block']
        var variants=[null], trials=obs.trials=[], Parts=null
        for (var y=0;y<grid.length;y++) for (var x=0;x<grid[y].length;x++) {
          if (fake.indexOf(grid[y][x])!==-1) materialItem=grid[y][x]
        }
        if (fake.indexOf(materialItem)!==-1) {
          var Registry=Java.loadClass('modernmods.modernfoundry.library.materials.MaterialRegistry')
          Parts=Java.loadClass('modernmods.modernfoundry.library.tools.part.IMaterialItem')
          var all=Registry.getInstance().getAllMaterials().iterator(), base=Item.of(materialItem)
          variants=[]
          obs.scannedMaterials=0
          while (all.hasNext()) {
            var mat=all.next().getIdentifier()
            obs.scannedMaterials++
            if (base.getItem().canUseMaterial(mat)) variants.push(mat)
          }
        }
        obs.grid=grid
        for (var v=0;v<variants.length;v++) {
          var items=new List(), test={}
          trials.push(test)
          if (variants[v]) test.material=String(variants[v])
          for (var y=0;y<grid.length;y++) for (var x=0;x<grid[y].length;x++) {
            var name=grid[y][x], part=Item.of(name)
            if (variants[v]&&name===materialItem) {
              part=Parts.withMaterial(part,variants[v])
              test.applied=String(Parts.getMaterialFromStack(part).getId())
            }
            items.add(part)
          }
          var sample=Input.of(grid[0].length,grid.length,items)
          test.matches=Boolean(recipe.matches(sample,server.overworld()))
          if (!test.matches) {
            test.rejectedSlots=[]
            var ingredients=recipe.getIngredients()
            for (var slot=0;slot<items.size();slot++) {
              var ingredient=ingredients.get(slot)
              if (ingredient.test(items.get(slot))) continue
              test.rejectedSlots.push(slot)
              var tag=(slotTags[key]||{})[String(slot)]
              if (tag) {
                if (!test.tagChecks) test.tagChecks=[]
                var TagKey=Java.loadClass('net.minecraft.tags.TagKey')
                var registries=Java.loadClass('net.minecraft.core.registries.Registries')
                var registry=access.registryOrThrow(registries.ITEM)
                var entries=registry.getTag(TagKey.create(registries.ITEM,RL.parse(tag)))
                // Query holders directly. Constructing every mod item can load client-only code.
                var control=tag.endsWith('s')?tag.slice(0,-1):tag+'s'
                var other=registry.getTag(TagKey.create(registries.ITEM,RL.parse(control)))
                test.tagChecks.push({slot:slot,tag:tag,present:Boolean(entries.isPresent()),
                  members:entries.isPresent()?Number(entries.get().size()):0,control:control,
                  controlMatches:Boolean(other.isPresent()&&other.get().contains(items.get(slot).getItemHolder()))})
              }
            }
          }
          if (test.matches) {
            var winner=manager.getRecipeFor(recipe.getType(),sample,server.overworld())
            if(winner.isPresent()) test.selected=String(winner.get().id())
            var made=recipe.assemble(sample,access)
            test.output=String(made.id)
            test.count=Number(made.getCount())
            if (fake.indexOf(test.output)!==-1) test.resultMaterial=String(Parts.getMaterialFromStack(made).getId())
          }
        }
      }
    } catch(e) {obs.error=String(e)}
  }
}

function rgSources(server, report) {
  var level = server.overworld()
  var List = Java.loadClass('java.util.ArrayList')
  var src = report.special = {drops:{}, grids:[], errors:[]}
  try {
    var mode = Java.loadClass('appeng.api.config.CondenserOutput')
    src.singularity = Number(mode.SINGULARITY.requiredPower)
  } catch(e) { src.errors.push('ae2 '+e) }
  try {
    var Drop = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent')
    var Handler = Java.loadClass('com.maxwell.cyber_ware_port.common.entity.EntitiesItemDropEvents')
    var mobs = ['cyber_zombie','cyber_skeleton','cyber_creeper','cyber_wither_skeleton','cyber_wither']
    for (var m=0;m<mobs.length;m++) {
      var name = 'cyber_ware_port:'+mobs[m]
      var mob = level.createEntity(name)
      var drops = new List()
      var event = new Drop(mob,level.damageSources().generic(),drops,true)
      var seen = src.drops[name] = []
      mob.getRandom().setSeed(12345)
      for (var n=0;n<(mobs[m]==='cyber_wither'?512:4096);n++) {
        Handler.onLivingDrops(event)
        for (var j=0;j<drops.size();j++) {
          var id = String(drops.get(j).getItem().id)
          if (seen.indexOf(id)<0) seen.push(id)
        }
        drops.clear()
      }
      seen.sort()
    }
  } catch(e) { src.errors.push('cyber '+e) }
  try {
    var Input = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput')
    var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
    var patterns = ['s sc cl l','lsllcllcl','l lglgc c','lflc cl l','scslcl']
    var map = {' ':'air',s:'string',c:'iron_ingot',l:'leather',g:'glass_pane',f:'flint'}
    for(var i=0;i<patterns.length;i++){
      if (i===4) {map.s='stick';map.c='oak_planks'}
      var items = new List(), grid = []
      for(var j=0;j<patterns[i].length;j++){
        var item = 'minecraft:'+map[patterns[i].charAt(j)]
        grid.push(item)
        items.add(Item.of(item))
      }
      var input = Input.of(3,grid.length/3,items)
      var match = server.getRecipeManager().getRecipeFor(Type.CRAFTING, input, level)
      src.grids.push({grid:grid, recipe:match.isPresent()?String(match.get().id()):null,
        result:match.isPresent()?String(match.get().value().assemble(input,server.registryAccess()).id):null})
    }
  } catch(e) { src.errors.push('materials '+e) }
}

function rgPaymentMaterials(server, scan) {
  var level=server.overworld(), pos=level.getSharedSpawnPos()
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory')
  var Block=Java.loadClass('net.minecraft.world.level.block.Block')
  var Blocks=Java.loadClass('net.minecraft.world.level.block.Blocks')
  var Input=Java.loadClass('net.minecraft.world.item.crafting.SingleRecipeInput')
  var Type=Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var tool=Item.of('minecraft:iron_pickaxe')
  var materials=scan.materials={}
  function harvest(block, item, n) {
    var state=block.defaultBlockState(), total=0
    if(!tool.isCorrectToolForDrops(state)) throw Error('wrong tool '+block)
    for(var i=0;i<n;i++) {
      var drops=Block.getDrops(state,level,pos,null,Fake.getMinecraft(level),tool).iterator()
      while(drops.hasNext()) {
        var drop=drops.next()
        if(String(drop.id)===item) total+=Number(drop.getCount())
      }
    }
    return total
  }
  materials['minecraft:emerald']={block:'minecraft:deepslate_emerald_ore',samples:128,
    output:harvest(Blocks.DEEPSLATE_EMERALD_ORE,'minecraft:emerald',128)}
  var raw=harvest(Blocks.COPPER_ORE,'minecraft:raw_copper',24)
  var input=new Input(Item.of('minecraft:raw_copper'))
  var recipe=server.getRecipeManager().getRecipeFor(Type.SMELTING,input,level).orElseThrow()
  var result=recipe.value().assemble(input,server.registryAccess())
  materials['minecraft:copper_ingot']={block:'minecraft:copper_ore',samples:24,raw:raw,
    recipe:String(recipe.id()),output:String(result.id)==='minecraft:copper_ingot'?raw*Number(result.getCount()):0}
}

// Observe the pack's real LevelEvents.tick handler, not a copy of its mapping.
var rgWaterDone = false, rgCells = [], rgWaterSamples = [], rgWaterErrors = [], rgWashMode = __WASH_MODE__
function rgWaterStart(level, mapping) {
  var Drop = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks')
  // Keep the isolated cells inside a single forced chunk, even near a chunk border.
  var spawn = level.getSharedSpawnPos()
  var origin = spawn.offset(8 - (spawn.getX() & 15), 15, 8 - (spawn.getZ() & 15))
  level.setChunkForced(origin.getX() >> 4, origin.getZ() >> 4, true)
  var ids = Object.keys(mapping).concat(['minecraft:stick'])
  for (var i = 0; i < ids.length; i++) {
    for (var j = 0; j < 3; j++) {
      var pos = origin.offset((i % 5)*3-6, Math.floor(i/5)*3, j*4-4)
      var wet = j !== 2, count = j === 0 ? 1 : 7
      var state = (wet ? Blocks.WATER : Blocks.AIR).defaultBlockState()
      ;[pos.above(),pos.below(),pos.north(),pos.south(),pos.east(),pos.west()].forEach(function(p){
        rgCells.push({pos:p, old:level.getBlockState(p)})
        level.setBlock(p, Blocks.GLASS.defaultBlockState(), 2)
      })
      var old = level.getBlockState(pos)
      level.setBlock(pos, state, 2)
      var item = new Drop(level,pos.getX()+0.5,pos.getY()+0.25,pos.getZ()+0.5,Item.of(ids[i],count),0,0,0)
      item.setNoGravity(true)
      if (!level.addFreshEntity(item)) throw Error('cannot spawn '+ids[i])
      rgWaterSamples.push({pos:pos, old:old, entity:item, state:state, input:ids[i], count:count, wet:wet})
    }
  }
}
function rgWaterFinish(level, report) {
  report.water = []
  rgWaterSamples.forEach(function(s) {
    var entity=s.entity, stack=entity.getItem()
    report.water.push({input:s.input,count:s.count,wet:s.wet,inWater:entity.isInWater(),
      alive:entity.isAlive(),reason:String(entity.getRemovalReason()),age:entity.tickCount,output:String(stack.id),remaining:stack.getCount(),
      unchanged:String(level.getBlockState(s.pos))===String(s.state)})
    entity.discard()
    level.setBlock(s.pos,s.old,2)
  })
  rgCells.forEach(function(c){level.setBlock(c.pos,c.old,2)})
}
var rgWashMap = __WASHING__
ServerEvents.tick(function (event) {
  rgProbeTicks++
  if (rgWashMode === 'water' && rgProbeTicks === 30) {
    try { rgWaterStart(event.server.overworld(), rgWashMap) } catch(e) {rgWaterErrors.push('water start '+e+' '+e.stack)}
  }
  if (rgWashMode === 'water') {
    if (rgProbeTicks < 100 || rgProbeTicks > 500 || rgProbeTicks % 10 !== 0 || rgWaterDone) return
    // A loaded chunk may still be waiting for entity ticks. Never wait for a desired output.
    var pending = rgWaterSamples.some(function(s){return s.entity.isAlive() && s.entity.tickCount < 20})
    if (pending && rgProbeTicks < 500) return
    if (pending) rgWaterErrors.push('water control entities did not tick in time')
    rgWaterDone = true
  } else if (rgProbeTicks !== 20) return
  var report = {clicks:[], crafts:[], errors:rgWaterErrors, washing:rgWashMap,
    scanPlan:/*RG_SCAN_PLAN*/null,
    targets:[],
    loot:{checked:0, diamondEntries:0, failed:[], hits:[], tags:[]}}
  var server = event.server
  try { if (rgWashMode === 'water') rgWaterFinish(server.overworld(),report)
        else rgClick(server.overworld(),report) } catch (e) { report.errors.push('click '+e+' '+e.stack) }
  try { rgCraft(server,server.overworld(),report) } catch (e) { report.errors.push('craft '+e+' '+e.stack) }
  var conflictTargets = /*RG_TARGETS*/[]
  for (var t=0;t<conflictTargets.length;t++) {
    if (report.targets.indexOf(conflictTargets[t])<0) report.targets.push(conflictTargets[t])
  }
  try { rgFactoryUpgrades(server.overworld(),report) } catch(e) {report.factoryUpgradeError=String(e)}
  try { rgElectrodePress(server.overworld(),report) } catch(e) {report.electrodePressError=String(e)}
  try { rgPortClicks(server.overworld(),report) } catch(e) {report.portError=String(e)}
  try { rgLoot(server,report) } catch (e) { report.errors.push('loot '+e+' '+e.stack) }
  rgSources(server,report)
  rgLtxi(server,report)
  rgConflicts(server,report)
  try { rgTrades(server,report) } catch(e) {report.tradeError=String(e)+' '+e.stack}
  if (report.trades && report.trades.complete) {
    try { rgPaymentMaterials(server,report.trades) } catch(e) {report.trades.materialError=String(e)}
    try {
      var plans=[]
      var lastSteps=[['immersiveengineering:ingot_steel','minecraft:emerald'],
        ['minecraft:emerald','immersiveengineering:component_steel']]
      for(var i=0;i<lastSteps.length;i++) plans.push({
        merchant:'immersiveengineering:machinist',variant:'minecraft:desert',samples:128,
        currency:'minecraft:emerald',
        steps:[['minecraft:emerald','immersiveengineering:hammer'],
          ['minecraft:copper_ingot','minecraft:emerald'],lastSteps[i]],
        targets:{'immersiveengineering:basic_engineering':5,'immersiveengineering:light_engineering':5,
          'immersiveengineering:heavy_engineering':5,'immersiveengineering:conveyor_basic':4}
      })
      rgTradeTrials(server,report.trades,plans)
    } catch(e) {report.trades.trialError=String(e)+' '+e.stack}
  }
  var machineCases=/*RG_FIRST_MACHINES*/[]
  report.firstMachines=[]
  for(var mc=0;mc<machineCases.length;mc++) {
    var witness=machineCases[mc], observation={sample:witness,matches:[]}
    report.firstMachines.push(observation)
    try {rgMBDSearch(server.getRecipeManager(),witness,observation,server.overworld())}
    catch(e) {observation.error=String(e)}
  }
  try {rgStructureItems(server,report)} catch(e) {report.structureScan.error=String(e)}
  try {rgWorldBindings(server,report.structureScan)} catch(e) {report.structureScan.worldError=String(e)}
  rgCodecEvidence(server, report)
  report.errors = report.errors.concat(report.special.errors)
  console.info('[RG-LTXI] ' + JSON.stringify(report.ltxi))
  console.info('[RG-PROBE] water='+(report.water||[]).length+' clicks='+report.clicks.length+' crafts='+report.crafts.length+' loot='+report.loot.checked+' errors='+JSON.stringify(report.errors))
  JsonIO.write('kubejs/exported/interaction_probe.json', report)
})

// Scan the effective resource pack, including fixed inventory stacks in block entities.
function rgStructureItems(server, report) {
  var scan=report.structureScan={checked:0,failed:[],hits:[],targets:report.targets.slice(),containers:{}}
  var Nbt=Java.loadClass('net.minecraft.nbt.NbtIo')
  var Limit=Java.loadClass('net.minecraft.nbt.NbtAccounter')
  var entries=server.getResourceManager().listResources('structure',function(id){
    return String(id.getPath()).endsWith('.nbt')
  }).entrySet().iterator()
  var targets={}
  for(var i=0;i<scan.targets.length;i++) targets[scan.targets[i]]=true
  var other={version:1,templates:[],block:{},inventory:{}}
  function hit(item,kind,id) {
    if(targets[item]) scan.hits.push({item:item,kind:kind,template:id})
    else {
      if (!other[kind][item]) other[kind][item]=[]
      other[kind][item].push(other.templates.length-1)
    }
  }
  function palette(list,used,id) {
    for(var i=0;i<list.size();i++) if(used[i]) hit(String(list.getCompound(i).getString('Name')),'block',id)
  }
  function validState(root,block,name) {
    var state=block.getInt('state'), palettes=root.getList('palettes',9)
    if (!palettes.size()) return String(root.getList('palette',10).getCompound(state).getString('Name'))===name
    for (var p=0;p<palettes.size();p++)
      if (String(palettes.getList(p).getCompound(state).getString('Name'))!==name) return false
    return true
  }
  function position(block,dy) {
    var pos=block.getList('pos',3)
    return pos.getInt(0)+','+(Number(pos.getInt(1))+dy)+','+pos.getInt(2)
  }
  function container(template,box) {
    if (!scan.containers[template]) scan.containers[template]=[]
    scan.containers[template].push(box)
  }
  while(entries.hasNext()) {
    var entry=entries.next(), id=String(entry.getKey())
    other.templates.push(id)
    try {
      var stream=entry.getValue().open(), root=null
      try {root=Nbt['readCompressed(java.io.InputStream,net.minecraft.nbt.NbtAccounter)'](stream,Limit.create(33554432))} finally {stream.close()}
      var blocks=root.getList('blocks',10), used={}
      var template=id.replace(':structure/',':').slice(0,-4)
      var ship=template.indexOf('minecraft:shipwreck/')===0, markers={}, chests={}
      for(var b=0;b<blocks.size();b++) {
        var block=blocks.getCompound(b)
        used[block.getInt('state')]=true
        if(!block.contains('nbt')) continue
        var nbt=block.getCompound('nbt'), items=nbt.getList('Items',10)
        if (nbt.contains('LootTable')) {
          var box={block:String(nbt.getString('id')),table:String(nbt.getString('LootTable'))}
          if (nbt.getAllKeys().size()!==2 || !validState(root,block,box.block)) box.restricted=true
          container(template,box)
        } else if (ship && String(nbt.getString('id'))==='minecraft:structure_block' &&
                   String(nbt.getString('mode'))==='DATA' && validState(root,block,'minecraft:structure_block')) {
          var marker=String(nbt.getString('metadata'))
          if (/^(map|supply|treasure)_chest$/.test(marker)) markers[position(block,-1)]=marker
        } else if (ship && String(nbt.getString('id'))==='minecraft:chest' && !items.size() &&
                   nbt.getAllKeys().size()===(nbt.contains('Items')?2:1) && validState(root,block,'minecraft:chest')) {
          chests[position(block,0)]=true
        }
        for(var j=0;j<items.size();j++) hit(String(items.getCompound(j).getString('id')),'inventory',id)
      }
      if (ship) Object.keys(markers).forEach(function(pos){
        if (chests[pos]) container(template,{block:'minecraft:chest',marker:markers[pos],
          table:'minecraft:chests/shipwreck_'+markers[pos].replace('_chest','')})
      })
      var palettes=root.getList('palettes',9)
      if(palettes.size()) {
        for(var n=0;n<palettes.size();n++) palette(palettes.getList(n),used,id)
      } else palette(root.getList('palette',10),used,id)
      scan.checked++
    } catch(e) {
      if(!scan.failed.length) scan.firstError=String(e)
      scan.failed.push(id)
    }
  }
  other.checked=scan.checked
  scan.index=other
}

// Registry membership is evidence of a loaded placement, not of a generated chunk.
function rgWorldBindings(server,scan) {
  function field(obj,key) {
    return typeof obj[key]==='function' ? obj[key]() : obj[key]
  }
  var Registries=Java.loadClass('net.minecraft.core.registries.Registries')
  var access=server.registryAccess(), sets=access.registryOrThrow(Registries.STRUCTURE_SET)
  var structures=access.registryOrThrow(Registries.STRUCTURE), levels=server.getAllLevels().iterator()
  var biomes={}, bindings={}, active={}, base={}
  while (levels.hasNext()) {
    var level=levels.next(), dimKey=field(level,'dimension')
    var dim=String(typeof dimKey.location==='function'?dimKey.location():dimKey)
    if (dim.indexOf('minecraft:')===0) base[dim]=[]
    var possible=field(level.getChunkSource().getGenerator().getBiomeSource(),'possibleBiomes').iterator()
    while (possible.hasNext()) {
      var biome=String(possible.next().unwrapKey().get().location())
      if (!biomes[biome]) biomes[biome]=[]
      biomes[biome].push(dim)
      if (base[dim]) base[dim].push(biome)
    }
  }
  var it=sets.keySet().iterator()
  while (it.hasNext()) {
    var key=it.next(), entries=field(sets.get(key),'structures').iterator()
    while(entries.hasNext()) {
      var entry=entries.next()
      if(field(entry,'weight')<=0) continue
      var id=String(field(entry,'structure').unwrapKey().get().location())
      if(!active[id]) active[id]=[]
      active[id].push(String(key))
    }
  }
  var keys=structures.keySet().iterator()
  while(keys.hasNext()) {
    var name=keys.next(), rid=String(name)
    if(!active[rid]) continue
    var allowed=field(structures.get(name),'biomes').iterator(), found={}
    while(allowed.hasNext()) {
      var b=String(allowed.next().unwrapKey().get().location()), dims=biomes[b]||[]
      for (var n=0;n<dims.length;n++) found[dims[n]]=true
    }
    bindings[rid]={sets:active[rid].sort(),dimensions:Object.keys(found).sort()}
  }
  scan.bindings=bindings
  Object.keys(base).forEach(function(key){base[key].sort()})
  scan.baseBiomes=base
}
