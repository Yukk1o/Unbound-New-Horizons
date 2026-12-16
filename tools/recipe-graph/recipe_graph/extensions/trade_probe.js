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
          var row={merchant:name,tier:tier,costs:costs,result:stack(offer.getResult())}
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
