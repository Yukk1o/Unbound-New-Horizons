// Chapter coordinates are in FTB units. The local view also shows cross-chapter edges.
const qMap=$('questMap'),qc=$('qCanvas'),qw=$('qWorld'),side=$('qSide')
const qKeys=Object.keys(book),children=new Map(qKeys.map(k=>[k,[]]))
for(const id of qKeys)for(const p of book[id].parents)children.get(p)?.push(id)
const flagged=new Set(qr?.scenarios.flatMap(c=>[...(c.hits.length?[c.rule.quest]:[]),...c.leads.map(l=>l.quest)]))
const chapters=Object.keys(qr?.book.chapters||{}).sort((a,b)=>(qr.book.order?.[a]??0)-(qr.book.order?.[b]??0))
const chapterName=k=>qr.book.chapters[book[k]?.chapter]||'未知章节'
const questItems=q=>q.tasks.map(t=>t.item?label(t.item):t.value||({checkmark:'确认任务',dimension:'维度',biome:'群系'}[t.type]||t.type))
let current,localView=false,historyQ=[],positions=new Map(),qZ=1,qX=0,qY=0,bounds,mini
const audit=qr?.audit
const processRoles={input:'消耗',cast:'保留模具',consumedCast:'消耗模具',catalyst:'保留催化剂'}
const processKeys={fePerTick:'FE/t',temperature:'温度',oreRate:'矿石倍率类型',byproductRates:'副产倍率类型',priority:'优先级',tier:'等级',switchSlots:'交换槽位'}
const processQty=(id,n)=>id.startsWith('fluid:')||id.startsWith('#fluid:')?n+' mB':'×'+n
function processOutputs(r,i){
 return r.process.results[i].map(([x,n])=>label(x)+' '+processQty(x,n)).join(' + ')
}
const kinds={bypass:'疑似绕行',review:'待核对',cycle:'往返增殖',ratio:'倍率差异',conflict:'配方冲突',scenario:'专项检查',ignored:'白名单'}
const storedKey=packKey+'-audit-v1:'+location.pathname
let localRules={},auditPage=null,gateFilter='all'
try{localRules=JSON.parse(localStorage.getItem(storedKey)||'{}')}catch{}
function updateFlags(){
 if(!audit)return
 flagged.clear()
 for(const row of audit.active)if(!localRules[row.id]&&row.quest)flagged.add(row.quest)
 for(const r of audit.ignored)delete localRules[r.id]
 $('qAlerts').textContent='异常检查'
}
updateFlags()
function downloadRules(){
 const blob=new Blob([JSON.stringify([...audit.whitelist,...Object.values(localRules)],null,2)],{type:'application/json'})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download='whitelist.json';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
// Visit dependencies before consumers, including shared branches only once.
const dimensionName=dim=>qr?.dimensions?.[dim]?.name||dim
const requirementName=x=>x.startsWith('@dim/')?dimensionName(x.slice(5)):label(x)
function routeSteps(path,target){
 const seen=new Set(),steps=[]
 function visit(out){
  const step=path[out]
  if(!step||(!step.recipe&&!step.harvest&&!step.dimension&&!step.travel)||seen.has(out))return
  seen.add(out)
  step.inputs.forEach(visit)
  steps.push({out,...step})
 }
 visit(target)
 return steps
}
function renderRoute(body,steps,openRecipe){
 const head=el('div',body,null,'routeHead')
 el('strong',head,'制作路线 · '+steps.length+' 步')
 el('span',head,'用量按单次配方显示')
 const list=el('ol',body,null,'routeSteps')
 for(const {recipe:rid,out,inputs,harvest,dimension,travel,mobs} of steps){
  const li=el('li',list)
  if(harvest||dimension||travel){
   const row=el('div',li,null,'routeStep')
   const title=el('span',row,null,'routeTitle')
   el('strong',title,travel?'进入'+dimensionName(travel):label(out))
   el('span',title,travel?'维度前置':dimension?'生物掉落':'采集假设','routeMethod')
   const detail=travel?inputs.map(requirementName).join(' + '):dimension?dimensionName(dimension)+' · '+mobLabel(mobs[0]):'需要工具 · '+label(inputs[0])
   el('span',row,detail,'routeInputs')
   const notes=dimension&&qr.lootHints?.[mobs[0]]?.[out]
   if(notes)el('span',row,notes.join(' · '),'routeMachine')
   continue
  }
  if(!R[rid]){el('span',li,'缺少配方 '+rid);continue}
  const [type,slots]=R[rid]
  const amounts=new Map(),equipment=inputs.slice(slots.length)
  // prepare() appends required equipment after the original input slots.
  inputs.slice(0,slots.length).forEach((x,i)=>{
   if(slots[i][4]||slots[i][5]){equipment.push(x);return}
   const byInput=data.inputCounts?.[rid]?.[i]
   amounts.set(x,(amounts.get(x)??0)+(byInput?byInput[x]??NaN:slots[i][2]??1))
  })
  const b=btn(li,null,()=>openRecipe(out,rid),'routeStep')
  b.title='查看配方图 · '+rid
  const title=el('span',b,null,'routeTitle')
  el('strong',title,label(out)).title=out
  el('span',title,processName(type)+' ↗','routeMethod')
  const row=el('span',b,null,'routeInputs')
  for(const [x,n] of amounts){
   if(row.childElementCount)el('span',row,'+','routePlus')
   const part=el('span',row,label(x))
   part.title=x
   const unit=slots[inputs.indexOf(x)]?.[3]
   if(!Number.isFinite(n))el('b',part,' · 用量待核实')
   else if(unit||n!==1)el('b',part,unit?' '+n+' '+unit:' × '+n)
  }
  if(equipment.length)el('span',b,'设备或工具 · '+equipment.map(label).join('、'),'routeMachine')
 }
}
function showDropEntries(box,entries){
 for(const entry of entries||[]){
  const amount=entry.min===entry.max?entry.min:entry.min+'–'+entry.max
  el('p',box,'选中该条目时掉落 '+amount+' 件 · 不计抢夺')
  for(const c of entry.conditions){
   const p=c.predicate,src=c.term?.predicate?.source_entity?.type
   if(c.condition==='minecraft:inverted'&&src)el('p',box,'伤害来源不能是 '+mobLabel(src))
   else if(p?.source_entity?.type)el('p',box,'伤害来源 · '+mobLabel(p.source_entity.type))
   else if(p?.type_specific?.size!=null)el('p',box,'实体尺寸 · '+JSON.stringify(p.type_specific.size))
   else if(p?.nbt)el('code',box,'实体数据 · '+p.nbt)
   else el('code',box,JSON.stringify(c))
  }
 }
}
function showInventory(box,inv){
 if(!inv)return
 const status={short:'库存或来源不足',unknown:'用量待核实',conditional:'来源或材料有条件',covered:'样本库存足够'}
 const fmt=values=>Object.entries(values).map(([x,n])=>requirementName(x)+' '+processQty(x,n)).join('、')
 const details=el('details',box)
 el('summary',details,'整项库存试算 · '+status[inv.status])
 if(Object.keys(inv.missing).length)el('p',details,'没有路线 · '+fmt(inv.missing),'qWarn')
 for(const [key,title] of [['shortage','样本还缺'],['external','需另备'],['initial','交易后库存'],['retained','保留设备与工具'],['remaining','按计划完成后余料']]){
  if(Object.keys(inv[key]).length)el('p',details,title+' · '+fmt(inv[key]),key==='shortage'?'qWarn':'')
 }
 for(const [item,d] of Object.entries(inv.drops||{})){
  const source=el('details',details)
  el('summary',source,mobLabel(d.mob)+' · '+label(item)+' · 掉落条件')
  showDropEntries(source,d.entries)
 }
 for(const [item,d] of Object.entries(inv.salvage||{}))el('p',details,'拆取 '+label(d.block)+' × '+d.blocks+' · 每个掉落 '+label(item)+' × '+d.perBlock+'，生成数量待核实')
 for(const d of Object.values(inv.materials||{}))el('p',details,'每批 '+d.cost+' 材料单位 · '+label(d.input)+' '+processQty(d.input,d.perBatch))
 if(inv.unknown.length)el('p',details,'无法核实 · '+inv.unknown.join('、'),'qWarn')
 for(const [rid,n] of Object.entries(inv.batches))el('code',details,n+' 批 · '+rid)
 el('p',details,'按当前路线为全部目标预留材料。缺料时余料按补齐后计算，未知步骤不计入耗材。')
}
function showCoverage(box,c){
 if(!c)return
 el('p',box,`任务要求有来源 ${c.total-c.missing.length-c.uncertain.length} / ${c.total} · 仅核对种类`)
 if(c.missing.length)el('p',box,'未证实 · '+c.missing.map(requirementName).join('、'),'qWarn')
 if(c.uncertain.length)el('p',box,'已有路线待核实 · '+c.uncertain.map(requirementName).join('、'),'qWarn')
 if(c.components.length)el('p',box,'组件待核实 · '+c.components.map(label).join('、'),'qWarn')
 const qty=Object.entries(c.quantities)
 showInventory(box,c.inventory)
 if(qty.length)el('p',box,'需求数量 · '+qty.map(([x,n])=>label(x)+' × '+n).join('、'))
}
function showTrades(head,checks,query,indirect){
 const names={candidate:'可能绕行',partial:'单项可买够',independent:'前置关联未证实',blocked:'条件未满足'}
 el('p',head,'排除目标和直接前置，核对村庄、工作站、升级和付款。实购使用临时村民和模拟付款，未验证世界储量与实际村庄生成。')
 if(audit.stats.tradeComparisons!=null)el('p',head,`交易前后对照 ${audit.stats.tradeComparisons} 组 · 新增后续任务物品或设备路线 ${indirect.length} 条` )
 const price=costs=>costs.map(([id,n])=>label(id)+' × '+n).join(' + ')
 const trials=(audit.stats.tradeTrials||[]).filter(t=>checks.some(r=>r.offer.merchant===t.merchant))
 if(trials.length){
  const box=el('details',head)
  el('summary',box,'同一村民连续交易实测')
  for(const trial of trials){
   el('p',box,trial.merchant+' · '+trial.tested+' 名，逐级到达 '+trial.reached.join(' / ')+' 名')
   if(trial.error)el('p',box,trial.error,'qWarn')
   else if(trial.purchased){
    el('strong',box,'起始库存 · '+price(Object.entries(trial.stock)))
    el('p',box,'无补货实购 · '+price(Object.entries(trial.purchased)))
   }else el('p',box,'该批次未验证整组购买')
  }
  for(const [id,m] of Object.entries(audit.stats.tradeMaterials||{}))el('p',box,'产量取样 · '+label(m.block)+' × '+m.samples+' → '+label(id)+' × '+m.output)
 }
 const select=el('select',head)
 select.setAttribute('aria-label','交易判断')
 select.add(new Option('全部交易 · '+(checks.length+indirect.length),''))
 if(indirect.length)select.add(new Option('间接路线 · '+indirect.length,'indirect'))
 for(const [key,name] of Object.entries(names))select.add(new Option(name+' · '+checks.filter(c=>c.status===key).length,key))
 const input=el('input',head)
 input.placeholder='搜索任务、商人、工作站或物品'
 input.value=query
 const list=el('div',side)
 function render(){
  list.replaceChildren()
  const term=input.value.trim().toLowerCase()
  if(!select.value||select.value==='indirect')for(const r of indirect){
   const items=[r.item,r.station,...r.used,...Object.keys(r.stock)]
   const title=r.quest?questTitle(r.quest):'设备'
   if(![title,questTitle(r.parent),r.merchant,...items,...items.map(label)].join(' ').toLowerCase().includes(term))continue
   const box=el('details',list,null,'auditItem')
   el('code',el('summary',box,label(r.item)+' · 间接路线'),title)
   if(r.quest)btn(box,'定位任务 · '+title,()=>selectQuest(r.quest),'entry')
   btn(box,'排除前置 · '+questTitle(r.parent),()=>selectQuest(r.parent),'entry')
   el('p',box,'排除同一前置，交易前不可达。购入 '+r.used.map(label).join('、')+' 后有路线。实际条件待核实。','qWarn')
   el('p',box,'工作站 · '+label(r.station)+' · '+r.merchant+' · 样本 '+r.seed)
   el('p',box,'起始库存 · '+price(Object.entries(r.stock)))
   el('p',box,'实购 · '+price(Object.entries(r.purchased)))
   showCoverage(box,r.questCoverage)
   box.addEventListener('toggle',()=>{
    if(box.open)renderRoute(box,routeSteps(r.path,r.item),(out,rid)=>{qMap.close();go(out,rid)})
   },{once:true})
  }
  for(const r of checks){
   const o=r.offer, trader=o.merchant==='minecraft:wandering_trader'
   if(select.value&&select.value!==r.status)continue
   const items=[r.item,...(r.stations||[]),...Object.keys(r.costs)]
   if(![questTitle(r.quest),questTitle(r.parent),o.merchant,...items,...items.map(label)].join(' ').toLowerCase().includes(term))continue
   const box=el('details',list,null,'auditItem')
   const title=el('summary',box,label(r.item)+' · '+names[r.status])
   el('code',title,questTitle(r.quest))
   btn(box,'定位任务 · '+questTitle(r.quest),()=>selectQuest(r.quest),'entry')
   btn(box,'排除前置 · '+questTitle(r.parent),()=>selectQuest(r.parent),'entry')
   if(r.referenceGate.length)el('p',box,'常规路线用到 · '+r.referenceGate.map(requirementName).join('、'))
   if(r.alternative)el('code',box,'排除前置后仍有非交易途径 · '+r.alternative)
   if(Object.values(r.path).some(s=>s.dimension||s.recipe?.startsWith('@salvage/')))el('p',box,'投入依赖生物掉落或遗迹拆取，需核实实际条件。','qWarn')
   el('p',box,trader?'流浪商人 · 交易池 '+o.tier:o.merchant+' · 等级 '+o.tier)
   if(r.village)el('code',box,dimensionName(r.village.dimension)+' · '+r.village.structure)
   if(!trader)el('p',box,'工作站 · '+(r.station?label(r.station):r.stations.map(label).join(' / ')||'未知'))
   for(const s of r.leveling)el('p',box,'等级 '+s.level+' · '+price(s.offer.costs)+' → '+label(s.offer.result[0])+'，交易 '+s.times+' 次，累计 '+s.xp+' XP')
   el('strong',box,price(o.costs)+' → '+label(r.item)+' × '+o.result[1])
   el('p',box,'购买一次含升级的毛投入 · '+price(Object.entries(r.costs)))
   if(r.proofs?.length){
    el('strong',box,'任务需求 × '+r.required+' · 同一村民实购')
    for(const proof of r.proofs){
     el('p',box,'买到 '+proof.bought+' 件，抵扣升级所得后需备 '+price(Object.entries(proof.stock)))
     if(proof.missing.length)el('p',box,'未推导出 · '+proof.missing.map(label).join('、'),'qWarn')
    }
   }
   showCoverage(box,r.afterPurchases)
   if(r.issues.length)el('p',box,r.issues.join(' · ')+' '+r.missing.map(label).join('、'),'qWarn')
   for(const item of [r.station,...Object.keys(r.costs)].filter(x=>r.path[x])){
    const detail=el('details',box)
    el('summary',detail,'追溯 · '+label(item))
    const steps=routeSteps(r.path,item)
    if(steps.length)renderRoute(detail,steps,(out,rid)=>{qMap.close();go(out,rid)})
    else el('p',detail,'基础来源')
   }
  }
  if(!list.children.length)el('p',list,'没有匹配的交易')
 }
 input.oninput=select.onchange=render
 render()
}
function showAudit(filter,kind,query=''){
 const rows=[...audit.active,...(audit.review||[]),...audit.ignored].filter(r=>!filter||r.quest===filter)
 const category=r=>r.rule||localRules[r.id]?'ignored':r.reviewReasons?.length?'review':r.kind
 const counts=Object.fromEntries(Object.keys(kinds).map(k=>[k,rows.filter(r=>category(r)===k).length]))
 const trades=(audit.stats.tradeChecks||[]).filter(r=>!filter||r.quest===filter)
 const indirect=(audit.stats.indirectTrades||[]).filter(r=>!filter||r.quest===filter||r.parent===filter)
 kind=kind||Object.keys(kinds).find(k=>counts[k])||'bypass'
 side.replaceChildren();side.scrollTop=0
 auditPage={filter,kind,query}
 btn(side,'← 返回任务详情',showQuest,'entry')
 const head=el('section',side)
 el('h2',head,filter?questTitle(filter):'异常检查')
 if(filter)btn(head,'查看全部任务',()=>showAudit(),'entry')
 else el('p',head,'检查 '+audit.stats.testedEdges+' 条前置 · 跳过 '+audit.stats.skippedEdges+' 条 · 已解析产量 '+audit.coverage.parsed+' / '+audit.coverage.total)
 const tabs=el('div',head,null,'auditTabs')
 if(trades.length+indirect.length)btn(tabs,'交易 '+(trades.length+indirect.length),()=>showAudit(filter,'trade'),kind==='trade'?'active':'')
 for(const [k,text] of Object.entries(kinds)){
  if(filter&&!counts[k]&&kind!==k)continue
  btn(tabs,text+' '+counts[k],()=>showAudit(filter,k),k===kind?'active':'')
 }
 const advice={bypass:'常规路线用到前置物品，排除它后仍能凑齐任务物品种类。未验证数量和实际获取条件。',review:'这些路线证据不足，不标记在任务图上，也不计入严格检查。可按原因筛选。',
 conflict:'共同输入可能匹配两条配方。部分重叠包括材料、摆法、数量或设备条件差异。示例保留空位。默认匹配仅代表本次样本，未验证玩家能否切换。',
 cycle:'按一轮往返的期望值计算，不计燃料、能源及其他副产物。',ratio:'投入按比例归一化，显示单位产出相差至少 '+audit.threshold+' 倍的配方。',scenario:'按专项规则指定的设备和原料推导。',ignored:'本地标记仅影响当前浏览器。导出后替换当前配置的 whitelist 文件，重新检查即可同步到 CI。'}
 if(kind==='trade')return showTrades(head,trades,query,indirect)
 el('p',head,advice[kind])
 const trial=audit.conflictImpact
 if(kind==='conflict'&&trial?.counts){
  const c=trial.counts
  el('p',head,'完全重叠实测 '+(c.CONFIRMED||0)+' · 部分重叠实测 '+(c.PARTIAL||0)+' · 机器输入匹配 '+(c.MATCHED||0)+' · 待核实 '+(c.UNVERIFIED||0))
  const risk=trial.firstSource
  if(risk){
   el('p',head,'首件检查 · 仅统计直接产物，按物品去重，不参与阻断。')
   const trades=risk.tradeCoverage
   if(trades)el('p',head,'交易取样'+(trades.incomplete?'不完整':'')+' · 注册 '+trades.listings+' 条，去重报价 '+trades.offers+' 条，跳过地图 '+trades.maps+' 条，失败 '+trades.failed+' 次。随机报价未穷举。')
   if(risk.error)el('p',head,risk.error,'qWarn')
   for(const [key,title] of [['high','高风险'],['review','待核实'],['retained','试算仍可达']]){
    const box=el('details',head)
    el('summary',box,title+' · '+(risk.counts[key]||0)+' 项')
    for(const [item,entry] of Object.entries(risk.items)){
     if(entry.status!==key)continue
     const link=btn(box,label(item)+' ↗',()=>{qMap.close();go(item)},'entry')
     el('code',link,item)
     for(const offer of entry.evidence?.trades||[]){
      const tier=offer.merchant==='minecraft:wandering_trader'?'交易池 ':'等级 '
      const costs=offer.costs.map(([id,n])=>label(id)+' × '+n).join(' + ')
      el('code',link,offer.merchant+' · '+tier+offer.tier+' · '+costs+' → '+label(item)+' × '+offer.result[1])
     }
     for(const drop of Object.values(entry.evidence?.selfDrops||{}))el('code',link,drop.note)
     if(entry.reasons.length)el('code',link,entry.reasons.join(' · '))
     if(key==='high')el('code',link,'已测生产配方均未选中，未发现独立奖励或战利品来源')
     btn(box,'查看关联冲突',()=>{processFilter.value='';input.value=item;renderRows();list.scrollIntoView()},'entry')
    }
   }
  }
  if(trial.channels){
   const channelBox=el('details',head)
   el('summary',channelBox,'手动、机器与原版合成器')
   for(const [k,title] of [['manual','工作台默认匹配'],['machine','机器加工'],['crafter','原版合成器']]){
    const ch=trial.channels[k]
    el('p',channelBox,title+' · 完全重叠实测 '+(ch.counts.CONFIRMED||0)+' · 输入匹配 '+(ch.counts.MATCHED||0)+' · 待核实 '+(ch.counts.UNVERIFIED||0))
    if(ch.lost)el('p',channelBox,'单独试算失去来源 '+ch.lost.length+' 项')
    if(ch.error)el('p',channelBox,ch.error,'qWarn')
   }
   el('p',channelBox,'各自独立试算，不能相加。原版合成器只验证默认匹配，不代表模组自动化。')
   if(trial.selectors?.length)el('p',channelBox,'检测到切换模组 · '+trial.selectors.join('、'))
  }
  const cold=trial.coldStart
  if(cold?.error)el('p',head,'空仓试算 · '+cold.error,'qWarn')
  if(cold?.lost){
   const box=el('details',head)
   el('summary',box,'机器空仓试算 · 失去来源 '+cold.lost.length+' 项')
   el('p',box,cold.scope+' 仅用于排查首件来源，不计入 CI 阻断。')
   for(const x of cold.lost){
    const entry=btn(box,label(x)+' ↗',()=>{qMap.close();go(x)},'entry')
    for(const note of cold.firstSources?.[x]?.notes||[])el('code',entry,note)
   }
  }
  if(trial.error)el('p',head,trial.error,'qWarn')
  if(trial.lost){
   const impact=el('details',head)
   el('summary',impact,'独立试算 · 失去来源 '+trial.lost.length+' 项')
   el('p',impact,trial.scope)
   el('p',impact,'可达 '+trial.before+' → '+trial.after+' · 任务条件 '+trial.quests.length+' · 机器 '+trial.machines.length+' · 维度 '+trial.dimensions.length)
   el('p',impact,'依赖循环组新增 '+trial.newGroups.length+' · 移出 '+trial.removedGroups.length)
   for(const hit of trial.quests)btn(impact,hit.title||hit.quest,()=>selectQuest(hit.quest),'entry')
   for(const x of trial.lost){
    const b=btn(impact,label(x),()=>{qMap.close();go(x)},'entry')
    el('code',b,(trial.causes[x]||[]).join(' · '))
   }
  }
 }
 let processFilter
 if(kind==='conflict'){
  const coverage=audit.conflicts
  if(coverage)el('p',head,'已解析 '+coverage.parsed+' / '+coverage.total+' 条配方')
  processFilter=el('select',head)
  processFilter.setAttribute('aria-label','按加工类型筛选')
  processFilter.add(new Option('全部加工类型',''))
  for(const domain of [...new Set(rows.filter(r=>category(r)===kind).map(r=>r.domain))].sort()){
   processFilter.add(new Option(domain+' · '+rows.filter(r=>category(r)===kind&&r.domain===domain).length,domain))
  }
  processFilter.onchange=()=>renderRows()
 }
 if(kind==='review'){
  const gate=el('select',head)
  gate.id='gateFilter';gate.setAttribute('aria-label','设备前置覆盖')
  const available=rows.filter(r=>category(r)==='review')
  const known=available.filter(r=>!r.ungatedTypes.length).length
  gate.add(new Option('全部设备条件 · '+available.length,'all'))
  gate.add(new Option('已建模或手工 · '+known,'known'))
  gate.add(new Option('设备待核对 · '+(available.length-known),'unknown'))
  gate.value=filter?'all':gateFilter
  gate.onchange=()=>{gateFilter=gate.value;renderRows()}
 }
 if(kind==='ignored')btn(head,'导出 whitelist.json',downloadRules,'exportRules')
 const input=el('input',head);input.placeholder='筛选任务、物品、配方 ID';input.value=query
 const list=el('div',side)
 function renderRows(){
  list.replaceChildren()
  auditPage.query=input.value
  const term=input.value.trim().toLowerCase()
  const gate=$('gateFilter')?.value||'all'
  const shown=rows.filter(r=>category(r)===kind&&(!processFilter?.value||r.domain===processFilter.value)&&(gate==='all'||(gate==='unknown')===Boolean(r.ungatedTypes?.length))&&[r.id,r.item,...terms(r.item),r.quest,r.parent,r.quest?questTitle(r.quest):'',...r.recipes,...(r.kind==='conflict'?[r.domain,...r.inputs.flatMap(x=>x?[x,...terms(x)]:[]),...(r.process?r.process.results.flat():r.outputs).flatMap(([x])=>[x,...terms(x)])]:[]),...(r.reviewReasons||[]),...(r.sources||[]),r.scenario].join(' ').toLowerCase().includes(term))
  if(!shown.length)el('section',list,'当前筛选没有匹配项')
  for(const r of shown){
   const card=el('details',list,null,'auditItem')
   const top=el('summary',card)
   const badge=r.kind==='conflict'?(r.overlap==='exact'?'完全相同':'部分重叠'):r.factor?'× '+Number(r.factor.toPrecision(5)):r.reviewReasons?.length?'待核对':kinds[r.kind]
   el('span',top,badge,'badge')
   el('b',top,r.process?[0,1].map(i=>processOutputs(r,i)).join(' / '):r.kind==='conflict'?r.outputs.map(([x,n])=>label(x)+' ×'+n).join(' / '):label(r.item))
   el('code',top,r.kind==='conflict'?r.domain:r.quest?questTitle(r.quest):r.item)
   const body=el('div',card)
   if(!['bypass','scenario'].includes(r.kind))el('code',body,r.item+' · '+r.id)
   if(r.quest)btn(body,'定位任务 · '+questTitle(r.quest),()=>selectQuest(r.quest),'entry')
   if(r.kind==='bypass'){
    showCoverage(body,r.questCoverage)
    if(r.reviewReasons?.length)el('p',body,r.reviewReasons.join(' · '),'qWarn')
    btn(body,'前置任务 · '+questTitle(r.parent),()=>selectQuest(r.parent),'entry')
    if(r.referenceGate?.length)el('p',body,'常规路线用到 · '+r.referenceGate.map(requirementName).join('、'))
    const blocked=book[r.parent]?.tasks.flatMap(t=>t.item?[t.item]:t.type==='dimension'?['@dim/'+t.value]:[])||r.blocked
    el('p',body,'排除 · '+blocked.map(x=>x.startsWith('#')?x:requirementName(x)).join('、'))
    if(r.sources.length)el('p',body,'基础来源 · '+r.sources.map(label).join('、'))
    if(r.unproven?.length)el('p',body,'仅在早期任务中出现，未推导出来源 · '+r.unproven.map(label).join('、'),'qWarn')
    if(r.ungatedTypes.length)el('p',body,'未配置机器 '+r.ungatedTypes.join('、'),'qWarn')
    if(r.tagOutput)el('p',body,'标签产物需核对实际物品 ID','qWarn')
   }else if(r.kind==='conflict'){
    if(r.probe){
     const obs=r.probe
     if(obs.status==='UNVERIFIED')el('p',body,'待核实 · '+obs.reason,'qWarn')
     else if(obs.status==='MATCHED'){
      el('p',body,'服务端输入匹配 '+obs.matches.length+' 条 · '+obs.reason)
      el('code',body,obs.first)
      const test=obs.execution
      if(test?.cold){
       const run=test.cold
       const product=run.outputs.map(([x,n])=>label(x)+' ×'+n).join(' + ')
       el('p',body,(test.mode==='plan'?'MMCR 单次收支模拟':'MBD2 空仓加工 '+run.ticks+' tick')+' · '+product)
       if(test.ports)el('p',body,'临时连接输入、输出和能源接口，未搭建完整结构')
       if(!r.recipes.includes(run.id))el('p',body,'空仓选中了这两条以外的配方','qWarn')
       if(test.seeded.length)el('p',body,'探针直接写入内部输出仓后可切换，玩家能否放入需另查。','qWarn')
       else el('p',body,'尚未验证可切换到其他产物。')
      }
      if(test?.error)el('p',body,'加工待核实 · '+test.error,'qWarn')
     }
     else el('p',body,'服务端默认选中 · '+label(obs.output[0])+' ×'+obs.output[1])
    }
    if(r.crafter)el('p',body,'原版合成器 · '+(r.crafter.output?label(r.crafter.output[0])+' ×'+r.crafter.output[1]:'待核实'))
    if(r.process){
     el('p',body,'共同原料 · A / B 各自需求')
     if(r.process.conditions.some(c=>c.oreRate))el('p',body,'矿石熔炼显示倍率调整前的基础值')
     const table=el('div',body,null,'processInputs')
     r.inputs.forEach((x,j)=>{
      const name=el('span',table,label(x))
      name.title=x
      r.process.amounts[j].forEach((n,i)=>{
       const role=r.process.roles[j][i]
       el('span',table,'AB'[i]+' '+processQty(x,n)+(role==='input'?'':' · '+processRoles[role]))
      })
     })
    }else{
    el('p',body,r.width?'可复现摆法':'共同输入示例')
    const grid=el('div',body,null,'conflictGrid')
    grid.style.gridTemplateColumns='repeat('+(r.width||Math.min(3,r.inputs.length))+',minmax(0,1fr))'
    for(const x of r.inputs){
     const cell=el('span',grid,x?label(x):'—')
     cell.title=x||'空位'
    }
    if(Math.max(...r.counts)>1)el('p',body,'投入至少 '+Math.max(...r.counts)+' 个，分别消耗 '+r.counts.join(' / ')+' 个')
    }
    if(audit.conflicts?.blocking.includes(r.id))el('p',body,'CI 阻断','qWarn')
   }else if(r.kind==='cycle')el('p',body,r.inputs.map(label).join(' → '))
   else if(r.kind==='ratio')el('p',body,'每份投入 '+r.inputs.map(x=>x.count+' × '+x.alts.map(label).join(' / ')).join(' + '))
   else el('p',body,r.scenario)
   if(r.uncertain)el('p',body,'期望值 · 含概率或标签产物','qWarn')
   const scenario=Object.keys(checks).find(k=>checks[k].rule.name===r.scenario)
   const path=r.path||checks[scenario]?.hits.find(h=>h.item===r.item)?.path
   function openRecipe(out,rid){
    auditPage.scroll=side.scrollTop;auditPage.open=r.id
    qMap.close();$('view').value=scenario||'graph';go(R[rid][2].includes(out)?out:R[rid][2][0],rid)
   }
   if(path){
    const steps=routeSteps(path,r.item)
    renderRoute(body,steps,openRecipe)
    const ids=el('details',body,null,'routeIds')
    el('summary',ids,'查看物品、检查和配方 ID')
    el('code',ids,r.item+' · '+r.id)
    steps.forEach(({recipe,travel,mobs},i)=>el('code',ids,(i+1)+'. '+(recipe||travel||mobs?.[0]||'采集假设')))
   }else for(const [i,rid] of r.recipes.entries()){
    if(!R[rid])continue
    const out=r.kind==='conflict'?r.outputs[i][0]:r.kind==='cycle'?r.inputs[i+1]:r.item
    const text=r.process?'AB'[i]+' · '+processOutputs(r,i):r.kind==='conflict'?label(out)+' ×'+r.outputs[i][1]:'单位产出 '+r.rates[i]
    const selected=r.probe?.selected===rid&&r.probe?.status!=='UNVERIFIED'
    const b=btn(body,(selected?'默认 · ':'')+text+' ↗',()=>openRecipe(out,rid),'entry')
    if(r.process){
     const test=r.probe?.execution
     if(test?.cold?.id===rid)el('code',b,'空仓选中')
     const access=test?.outputAccess?.[out]
     if(access)el('code',b,'界面配置'+(access.guiInput?'允许':'禁止')+'放入 · '+access.insertingSides+'/6 面接受插入')
     if(test?.seeded.includes(rid))el('code',b,'内部预放后产出'+(test.repeat.includes(rid)?' · 清空后继续产出':''))
     if(test?.cache.includes(rid))el('code',b,'模拟缓存命中，不代表玩家可锁定')
     const notes=Object.entries(r.process.conditions[i]).filter(([k,v])=>v!==false).map(([k,v])=>(processKeys[k]||k)+' '+(v===true?'是':typeof v==='object'?JSON.stringify(v):v))
     if(notes.length)el('code',b,notes.join(' · '))
    }
    el('code',b,rid)
   }
   if(r.rule)el('p',body,'配置白名单 · '+(r.rule.reason||'未备注'))
   else{
    const saved=localRules[r.id]
    if(saved)el('p',body,saved.reason||'本地白名单')
    const note=saved?null:el('input',body)
    if(note)note.placeholder='白名单原因（可选）'
    btn(body,saved?'撤销本地白名单':'加入本地白名单',()=>{
     if(saved)delete localRules[r.id]
     else localRules[r.id]={id:r.id,reason:note.value.trim()||label(r.item)+' · '+kinds[r.kind]}
     try{localStorage.setItem(storedKey,JSON.stringify(localRules))}catch{}
     const scroll=side.scrollTop
     updateFlags();drawChapter();updateTransform();showAudit(filter,kind,input.value);side.scrollTop=scroll
    },'exportRules')
   }
   card.dataset.id=r.id
  }
 }
 input.oninput=renderRows;renderRows()
}
function questDialog(id){
 if(!qKeys.length)return
 if(!qMap.open){
  qMap.showModal()
  if(innerWidth<=850)$('qExit').focus()
 }
 const target=id||current||qr.scenarios.find(c=>book[c.rule.quest])?.rule.quest||qKeys[0]
 if(!id&&current){
  if(auditPage){
   const old=auditPage
   showAudit(old.filter,old.kind,old.query)
   const card=side.querySelector('[data-id="'+old.open+'"]')
   if(card)card.open=true
   side.scrollTop=old.scroll||0
  }else showQuest()
  updateTransform();return
 }
 selectQuest(target,true)
}
function selectQuest(id,center=true,remember=true){
 if(!book[id])return
 const change=current&&book[current].chapter!==book[id].chapter
 if(remember&&current&&current!==id)historyQ.push(current)
 current=id
 $('qBack').disabled=!historyQ.length
 $('qMatches').replaceChildren();$('qQuery').value=''
 for(const b of $('qChapters').children){
  b.classList.toggle('active',b.dataset.id===book[id].chapter)
  if(b.classList.contains('active'))b.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 drawChapter();showQuest()
 if(center||change||localView||qZ<.48||innerWidth<=850)centerQuest()
 else updateTransform()
}
function chapterStart(ch){
 const keys=qKeys.filter(k=>book[k].chapter===ch)
 return keys.find(k=>!book[k].parents.some(p=>book[p]?.chapter===ch))||keys[0]
}
for(const ch of chapters){
 const keys=qKeys.filter(k=>book[k].chapter===ch)
 const b=btn($('qChapters'),qr.book.chapters[ch],()=>{localView=false;selectQuest(chapterStart(ch))})
 b.disabled=!keys.length;b.dataset.id=ch;el('small',b,keys.length)
}
function linked(k){
 if(k===current)return 'current'
 if(book[current].parents.includes(k))return 'parent'
 if(children.get(current).includes(k))return 'child'
 return ''
}
function drawChapter(){
 qw.replaceChildren();positions.clear()
 const keys=qKeys.filter(k=>book[k].chapter===book[current].chapter)
 $('qFocus').textContent=localView?'显示全章':'只看关联'
 if(localView){
  positions.set(current,[0,0])
  for(const [col,ids] of [[-1,book[current].parents],[1,children.get(current)]]){
   const valid=ids.filter(k=>book[k]&&k!==current)
   valid.forEach((k,i)=>positions.set(k,[col*248,(i-(valid.length-1)/2)*106]))
  }
 }else{
  keys.forEach((k,i)=>{
   const q=book[k]
   positions.set(k,[(q.x??(i%8))*202,(q.y??Math.floor(i/8))*110])
  })
 }
 const pts=[...positions.values()],xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1])
 bounds=[Math.min(...xs)-95,Math.min(...ys)-52,Math.max(...xs)+95,Math.max(...ys)+52]
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 qw.append(svg)
 const colors=['#9bb4ad','#3977ab','#09866d']
 svg.innerHTML='<defs>'+colors.map((c,i)=>'<marker id="qArrow'+i+'" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path fill="'+c+'" d="M0 0L7 3.5L0 7Z"/></marker>').join('')+'</defs>'
 const edges=[]
 for(const [id,[x,y]] of positions){
  for(const p of book[id].parents){
   if(!positions.has(p)||id===p)continue
   const [u,v]=positions.get(p),dx=x-u,dy=y-v
   const t=1/Math.max(Math.abs(dx)/84,Math.abs(dy)/38)
   if(t>=.5)continue
   const color=id===current?1:p===current?2:0
   const line=document.createElementNS(svg.namespaceURI,'line')
   for(const [key,val] of Object.entries({x1:u+dx*t,y1:v+dy*t,x2:x-dx*t,y2:y-dy*t,stroke:colors[color],'stroke-width':color?3:1.6,'marker-end':'url(#qArrow'+color+')'}))line.setAttribute(key,val)
   edges.push([color,line])
  }
  const b=btn(qw,'',()=>selectQuest(id,false),'qnode '+linked(id)+(flagged.has(id)?' flag':''))
  const q=book[id],items=questItems(q),title=q.title||items[0]||id
  b.style.left=(x-84)+'px';b.style.top=(y-38)+'px';b.dataset.id=id
  b.title=[title,...items,id].join(' · ')
  b.setAttribute('aria-label',b.title)
  b.setAttribute('aria-pressed',id===current)
  el('strong',b,title)
  const sub=q.title?items.join(' · '):q.tasks.length>1?'共 '+q.tasks.length+' 项 · '+items.slice(1).join('、'):(q.tasks[0]?.item||id)
  el('span',b,q.chapter!==book[current].chapter?'跨章 · '+chapterName(id):sub)
 }
 for(const [,e] of edges.sort((a,b)=>a[0]-b[0]))svg.append(e)
 $('qInfo').textContent=positions.size+' 个任务 · '+edges.length+' 条依赖'
}
function updateTransform(){
 if(!bounds)return
 qw.style.transform='translate('+qX+'px,'+qY+'px) scale('+qZ+')'
 qw.classList.toggle('tiny',qZ<.35)
 $('qScale').textContent=Math.round(qZ*100)+'%'
 const [l,t,r,b]=bounds,m=$('qMini'),ctx=m.getContext('2d')
 const s=Math.min(300/(r-l),208/(b-t)),ox=162-(l+r)*s/2,oy=116-(t+b)*s/2
 mini={s,ox,oy}
 ctx.clearRect(0,0,324,232)
 for(const [k,[x,y]] of positions){
  ctx.fillStyle=k===current?'#ec8136':linked(k)?'#09866d':'#9bb7b0'
  const size=k===current?12:6
  ctx.fillRect(x*s+ox-size/2,y*s+oy-size/2,size,size)
 }
 ctx.strokeStyle='#114e43';ctx.lineWidth=3
 ctx.strokeRect(ox-qX*s/qZ,oy-qY*s/qZ,qc.clientWidth*s/qZ,qc.clientHeight*s/qZ)
}
function centerQuest(){
 if(!current)return
 const [x,y]=positions.get(current)
 qZ=Math.max(.81,Math.min(1.08,qc.clientWidth/820,qc.clientHeight/460))
 qX=qc.clientWidth/2-x*qZ;qY=(qc.clientHeight-42)/2-y*qZ;updateTransform()
}
function fitChapter(){
 const [l,t,r,b]=bounds
 qZ=Math.min(1.1,(qc.clientWidth-20)/(r-l),(qc.clientHeight-65)/(b-t))
 qX=qc.clientWidth/2-(l+r)*qZ/2;qY=(qc.clientHeight-45)/2-(t+b)*qZ/2
 updateTransform()
}
function scaleQuest(f,cx=qc.clientWidth/2,cy=qc.clientHeight/2){
 const next=Math.max(.04,Math.min(2.4,qZ*f))
 qX=cx-(cx-qX)*next/qZ;qY=cy-(cy-qY)*next/qZ;qZ=next;updateTransform()
}
$('qMini').onclick=e=>{
 const {s,ox,oy}=mini,rect=e.target.getBoundingClientRect()
 qX=qc.clientWidth/2-((e.clientX-rect.left)*324/rect.width-ox)*qZ/s
 qY=qc.clientHeight/2-((e.clientY-rect.top)*232/rect.height-oy)*qZ/s
 updateTransform()
}
$('qCenter').onclick=centerQuest
$('qFit').onclick=()=>{localView=false;drawChapter();fitChapter()}
$('qFocus').onclick=()=>{localView=!localView;drawChapter();localView?fitChapter():centerQuest()}
$('qPlus').onclick=()=>scaleQuest(1.3)
$('qMinus').onclick=()=>scaleQuest(1/1.3)
$('qExit').onclick=()=>qMap.close()
$('qBack').onclick=()=>{if(historyQ.length)selectQuest(historyQ.pop(),true,false)}
qc.onwheel=e=>{e.preventDefault();const rect=qc.getBoundingClientRect();scaleQuest(e.deltaY<0?1.15:1/1.15,e.clientX-rect.left,e.clientY-rect.top)}
let drag=null
qc.onpointerdown=e=>{
 if(e.target.closest('#qTools,#qMini'))return
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:qX,top:qY}
}
qc.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId||!e.buttons)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(Math.abs(dx)+Math.abs(dy)<5&&!qc.hasPointerCapture(e.pointerId))return
 qc.setPointerCapture(e.pointerId);qX=drag.left+dx;qY=drag.top+dy;updateTransform()
}
qc.onpointerup=qc.onpointercancel=()=>drag=null
new ResizeObserver(()=>{if(qMap.open)centerQuest()}).observe(qc)
function showQuest(){
 auditPage=null
 const id=current,q=book[id]
 side.replaceChildren();side.scrollTop=0
 const head=el('section',side)
 el('h2',head,questTitle(id));el('code',head,id)
 el('p',head,chapterName(id))
 if(audit?.stats.tradeChecks?.some(r=>r.quest===id)||audit?.stats.indirectTrades?.some(r=>r.quest===id||r.parent===id))btn(head,'核对交易前置',()=>showAudit(id,'trade'),'entry')
 if(flagged.has(id))btn(head,'查看旁路线索',()=>showAlerts(id),'qWarn')
 else if(audit?.review?.some(r=>r.quest===id&&!localRules[r.id]))btn(head,'查看待核对路线',()=>showAudit(id,'review'),'entry')
 el('h3',side,'任务要求 · '+q.tasks.length)
 for(const t of q.tasks){
  if(t.type==='dimension'&&qr.dimensions?.[t.value]){
   const rule=qr.dimensions[t.value],panel=el('section',side)
   el('strong',panel,dimensionName(t.value)+' · 维度前置')
   el('code',panel,t.value)
   for(const options of rule.requirements)el('p',panel,'需要 · '+options.map(requirementName).join(' / '))
   if(rule.biomes?.length)el('p',panel,'解析到 '+rule.biomes.length+' 个群系 · 自动匹配 '+rule.automatic.length+' 种掉落生物')
   el('p',panel,rule.mobs.length?'已配置生物 · '+rule.mobs.map(mobLabel).join('、'):'尚未配置生物生成')
   continue
  }
  if(!t.item){el('section',side,t.value||t.type);continue}
  const b=btn(side,label(t.item)+' × '+t.count,()=>{
   qMap.close();$('view').value='graph'
   if(t.item.startsWith('#')){render();choose(label(t.item),t.members)}else go(t.item)
  },'entry')
  el('small',b,t.reachable?'图中可达 ↗':'未推导出 ↗')
  el('code',b,t.item)
  if(t.components)el('code',b,JSON.stringify(t.components))
 }
 if(q.rewards.length){
  el('h3',side,'物品奖励')
  for(const r of q.rewards)if(r.item)el('section',side,named(r.item)+' × '+r.count)
 }
 for(const [title,ids] of [['前置任务',q.parents],['后续任务',children.get(id)]]){
  el('h3',side,title+' · '+ids.length)
  for(const k of ids){
   const b=btn(side,questTitle(k),()=>selectQuest(k),'entry')
   b.disabled=!book[k];el('code',b,(book[k]?.chapter!==q.chapter?chapterName(k)+' · ':'')+k)
  }
 }
}
function showAlerts(filter){
 if(audit)return showAudit(filter)
 side.replaceChildren();side.scrollTop=0
 btn(side,'← 返回任务详情',showQuest,'entry')
 const head=el('section',side)
 el('h2',head,'旁路检查')
 el('p',head,qKeys.length+' 个任务 · '+qr.issues.length+' 项关系或规则问题 · '+qr.unmapped.length+' 项未找到配方或生物来源')
 for(const [key,c] of Object.entries(checks)){
  const main=!filter||c.rule.quest===filter
  const leads=c.leads.filter(l=>!filter||l.quest===filter)
  if(!main&&!leads.length)continue
  el('h3',side,c.rule.name)
  if(main){
   btn(side,'定位任务 · '+questTitle(c.rule.quest),()=>selectQuest(c.rule.quest),'entry')
   for(const hit of c.hits){
    const b=btn(side,(hit.exact?'任务物品候选':'替代品')+' · '+label(hit.item),()=>{
     qMap.close();$('view').value=key;go(hit.item,hit.path[hit.item].recipe)
    },'entry')
    el('code',b,hit.item);el('code',b,hit.path[hit.item].recipe)
    if(Object.keys(hit.tagSteps).length)el('span',b,'含标签产出，需验证实际 ID','qWarn')
   }
   if(!c.hits.length)el('section',side,'给定条件下未找到旁路')
  }
  if(leads.length){
   const fold=el('details',side);fold.open=Boolean(filter)
   el('summary',fold,'跨任务顺序线索 · '+leads.length,'entry')
   for(const l of leads)btn(fold,questTitle(l.quest)+' / '+named(l.item),()=>{
    qMap.close();$('view').value=key;go(l.item,c.available[l.item])
   },'entry')
  }
 }
}
$('qAlerts').onclick=()=>showAlerts()
const qq=$('qQuery'),matchesQ=$('qMatches')
qq.oninput=()=>{
 matchesQ.replaceChildren()
 const term=qq.value.trim().toLowerCase()
 if(!term)return
 for(const k of qKeys){
  const q=book[k]
  if(![chapterName(k),k,questTitle(k),...[...q.tasks,...q.rewards].flatMap(t=>t.item?terms(t.item):[])].join(' ').toLowerCase().includes(term))continue
  const b=btn(matchesQ,questTitle(k),()=>{qq.blur();selectQuest(k)},'entry')
  el('code',b,chapterName(k)+' · '+k)
 }
 if(!matchesQ.childElementCount)el('section',matchesQ,'未找到匹配任务')
}
qq.onkeydown=e=>{
 if(e.key==='Enter')matchesQ.querySelector('button')?.click()
 if(e.key==='Escape'&&qq.value){e.preventDefault();qq.value='';matchesQ.replaceChildren()}
}
qMap.onclick=e=>{if(!e.target.closest('#qSearch'))matchesQ.replaceChildren()}
