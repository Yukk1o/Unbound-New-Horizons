// Observe registered offers on temporary merchants, without spawning them or trading.
function rgTrades(server, report) {
  var scan=report.trades={listings:0, samples:0, empty:0, maps:0, failed:0, errors:[], offers:[], pools:{}}
  var level=server.overworld()
  var Trades=Java.loadClass('net.minecraft.world.entity.npc.VillagerTrades')
  var Maps=Java.loadClass('net.minecraft.world.entity.npc.VillagerTrades$TreasureMapForEmeralds')
  var Registry=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var Flags=Java.loadClass('net.minecraft.world.flag.FeatureFlags')
  var Random=Java.loadClass('net.minecraft.util.RandomSource')
  var Lists=Java.loadClass('com.google.common.collect.Lists')
  scan.experimental=level.enabledFeatures().contains(Flags.TRADE_REBALANCE)
  var variants=[], types=Registry.VILLAGER_TYPE.iterator()
  while(types.hasNext()) variants.push(types.next())
  var seen={}
  scan.stations={}
  scan.accessErrors=[]
  try {
    var Rules=Java.loadClass('net.minecraft.world.level.GameRules')
    scan.mobSpawning=level.getGameRules().getBoolean(Rules.RULE_DOMOBSPAWNING)
    scan.traderSpawning=level.getGameRules().getBoolean(Rules.RULE_DO_TRADER_SPAWNING)
    var Data=Java.loadClass('net.minecraft.world.entity.npc.VillagerData')
    scan.thresholds=[0]
    for (var n=1;n<5;n++) scan.thresholds.push(Number(Data.getMaxXpPerLevel(n)))
  } catch(e) { scan.accessErrors.push(String(e)) }
  function stations(name, prof) {
    var sites=Registry.POINT_OF_INTEREST_TYPE.holders().iterator(), blocks=[]
    while(sites.hasNext()) {
      var site=sites.next()
      if (!prof.heldJobSite().test(site)) continue
      var states=site.value().matchingStates().iterator()
      while(states.hasNext()) {
        var block=String(Registry.BLOCK.getKey(states.next().getBlock()))
        if(blocks.indexOf(block)<0) blocks.push(block)
      }
    }
    scan.stations[name]=blocks.sort()
  }
  function stack(s) { return [String(s.id),Number(s.getCount())] }
  function sample(name, tier, listings, prof) {
    var merchant=level.createEntity(prof?'minecraft:villager':'minecraft:wandering_trader')
    // Rhino wraps the map value as Object. This overload takes a typed array
    // after its first element, so the null prefix is skipped below.
    var rows=Lists.asList(null,listings)
    scan.pools[name]=(scan.pools[name]||0)+rows.size()-1
    for (var i=1;i<rows.size();i++) {
      scan.listings++
      // Avoid triggering structure searches and writing map data in the test world.
      if (rows.get(i) instanceof Maps) { scan.maps++; continue }
      for (var j=0;j<(prof?variants.length:3);j++) {
        try {
          var variant=null
          if (prof) {
            variant=String(Registry.VILLAGER_TYPE.getKey(variants[j]))
            merchant.setVillagerData(merchant.getVillagerData().setProfession(prof).setLevel(tier).setType(variants[j]))
          }
          var seed=18791+j*7919+i
          merchant.getRandom().setSeed(seed)
          var offer=rows.get(i).getOffer(merchant,Random.create(seed))
          scan.samples++
          if (!offer) {scan.empty++; continue}
          var costs=[stack(offer.getBaseCostA())]
          var second=offer.getCostB()
          if (!second.isEmpty()) costs.push(stack(second))
          var row={merchant:name,tier:tier,costs:costs,result:stack(offer.getResult()),
            xp:Number(offer.getXp()),uses:Number(offer.getMaxUses())}
          var key=JSON.stringify(row)
          if (!seen[key]) {
            seen[key]=row
            row.variants=[]
            scan.offers.push(row)
          }
          if (variant && seen[key].variants.indexOf(variant)<0) seen[key].variants.push(variant)
        } catch(e) {
          scan.failed++
          if (scan.errors.length<8) scan.errors.push(name+'/'+tier+'/'+i+' '+e)
        }
      }
    }
  }
  function pools(name, levels, prof) {
    var entries=levels.int2ObjectEntrySet().iterator()
    while(entries.hasNext()) {
      var entry=entries.next()
      sample(name,Number(entry.getIntKey()),entry.getValue(),prof)
    }
  }
  var professions=Registry.VILLAGER_PROFESSION.iterator()
  while(professions.hasNext()) {
    var prof=professions.next()
    var name=String(Registry.VILLAGER_PROFESSION.getKey(prof))
    try { stations(name,prof) } catch(e) {scan.accessErrors.push(name+' '+e)}
    var levels=scan.experimental?Trades.EXPERIMENTAL_TRADES[name]:null
    if (!levels) levels=Trades.TRADES[name]
    if (levels) pools(name,levels,prof)
  }
  var trader='minecraft:wandering_trader'
  if (scan.experimental) {
    var pairs=Trades.EXPERIMENTAL_WANDERING_TRADER_TRADES.iterator(), tier=0
    while(pairs.hasNext()) sample(trader,++tier,pairs.next().getLeft(),null)
  } else pools(trader,Trades.WANDERING_TRADER_TRADES,null)
  scan.complete=true
}

