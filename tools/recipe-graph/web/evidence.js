// Additional evidence from the same analysis, kept separate from CI verdicts.
function evidenceSections(box,kind){
 const h=data.health||{}
 const jump=(parent,id,title)=>resourceRow(parent,id,{title})
 function section(title,open=false){
  const panel=el('details',box,null,'evidenceSection')
  el('summary',panel,title)
  panel.open=open
  return panel
 }
 if(kind==='world'){
  const probe=data.questReport?.serverProbe
  if(probe?.result){
   const p=section('服务端交互实测',true)
   const result=probe.result
   if(probe.water){
    el('p',p,'丢水洗矿 '+result.cases+' 次 · 等量洗净 '+(result.states.washed||0)+' 次 · 对照通过 '+(probe.water.length-result.cases)+' 次')
    const samples=el('details',p)
    el('summary',samples,'物品实体 · 单件、整组和对照')
    for(const r of probe.water)el('p',samples,(r.wet?'水中':'干地')+' · '+label(r.input)+' × '+r.count+' → '+label(r.output)+' × '+r.remaining,r.state&&r.state!=='washed'?'bad':'')
   }else{
   el('p',p,'水锅右键 '+result.cases+' 次 · 洗净 '+(result.states.washed||0)+' 次 · 取消且无变化 '+(result.states.interrupted||0)+' 次')
   const trials=el('details',p)
   el('summary',trials,'模拟玩家 · 水位与背包')
   for(const r of probe.clicks){
    const inv=r.inventory.map(x=>label(x.item)+' × '+x.count).join('、')
    el('p',trials,label(r.input)+' × 2 · 水位 '+r.level+' · '+(r.canceled?'已取消':'未取消')+' → '+inv)
    el('code',trials,r.after)
   }
   }
   const crafts=el('details',p)
   el('summary',crafts,'高级装配机 · 工作台试配')
   for(const r of probe.crafts){
    const name=x=>x==='minecraft:air'?'空槽':label(x)
    el('p',crafts,name(r.circuit)+' + '+name(r.sensor)+' → '+(r.result?label(r.result):'未匹配'))
   }
   el('p',p,'核对 '+probe.targets.length+' 种物品 · 战利品表 '+probe.loot.checked+' 张 · 直接及标签命中 '+(probe.loot.hits.length+result.tagHits.length)+' · 任务奖励命中 '+result.rewards.length)
  }
  if(h.extensions?.length){
   const mods=section('已加载模组扩展 · '+h.extensions.length)
   el('p',mods,h.extensions.join(' · '))
   const ltx=data.mining.extensions?.ltxi
   if(ltx?.skip)el('p',mods,ltx.skip,'bad')
   for(const [item,observations] of Object.entries(h.evidence?.observations||{})){
    for(const e of observations)jump(mods,item,label(item)+' · '+label(e.machine||'@dim/'+e.dimension)+' · '+e.reason)
   }
   for(const [machine,gap] of Object.entries(h.evidence?.removedMachines||{})){
    jump(mods,machine,label(machine)+' · 合成移除 · 仅此设备加工的未解锁产物 '+Object.keys(gap.dependentOutputs).length)
   }
   const bees=data.mining.extensions?.forestry
   if(bees?.skip)el('p',mods,bees.skip,'bad')
   if(bees?.stock)el('p',mods,'林业 · 蜂种 '+bees.stock.length+' · 杂交路线 '+(bees.counts['recipe_graph:bee_mutation']||0)+' · 养殖路线 '+(bees.counts['recipe_graph:apiary']||0)+' · 条件未解析 '+(bees.skipped.conditionalOrUnsupported||0)+' · 缺少亲本 '+bees.missingParents)
  }
  const src=h.specialSources
  if(src?.origin){
   const panel=section('特殊来源 · '+src.origin)
   if(src.unavailable)el('p',panel,'缺少有效实测记录','bad')
   for(const [mob,n] of Object.entries(src.drops))el('p',panel,label(mob)+' · 事件采样发现 '+n+' 种掉落 · 继承 '+label(src.parents[mob])+' 的生成维度')
   if(src.bossDrops?.length)el('p',panel,'改造凋灵 · 召唤后可能掉落 '+src.bossDrops.length+' 种物品')
   for(const [id,tags] of Object.entries(src.emptyTags||{})){
    const item=R[id]?.[2]?.[0]
    if(item)jump(panel,item,label(item)+' · 空标签 '+tags.map(t=>'#'+t).join('、'))
   }
   if(src.singularity)jump(panel,'ae2:singularity','奇点 · 聚合阈值 '+src.singularity)
   el('p',panel,'匠魂试配成功 '+src.crafts.length+' 组，未匹配 '+src.unmatched.length+' 组')
   for(const id of src.crafts)jump(panel,R[id][2][0],label(R[id][2][0]))
  }
  const events=h.interactions
  if(events?.registrations?.length){
   const probes=section('KubeJS 方块交互 · '+events.registrations.length)
   for(const stop of events.exits||[]){
    const d=el('details',probes)
    el('summary',d,'水锅交互中断 · '+stop.inputs.length+' 种输入','bad')
    el('p',d,stop.file+' · event.cancel() 先于消耗和发放，未计入可达路线。')
    for(const item of stop.inputs)jump(d,item,label(item))
   }
   for(const entry of events.registrations){
    el('p',probes,entry.event+' · '+entry.status)
    el('code',probes,entry.file+(entry.block?' · '+entry.block:''))
   }
  }
 }else if(kind==='trial'){
  for(const result of data.questReport?.startupSearch||[]){
   const panel=section('自动启动搜索 · '+label(result.target)+' · '+(result.pool==='machines'?'仅设备':'全部物品'),true)
   if(result.skipped){el('p',panel,result.skipped);continue}
   el('p',panel,'循环组内 '+result.candidates.length+' 个候选 · 已试算 '+result.tested+' 组 · '+(result.minimum?'最少 '+result.minimum+' 项，找到 '+result.count+' 组':'深度 '+result.depth+' 内未命中'))
   if(result.truncated)el('p',panel,'达到预算，尚未穷举。','bad')
   if(!result.plans.length)continue
   el('p',panel,'假设能取得首件，按宽松图计算。仅前 '+result.examples.length+' 组显示额外解锁数量。')
   const toggle=el('label',panel)
   const only=el('input',toggle);only.type='checkbox';only.style.width='auto'
   el('span',toggle,' 仅看再制前置全部满足 · '+result.missingRebuild.filter(xs=>!xs.length).length+' 组')
   const filter=el('input',panel);filter.placeholder='筛选设备、物品名或 ID';filter.setAttribute('aria-label',filter.placeholder)
   const list=el('div',panel)
   function drawPlans(){
    list.replaceChildren()
    const term=filter.value.toLowerCase().trim()
    const rows=result.plans.map((ids,i)=>({ids,i})).filter(r=>(!only.checked||!result.missingRebuild[r.i].length)&&r.ids.some(x=>(label(x)+' '+x).toLowerCase().includes(term)))
    el('p',list,'匹配 '+rows.length+' / 已保存 '+result.plans.length+' 组')
    let shown=0
    function more(){
     for(const {ids,i} of rows.slice(shown,shown+8)){
      const d=el('details',list),example=result.examples[i]
      el('summary',d,ids.map(label).join('、'))
      if(example)el('p',d,'另解锁 '+example.gain+' 项 · '+example.via)
      for(const x of ids)jump(d,x,label(x)+(result.missingRebuild[i].includes(x)?' · 仍缺再制条件':' · 再制前置满足'))
     }
     shown+=8
     if(shown<rows.length){const b=btn(list,'加载更多组合',()=>{b.remove();more()},'entry')}
    }
    more()
   }
   only.onchange=filter.oninput=drawPlans;drawPlans()
  }
  if(h.jointTrials?.length){
   const panel=section('联合试算 · '+h.jointTrials.length,true)
   el('p',panel,'额外解锁不含补入项。再制只核对配方前置，不计算数量和持续供应。')
   const names=xs=>xs.map(label).join('、')
   for(const trial of h.jointTrials){
    const d=el('details',panel)
    el('summary',d,names(trial.candidates)+' → '+label(trial.target))
    if(trial.skipped){el('p',d,trial.skipped);continue}
    el('p',d,trial.cases[0].reached?'原图已可达':trial.minimal.length?'最小组合 · '+trial.minimal.map(names).join(' 或 '):'所有组合均未解锁目标')
    for(const c of trial.cases){
     const row=el('details',d)
     el('summary',row,(names(c.seeds)||'原图')+' · '+(c.reached?'可达':'不可达')+' · +'+c.gain)
     if(c.via)el('code',row,c.via)
     if(c.unlocked.length)el('p',row,'解锁主线目标 · '+names(c.unlocked))
     for(const x of c.seeds){
      jump(row,x,label(x)+' · '+(c.independent.includes(x)?'无需补入':c.rebuild[x].length?'再制前置已满足':'仍缺再制条件'))
      for(const rid of c.rebuild[x])el('code',row,rid)
      for(const gap of c.gaps[x]||[]){
       el('code',row,gap.recipe)
       el('p',row,'缺少 '+gap.missing.map(xs=>xs.map(label).join(' 或 ')||'未解析槽位').join('、'))
      }
     }
    }
   }
  }
  const trials=section('单独补入一种资源 · '+(h.trials||[]).length,true)
  el('p',trials,'按新增可达节点数排序，排除补入项本身。仅模拟可用性，不计库存和消耗。')
  for(const t of h.trials||[]){
   jump(trials,t.item,label(t.item)+'　+'+t.gain+(t.rebuild.length?' · 可再制':' · 仍缺合成条件'))
   if(t.targets.length)el('p',trials,'解锁 '+t.targets.map(label).join('、'))
  }
 }else if(kind==='coverage'){
  const unknown=section('来源未确认的流体与化学品 · '+(h.unknownFluids||[]).length)
  for(const id of h.unknownFluids||[])jump(unknown,id,label(id))
  const zero=h.zeroInputDecisions
  if(zero){
   const group=section('无原料配方 · '+Object.keys(zero.recipes).length)
   const reasons=new Map()
   for(const [rid,row] of Object.entries(zero.recipes)){
    if(!reasons.has(row.reason))reasons.set(row.reason,[])
    reasons.get(row.reason).push(rid)
   }
   el('p',group,'待核对 '+(zero.counts.blocked||0)+' · 需完整结构 '+(zero.counts.structure||0)+' · 明确放行 '+(zero.counts.explicit||0))
   for(const [reason,ids] of reasons){
    const d=el('details',group)
    el('summary',d,reason+' · '+ids.length)
    for(const rid of ids){
     const out=R[rid]?.[2]?.[0]
     if(out)resourceRow(d,out,{rid,caption:rid})
    }
   }
  }
  if(h.solidifier)el('p',box,'基础固化机 · '+h.solidifier)
 }
}
function firstEvidence(d,check){
 const jump=(parent,id,title)=>resourceRow(parent,id,{title})
 for(const r of check.removed||[])el('p',d,'已移除 '+r.recipe+' · '+r.file+'，不假设为天然来源。')
 for(const example of check.trial?.examples||[])resourceRow(d,example.item,{rid:example.recipe,caption:'补入后解锁'})
 const records=check.sources.filter(r=>!check.containers?.some(c=>c.recipe===r.recipe))
 function source(p,r){
  if(r.blockedReason)el('p',p,r.blockedReason,'bad')
  const slot=s=>(s.machine?'机器 ':s.tool?'工具 ':'')+(s.choices.length>3?s.choices.length+' 选一':s.choices.map(label).join(' 或 ')||'无候选')
  el('p',p,(r.inactive?'未启用 · ':'')+label(r.type)+' · '+(r.missing.map(slot).join('、')||'槽位已满足'))
  el('code',p,r.recipe)
  if(r.origin)el('code',p,r.origin+(r.literalLines.length?' · 引用行 '+r.literalLines.join('、'):''))
  if(r.world)rawEvidence(p,r.world,'生成与采集条件')
 }
 if(records.length>3)fold(d,`配方与生成记录 · ${records.length} 条`,p=>pageList(p,records,r=>source(p,r),6))
 else for(const r of records)source(d,r)
 if(check.placement)el('p',d,`生成位置 ${check.placement.locations.length} · 配置与模板引用 ${check.placement.references.length}`)
 const scan=check.structureScan
 if(scan){
  el('p',d,`服务端结构 ${scan.checked} · 失败 ${scan.failed} · 方块与固定物品命中 ${scan.hits.length}`+(scan.error||!scan.checked?' · 扫描不完整':''))
  if(scan.hits.length)fold(d,'查看命中模板 · '+scan.hits.length,p=>pageList(p,scan.hits,h=>el('code',p,h.template+' · '+(h.kind==='block'?'方块':'固定物品'))))
 }
 if(check.confirmedSelfDrops)el('p',d,`战利品命中 ${check.loot.length} 条，其中已核实方块自身掉落 ${check.confirmedSelfDrops} 条，需先找到方块。`)
 else if(check.selfDrops)el('p',d,`有 ${check.selfDrops} 条同名方块掉落表，尚未核实独占归属。`)
 for(const trial of check.upgradeTrials||[]){
  el('p',d,'原地升级与采回 · '+(trial.recipe?'已入图':trial.excluded||'仅供参考')+' · '+trial.inputs.map(label).join(' + '))
  for(const x of trial.missing)jump(d,x,'图中尚缺 · '+label(x))
 }
 for(const trial of check.machineTrials||[]){
  const s=trial.sample, t=el('details',d)
  el('summary',t,label(s.block)+' · '+({PRODUCED:'产出目标',NO_START:'样本未启动',UNVERIFIED:'待核实'})[trial.status])
  el('p',t,s.materials.map((x,i)=>label(x)+' × '+s.amounts[i]).join('、'))
  if(trial.controlError)el('p',t,trial.controlError,'bad')
  else if(trial.withoutChemical&&trial.status==='PRODUCED')el('p',t,`加工 ${trial.execution.ticks} 刻，化学品耗尽，空罐对照未启动。`)
  el('code',t,trial.error||trial.executionError||(trial.status==='NO_START'?'样本配方 · '+s.template:trial.execution?.id||s.template))
 }
 for(const c of check.crafts)el('p',d,label(c.chip)+' · '+(c.omit?'去掉 '+label(c.omit):c.chip==='minecraft:air'?'电路槽为空':'完整输入')+' → '+(c.result?label(c.result)+(c.count?' × '+c.count:''):'未匹配'))
}