// Disposable merchants only. Exercise the normal offer debit, XP and level timers.
function rgTradeTrials(server, scan, plans) {
  var R=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  var Id=Java.loadClass('net.minecraft.resources.ResourceLocation')
  var world=server.overworld(), pos=world.getSharedSpawnPos()
  scan.trials=[]
  function find(v, cost, result) {
    var it=v.getOffers().iterator()
    while(it.hasNext()) {
      var o=it.next()
      if (String(o.getCostA().id)===cost && String(o.getResult().id)===result && o.getCostB().isEmpty()) return o
    }
    return null
  }
  function buy(v,o) {
    var cost=[String(o.getCostA().id),Number(o.getCostA().getCount())]
    var a=Item.of(cost[0],cost[1]).copy(), b=o.getCostB().copy(), result=o.assemble()
    if(o.isOutOfStock()||!o.take(a,b)||!a.isEmpty()||!b.isEmpty()) throw Error('payment rejected')
    v.notifyTrade(o)
    return {cost:cost,result:[String(result.id),Number(result.getCount())],xp:Number(v.getVillagerXp())}
  }
  function run(plan,trial,seed) {
    var v=world.createEntity('minecraft:villager')
    v.setPos(pos.getX()+0.5,pos.getY()+3,pos.getZ()+0.5)
    v.setNoGravity(true)
    v.setVillagerData(v.getVillagerData().setProfession(R.VILLAGER_PROFESSION.get(Id.parse(plan.merchant)))
      .setType(R.VILLAGER_TYPE.get(Id.parse(plan.variant))).setLevel(1))
    v.getRandom().setSeed(seed)
    var payments=[], stages=[]
    for(var i=0;i<plan.steps.length;i++) {
      var match=find(v,plan.steps[i][0],plan.steps[i][1])
      if(!match) break
      while(v.getVillagerXp()<scan.thresholds[i+1]&&!match.isOutOfStock()) payments.push(buy(v,match))
      if(v.getVillagerXp()<scan.thresholds[i+1]) break
      for(var tick=0;tick<60 && v.getVillagerData().getLevel()===i+1;tick++) v.tick()
      if(v.getVillagerData().getLevel()!==i+2) throw Error('level timer '+i+' xp='+v.getVillagerXp())
      stages.push(payments.length)
      trial.reached[i]++
    }
    var hits=[], receipts=[]
    for(var key in plan.targets) {
      if(find(v,plan.currency,key)) {
        trial.targets[key].matches++
        hits.push(key)
      }
    }
    var bundle=hits.length===Object.keys(plan.targets).length&&!trial.bundle
    for(var h=0;h<hits.length;h++) {
      var key=hits[h], target=trial.targets[key]
      var better=!target.witness||target.witness.stages.length>stages.length
      if(!bundle && (!better||receipts.length)) continue
      var offer=find(v,plan.currency,key)
      var sales=[], amount=0
      while(amount<plan.targets[key]&&!offer.isOutOfStock()) {
        var sale=buy(v,offer)
        sales.push(sale)
        amount+=sale.result[1]
      }
      if(amount<plan.targets[key]) return
      if(better&&!receipts.length) target.witness={seed:seed,stages:stages,payments:payments,sales:sales}
      receipts=receipts.concat(sales)
    }
    if(bundle) trial.bundle={seed:seed,stages:stages,payments:payments,sales:receipts}
    var combo=hits.sort().join('+')||'none'
    trial.combinations[combo]=(trial.combinations[combo]||0)+1
  }
  for(var p=0;p<plans.length;p++) {
    var plan=plans[p]
    var trial={merchant:plan.merchant,variant:plan.variant,steps:plan.steps,tested:0,reached:[],targets:{},combinations:{}}
    scan.trials.push(trial)
    for(var i=0;i<plan.steps.length;i++) trial.reached.push(0)
    for(var key in plan.targets) trial.targets[key]={matches:0}
    try {
      for(var j=0;j<plan.samples;j++) {
        run(plan,trial,9301+j*7919)
        trial.tested++
      }
    } catch(e) {trial.error=String(e)+' '+e.stack}
  }
}
