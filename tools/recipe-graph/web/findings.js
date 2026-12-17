function rawEvidence(box,entry,title='查看原始证据'){
 fold(box,title,d=>el('pre',d,JSON.stringify(entry,null,2)),'rawEvidence')
}
function recipeEvidence(box,rid,caption,view='graph'){
 const item=R[rid]?.[2]?.[0]
 if(!item){el('code',box,rid);return}
 const row=resourceRow(box,item,{rid,caption:caption||processName(R[rid][0]),view})
 el('code',row,rid)
}
function findingList(box,rows,{placeholder='搜索名称、物品或配方 ID',empty='没有需要核对的项目',limit=14,facet=''}={}){
 if(!rows.length){reportIntro(box,empty);return}
 const head=el('div',box,null,'findingTools')
 const input=el('input',head,null,'reportSearch')
 input.type='search';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder)
 const cats=new Map(),states=new Map()
 for(const row of rows){
  if(row.category)cats.set(row.category,(cats.get(row.category)||0)+1)
  if(row.state)states.set(row.state,(states.get(row.state)||0)+1)
  row.search=[row.title,row.note,row.id,row.badge,row.category,row.state,...(row.words||[])].join(' ').toLowerCase()
 }
 let select
 if(cats.size>1){
  select=el('select',head)
  select.setAttribute('aria-label','筛选类别')
  select.add(new Option('全部类别',''))
  for(const [name,count] of cats)select.add(new Option(name+' · '+count,name))
 }
 let state
 if(facet&&states.size){
  state=el('select',head)
  state.setAttribute('aria-label','筛选'+facet)
  state.add(new Option('全部'+facet,''))
  for(const [name,count] of states)state.add(new Option(name+' · '+count,name))
 }
 const text=el('small',head);text.setAttribute('role','status')
 const list=el('div',box,null,'findings')
 function filter(){
  const q=input.value.toLowerCase().trim()
  const found=rows.filter(r=>(!select?.value||r.category===select.value)&&(!state?.value||r.state===state.value)&&r.search.includes(q))
  text.textContent=fmt(found.length)+' / '+fmt(rows.length)
  list.replaceChildren()
  if(!found.length)noteBox(list,'没有匹配项，请更换关键词或类别。')
  pageList(list,found,r=>{
   const d=fold(list,'',r.draw,'finding')
   d.dataset.id=r.id
   const line=d.firstElementChild
   const title=el('span',line,null,'findingTitle')
   if(r.item)itemIcon(title,r.item)
   el('b',title,r.title)
   if(r.note)el('small',title,r.note)
   const badges=el('span',line,null,'findingBadges')
   if(blocking.has(r.id))statusPill(badges,'阻断','danger')
   if(r.state)statusPill(badges,r.state,r.stateTone)
   if(r.badge||r.category)statusPill(badges,r.badge||r.category,r.tone)
  },limit)
 }
 if(select)select.onchange=filter
 if(state)state.onchange=filter
 input.oninput=filter;filter()
}
function reportCycles(box){
 reportIntro(box,'按必需前置分组。示例链说明其中一条回路，仍需核对首件能否从掉落、交易、世界生成或特殊交互取得。')
 const changes=gate?.cycles
 if(changes?.baseline)noteBox(box,`循环对照 ${changes.baseline} · 新增 ${changes.added.length} 组，延续 ${changes.retained.length} 组，移出 ${changes.removed.length} 组，转为豁免 ${changes.waived.length} 组。含往返增殖。`)
 const rows=cycles.map(r=>{
  const members=qr.cycleMembers?.[r.id]||[]
  const delta=changeFor(r.id)
  const title=label(r.item)
  const added=gate?.trend?.baseline&&gate.trend.changes.dependency.added.includes(r.id)
  return {id:r.id,item:r.item,title,category:blocking.has(r.id)?'门禁阻断':added?'本次新增':'其他循环',
   badge:(added?'新检查 ID · ':'')+members.length+' 个节点',
   note:delta.length?`组内节点 ${delta[0].before} → ${delta[0].after} · ${r.verification}`:r.verification,
   words:[...members.flatMap(terms),...r.steps.map(s=>s.recipe),...delta.flatMap(c=>c.removed.flatMap(terms))],
   draw:d=>{
    el('code',d,r.id+' · '+r.item)
    for(const c of delta)cycleChanges(d,c)
    sectionHeading(d,'依赖链示例',r.steps.length)
    cycleSteps(d,r.steps)
    for(const loop of r.requiredLoops||[]){
     fold(d,'指定起点 · '+label(loop.anchor)+' · '+loop.steps.length+' 步',p=>cycleSteps(p,loop.steps))
    }
    for(const [id,why] of Object.entries(r.runtimeDifferences||{}))noteBox(d,id+' · '+why,'warn')
    fold(d,'组内资源 · '+members.length,p=>resourceList(p,members))
    const probes=members.filter(x=>qr.firstCopy?.[x])
    if(probes.length)fold(d,'已有首件核查 · '+probes.length,p=>pageList(p,probes,x=>fold(p,label(x),b=>firstDetail(b,x,qr.firstCopy[x]))))
    if(r.recipeDetails)rawEvidence(d,r.recipeDetails,'配方来源和输入槽记录')
   }}
 })
 for(const r of gate?.questCycles||[])rows.push({id:r.id,title:questTitle(r.item),category:'任务循环',
  note:r.path.map(questTitle).join(' → '),words:r.path,draw:d=>{
   for(const k of r.path)btn(d,questTitle(k),()=>questDialog(k),'entry')
  }})
 rows.sort((a,b)=>Number(blocking.has(b.id))-Number(blocking.has(a.id)))
 findingList(box,rows,{placeholder:'搜索循环成员、移出物品、配方或检查 ID',empty:qr?.cycleGate?'本图未发现必需依赖循环。':'未导入循环检查。'})
 const short=health.closedCycles||[]
 if(short.length)fold(box,'设备短回路复核 · '+short.length,d=>{
  reportIntro(d,'环内所有已知配方都需要至少一种环内资源。短回路与门禁分组的统计口径不同。')
  resourceList(d,short)
 },'evidenceSection')
}
function cycleSteps(box,steps){
 const list=el('ol',box,null,'routeSteps')
 for(const s of steps){
  const li=el('li',list)
  const options=s.choices||[s.input]
  const detail=label(s.output)+' 需要 '+options.slice(0,3).map(label).join(' 或 ')+(options.length>3?' 等 '+options.length+' 项':'')
  const row=resourceRow(li,s.output,{title:detail,rid:s.recipe,caption:s.machine?'机器前置':R[s.recipe]?processName(R[s.recipe][0]):''})
  el('code',row,s.recipe)
  if(s.origin)el('code',row,s.origin)
  if(s.review?.alternatives.length){
   const review=s.review
   el('p',li,`${review.total} 条启用配方中有 ${review.alternatives.length} 条无需直接使用${label(s.input)}。仍需核对上游前置。`)
   for(const xs of review.shared)el('p',li,'共同缺口 · '+xs.slice(0,3).map(label).join(' 或 ')+(xs.length>3?' 等 '+xs.length+' 项':''))
   fold(li,'查看这些配方',p=>pageList(p,review.alternatives,id=>recipeEvidence(p,id)))
  }
 }
}
function cycleChanges(box,c){
 const details=el('div',box,null,'changePanel')
 el('b',details,`循环组 ${c.before} → ${c.after} 个节点 · 新增 ${c.added.length}，移出 ${c.removed.length}`)
 if(c.removedReachable){
  el('p',details,`移出后可达 ${c.removedReachable.length}，仍不可达 ${c.removedUnreachable.length}，本图未收录 ${c.removedUnknown.length}。`)
 }
 for(const [k,title] of [['added','新增节点'],['removedReachable','移出后可达'],['removedUnreachable','移出后仍不可达'],['removedUnknown','移出后未收录'],...(!c.removedReachable?[['removed','移出节点']]:[])]){
  if(c[k]?.length)fold(details,title+' · '+c[k].length,p=>resourceList(p,c[k]))
 }
 for(const [k,title] of [['recipesAdded','新增配方关联'],['recipesRemoved','移出配方关联'],['slotsChanged','必需槽位变化']]){
  if(c[k]?.length)fold(details,title+' · '+c[k].length,p=>pageList(p,c[k],([x,rid])=>{
   if(R[rid])resourceRow(p,x,{rid,caption:rid})
   else el('code',p,label(x)+' · '+rid)
  }))
 }
 if(c.sameSlotCandidates?.length)rawEvidence(details,c.sameSlotCandidates,'组内必需槽相同的候选配方')
}
function reportTargets(box){
 reportIntro(box,'常规图按宽松来源判断。展开物品可逐层追溯机器、建造材料和维度入口。这里的结果独立于配方图当前选择的模拟场景。')
 if(!targets.length)noteBox(box,'当前快照没有主线目标。')
 for(const [id,ok] of targets){
  const row=resourceRow(box,id,{caption:ok?'常规图可达':'未推导出来源'})
  if(!ok)row.classList.add('unavailable')
  el('code',row,id)
 }
 if(cfg){
  sectionHeading(box,'掉落禁用对照')
  reportIntro(box,'每个阶段均按禁用前、禁用后和排除全部生物来源三次计算。')
  for(const [stage,title] of [['early','开局'],['full','全阶段']]){
   const lost=data.lost[stage]
   const keys=['before','after','clean'].map(k=>stage+k)
   const d=fold(box,title+' · 失去可达性 '+lost.length+' 项',p=>{
    el('p',p,'可达总量 '+keys.map(k=>fmt(Object.keys(data.views[k]).length)).join(' → '))
    for(const x of data.disabled)el('p',p,'移除 '+mobLabel(x.mob)+' → '+label(x.item))
    for(const item of cfg.targets||[]){
     resourceRow(p,item,{view:stage+'after',caption:keys.map(k=>availableIn(k,item)?'可达':'不可达').join(' → ')})
    }
    if(lost.length)resourceList(p,lost,stage+'after')
   },'evidenceSection')
   d.open=true
  }
 }
}
function firstBranches(parent,id,path=[]){
 const branches=qr.firstCopy?.[id]?.sources?.filter(r=>!r.inactive&&r.missing.length)||[]
 if(!branches.length)return
 if(path.includes(id)){el('small',parent,'回到 '+label(id)+'，停止重复展开');return}
 fold(parent,`逐层核对 ${label(id)} · ${branches.length} 条路线缺前置`,p=>{
  pageList(p,branches,r=>{
   const card=el('div',p,null,'probeBranch')
   recipeEvidence(card,r.recipe)
   function choice(box,x,caption){
    const check=qr.firstCopy?.[x]
    resourceRow(box,x,{caption:[caption,check?.sourceScan?.label].filter(Boolean).join(' · ')})
    if(check)firstBranches(box,x,[...path,id])
   }
   for(const s of r.missing){
    const title=`第 ${s.slot} 槽 · ${s.machine?'机器':s.tool?'工具':id.startsWith('@dim/')?'维度入口':'原料'}`
    if(!s.choices.length)el('p',card,title+' · 无候选 '+(s.raw||[]).join('、'),'bad')
    else if(s.choices.length===1)choice(card,s.choices[0],title)
    else fold(card,`${title} · ${s.choices.length} 选一`,list=>pageList(list,s.choices,x=>choice(list,x)))
   }
  },6)
 },'probeBranches')
}
function firstAccess(parent,steps){
 for(const step of steps||[]){
  const dim='@dim/'+step.dimension
  resourceRow(parent,dim,{caption:step.start?'起始维度':step.reachable?'入口可达':'入口未解锁'})
  if(!step.start&&!step.requires.length&&!step.alternatives.length)el('p',parent,'该维度的进入条件还没有核实。')
  for(const x of step.requires.filter(x=>!x.startsWith('@dim/')))resourceRow(parent,x,{caption:step.missing.includes(x)?'入口尚缺':'入口已满足'})
  for(const choice of step.alternatives)fold(parent,`入口需要 ${choice.choices.length} 选一 · ${choice.satisfied?'已满足':'尚缺'}`,d=>resourceList(d,choice.choices))
  if(step.note)el('p',parent,step.note)
 }
}
function firstContainers(parent,rows,access){
 if(!rows?.length)return
 const groups=new Map()
 for(const r of rows){
  const key=[r.dimension,r.structure,...r.chain,r.pending||''].join('|')
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(r)
 }
 const grouped=[...groups.values()].sort((a,b)=>Number(!!a[0].pending)-Number(!!b[0].pending))
 sectionHeading(parent,'遗迹容器与进入条件',grouped.length)
 const filter=grouped.length>6?el('input',parent,null,'inlineFilter'):null
 const list=el('div',parent,null,'probeContainers')
 function display(items){
  const r=items[0],dim='@dim/'+r.dimension
  const state=r.pending?'线索待核实':r.dimensionReachable?'入口可达 · 概率产出':'维度前置未满足'
  fold(list,`${label(dim)} · ${state} · ${r.structure}`,p=>{
   el('code',p,r.chain.join(' → '))
   el('p',p,r.pending||(r.verified?'同次服务端已核实结构集、群系和战利品表。':'静态结构与战利品表匹配。')+'尚未实测区块生成或开箱。')
   if(r.placementNote)el('p',p,r.placementNote)
   if(access?.[r.dimension])firstAccess(p,access[r.dimension])
   else{
    resourceRow(p,dim,{caption:'进入维度'})
    for(const x of r.requires)resourceRow(p,x,{caption:r.missing.includes(x)?'入口尚缺':'入口已满足'})
    if(r.note)el('p',p,r.note)
   }
   if(r.recipe)recipeEvidence(p,r.recipe,'遗迹容器')
   rawEvidence(p,items,`核对结构集、模板和容器 · ${items.length} 条`)
  },'probeBranches')
 }
 function refresh(){
  list.replaceChildren()
  const q=filter?.value.trim().toLowerCase()
  const found=q?grouped.filter(items=>{
   const r=items[0]
   const ids=(access?.[r.dimension]||[]).flatMap(s=>[...s.requires,...s.alternatives.flatMap(c=>c.choices)])
   return [r.dimension,r.structure,...r.chain,...items.map(x=>x.template),...['@dim/'+r.dimension,...ids].flatMap(terms)]
    .join(' ').toLowerCase().includes(q)
  }):grouped
  if(!found.length)el('p',list,'没有匹配的遗迹容器')
  pageList(list,found,display,6)
 }
 if(filter){
  filter.type='search'
  filter.placeholder='筛选维度、结构、战利品表或入口前置'
  filter.setAttribute('aria-label',filter.placeholder)
  filter.oninput=refresh
 }
 refresh()
}
function firstDetail(d,id,check){
 const scan=check.sourceScan
 if(scan?.coverageLabel){
  const info=scan.coverage===scan.status?'':` · ${scan.label}`
  noteBox(d,`战利品表与模板 · ${scan.coverageLabel}${info}${scan.supplemented?' · 同次索引补查':''}`)
 }
 if(check.scanPath?.length>1){
  const roles={machine:'机器',tool:'工具',input:'原料',travel:'维度入口'}
  fold(d,'本次追查路径 · '+check.scanPath.map(s=>label(s.item)).join(' → '),p=>{
   el('p',p,'展示一条最短追查路径。其他可选材料和制作方法可在路线中逐层展开。')
   for(const s of check.scanPath){
    resourceRow(p,s.item,{caption:s.depth?`${roles[s.role]||'前置'} · 第 ${s.slot} 槽`:'起点'})
    if(s.recipe)el('code',p,s.recipe)
   }
  },'probeBranches')
 }
 resourceRow(d,id,{title:'追溯 '+label(id)+' 的来源'})
 firstBranches(d,id)
 firstContainers(d,check.containers,check.access)
 for(const gate of check.mobGates||[]){
  fold(d,'生物生成 · '+label(gate.dimension)+(gate.reachable?' · 入口可达':' · 入口尚不可达'),p=>{
   const steps=check.access?.[gate.dimension.replace(/^@dim\//,'')]
   if(steps)firstAccess(p,steps)
   else for(const x of gate.missing)resourceRow(p,x,{caption:'入口尚缺'})
  },'probeBranches')
 }
 for(const x of check.commonMissing||[])resourceRow(d,x,{caption:'共同缺少'})
 for(const xs of check.commonChoices||[])fold(d,'共同缺少一个可选槽位 · '+xs.length+' 选一',p=>pageList(p,xs,x=>resourceRow(p,x)))
 if(check.machineChoices?.length>1)fold(d,'各路线均缺设备 · 至少需要其中一种',p=>pageList(p,check.machineChoices,x=>resourceRow(p,x)))
 if(check.upstreamProbes?.length)fold(d,'上游共同前置 · '+check.upstreamProbes.length,p=>resourceList(p,check.upstreamProbes))
 firstEvidence(d,check)
 for(const [key,title] of [['rewards','任务奖励'],['mobs','生物掉落'],['loot','战利品表'],['trades','交易记录']]){
  if(check[key]?.length)rawEvidence(d,check[key],title+' · '+check[key].length)
 }
}
function reportFirst(box){
 reportIntro(box,'按循环和缺失前置自动追查。扫描未命中只覆盖本次读取的战利品表和结构模板。试配成功仍需验证原料、机器和维度入口。')
 const cov=qr?.scanCoverage
 if(cov){
  const actual=cov.hasServer?cov:paired?.pairedScans?.static
  metrics(box,[
   actual?['循环物品覆盖',`${actual.targeted} / ${actual.cycleItems}`,`同次服务端 · 尚缺 ${actual.missing.length} 个物品`]:
    ['循环物品',cov.cycleItems,'静态图 · 未关联服务端结果'],
   ['自动核查',cov.automatic,`最深 ${cov.maxDepth} 层 · 索引补查 ${cov.supplemented?.length||0} 项`],
   ['条件来源',cov.cycleStatusCounts?.CONDITIONAL||0,'活动循环内 · 仍需核实进入条件'],
   ['实测阻塞',cov.statusCounts?.BLOCKED||0,'全部首件 · 仅限已验证操作']
  ])
  if(cov.indexWarning)noteBox(box,cov.indexWarning,'warn')
  if(cov.lootErrors||cov.structureErrors)noteBox(box,`读取失败 · 战利品表 ${cov.lootErrors} · 结构模板 ${cov.structureErrors}`,'warn')
  if(!cov.hasServer&&actual)noteBox(box,'此图独立使用静态证据。上方覆盖率来自双图对账，实测结论请查看运行时报告。')
  if(actual?.missing.length)fold(box,'未覆盖的循环物品 · '+actual.missing.length,p=>resourceList(p,actual.missing),'evidenceSection')
  if(cov.supplemented?.length)fold(box,'服务端索引补查 · '+cov.supplemented.length,p=>resourceList(p,cov.supplemented),'evidenceSection')
 }
 for(const [key,a] of Object.entries(qr?.assumptions||{})){
  const name=key==='removedRoots'?`取消 ${a.count} 项已删配方产物的默认来源`:`独立试停 ${a.count} 条设备未知配方`
  fold(box,`${name} · 失去来源 ${a.lost} 项 · 阶段推迟 ${a.delayed} 项 · 影响 ${a.tasks.length} 个任务条件`,p=>{
   noteBox(p,key==='removedRoots'?'本图已取消默认来源。仍需核实交易、战利品和世界生成。':'仅作敏感性试算，未改变实际图谱和门禁。')
   for(const t of a.tasks){
    resourceRow(p,t.witnesses[0],{title:(t.title&&t.title!==t.item?t.title:t.quest)+' · '+label(t.item),caption:t.after==null?'失去来源':`阶段 ${t.before} → ${t.after}`})
    if(t.path?.length>1)el('p',p,'原依赖示例 · '+t.path.map(label).join(' → '))
   }
   if(a.types)rawEvidence(p,a.types,'设备未知的启用配方类型')
  })
 }
 const upgrades=health.upgradeTrials||[]
 if(upgrades.length)noteBox(box,'原地升级实测 '+upgrades.length+' 组，验证成功 '+upgrades.filter(r=>r.verified).length+' 组。')
 const names={UNRESOLVED:'待核实',ESCAPABLE:'图中可达',UNSUPPORTED:'来源未覆盖',BLOCKED:'已知路线受阻'}
 findingList(box,firstCopies.map(([id,r])=>({
  id,item:id,title:label(id),note:id,category:r.removed?.length?'配方已移除':r.upgradeTrials?.length?'原地升级':names[r.status]||r.status,
  state:r.sourceScan?.label,stateTone:r.sourceScan?.status==='BLOCKED'?'danger':['INCOMPLETE','UNSCANNED'].includes(r.sourceScan?.status)?'warn':'',
  badge:names[r.status]||r.status,words:[...terms(id),r.sourceScan?.coverageLabel,r.sourceScan?.status,...r.sources.map(v=>v.recipe),...(r.removed||[]).map(v=>v.recipe),...r.commonMissing.flatMap(terms),
    ...(r.containers||[]).flatMap(b=>[b.structure,b.table,b.dimension,...b.requires])],
  draw:d=>firstDetail(d,id,r)
 })),{empty:'未导入首件核查结果。',facet:'扫描结论',placeholder:'搜索物品、配方、维度或战利品表'})
}
const evidenceNames={empty_output:'实测空产出',quantity:'数量差异',energy:'能量差异',sample_match:'样本匹配',
 display:'显示差异',internal_id:'内部 ID',empty_tag:'必需标签无成员',no_match:'样本未匹配',material_probe:'材料实测',upgrade_probe:'升级实测'}
function compareFields(box,left,right){
 const pair=el('div',box,null,'compareFields')
 for(const [k,v] of [['静态',left],['运行时',right]]){
  const side=el('div',pair)
  el('strong',side,k)
  el('pre',side,v===undefined?'无记录':JSON.stringify(v,null,2))
 }
}
function reportRuntime(box){
 const warnings=diff?.quantityWarnings||[]
 function showWarnings(){
  if(!warnings.length)return
  fold(box,'数量告警 · '+warnings.length+' 条',d=>{
   reportIntro(d,'保留声明值与计算值。已核对的条目按服务端读取值计算。')
   for(const w of warnings){
    el('p',d,quantityText(w))
    recipeEvidence(d,w.id)
   }
  },'evidenceSection')
 }
 if(diff?.status!=='compared'){
  noteBox(box,diff?.message||'此导出没有运行时对账数据。')
  showWarnings()
  return
 }
 reportIntro(box,'对照服务端导出与静态声明。核对通过的样本仍保留原始差异。点击任意一条可并排查看字段和实测证据。')
 if(diff.stale||diff.probeWarning)noteBox(box,diff.probeWarning||'本地脚本比快照新，结果可能已过期。','warn')
 metrics(box,[
  ['同 ID 一致',diff.unchanged,`自动 ID 对齐 ${fmt(diff.matchedAuto.length)} 条`],
  ['内容差异',diff.changed.length,`无法核对 ${diff.unverified.length} 条`],
  ['仅单侧存在',diff.staticOnly.length+diff.runtimeOnly.length,`静态 ${diff.staticOnly.length} · 运行时 ${diff.runtimeOnly.length}`],
  ['标签差异',tagsChanged.length,diff.skippedTags?.length?'未核对 '+diff.skippedTags.join('、'):'按注册表比较']
 ])
 const counts=diff.resolutionCounts
 if(counts)noteBox(box,`同 ID 核查 · 已核实生效值 ${counts.value||0} · 元数据差异 ${counts.metadata||0} · 仅指定组合通过 ${counts.sample||0} · 实测阻塞 ${counts.blocked||0} · 待复核 ${counts.review||0}。`)
 showWarnings()
 const rows=[]
 for(const [key,kind] of [['changed','内容差异'],['unverified','无法核对'],['staticOnly','仅静态'],['runtimeOnly','仅运行时']]){
  for(const entry of diff[key]){
   const id=entry.id||entry,info=diff.reconciliation?.[id]
   const out=R[id]?.[2]?.[0]
   const category=evidenceNames[info?.status]||kind
   rows.push({id,item:out,title:out?label(out)+' · '+(entry.fields?.join(' / ')||kind):id,
    note:info?.note||entry.reason||id,category,badge:kind==='无法核对'?kind+' · '+category:category,
    state:info?.resolutionLabel,stateTone:info?.resolution==='blocked'?'danger':info?.resolution==='review'?'warn':'',
    tone:key==='unverified'?'warn':'',words:[kind,entry.origin,entry.runtimeType,...(out?terms(out):[])],
    draw:d=>{
     el('code',d,id)
     if(entry.origin)el('code',d,entry.origin)
     if(entry.reason&&entry.reason!==info?.note)el('p',d,entry.reason)
     if(entry.emptyRuntimeBody)noteBox(d,'服务端编码正文为空，需结合实测判断。','warn')
     if(info?.tested)el('p',d,`试配 ${info.tested} 组 · 直接匹配 ${info.matched} 组 · 管理器选中本配方 ${info.selected} 组。其他材料组合仍需单独验证。`)
     if(info?.resolution==='blocked')noteBox(d,'该配方的已知生产方式受阻，其他获取途径需单独核对。','warn')
     for(const w of warnings.filter(w=>w.id===id))noteBox(d,quantityText(w),'warn')
     if(key==='changed')compareFields(d,entry.static,entry.runtime)
     if(info?.observation)rawEvidence(d,info.observation,'服务端实测记录')
     if(out)recipeEvidence(d,id)
     else if(!R[id])el('p',d,'当前图没有这条生产配方。')
     if(entry.codecError)el('code',d,entry.codecError)
    }})
  }
 }
 for(const r of tagsChanged)rows.push({id:r.kind+':'+r.name,title:'#'+r.name,category:'标签差异',note:`${r.kind} · 新增 ${r.added.length}，移除 ${r.removed.length}`,draw:d=>{
  if(r.added.length){sectionHeading(d,'新增成员');resourceList(d,r.added)}
  if(r.removed.length){sectionHeading(d,'移除成员');resourceList(d,r.removed)}
 }})
 sectionHeading(box,'差异明细',rows.length)
 findingList(box,rows,{placeholder:'搜索配方、产物、模组或核对结论',facet:'核查结论'})
 const templates=diff.graphSource?.materialTemplates||[]
 if(templates.length)fold(box,'静态材料模板补全 · '+templates.length,d=>{
  for(const rid of templates)recipeEvidence(d,rid)
 },'evidenceSection')
 if(diff.renumbered?.length)rawEvidence(box,diff.renumbered,'仅镜像编号互换 · '+diff.renumbered.length)
}
function reportPaired(box){
 if(!paired){noteBox(box,'本页尚未附上同一次快照的静态图与运行时图比较。');return}
 const a=paired
 reportIntro(box,'先看可达性是否变化，再看哪些来源只在一侧存在。两图结论相同也可能存在共同缺口。')
 for(const warning of a.warnings)noteBox(box,warning,'warn')
 metrics(box,[
  ['静态图可达',a.reachable[0],`共有配方 ${fmt(a.sharedRecipes)}`],
  ['运行时图可达',a.reachable[1],`单侧可达 ${a.routeChanges.length} 项`],
  ['仅静态图',a.staticOnly.length,'含仅在静态保留的来源'],
  ['仅运行时图',a.runtimeOnly.length,`实测材料 ${a.runtimeOnly.filter(r=>r.evidence==='material_probe').length} · 升级 ${a.runtimeOnly.filter(r=>r.evidence==='upgrade_probe').length}`]
 ])
 noteBox(box,`共有配方输入或产出变化 ${a.recipeChanges.length} 条，启停变化 ${a.activityChanges.length} 条。首选路线或选料不同 ${a.witnesses.length} 项，统一顺序后仍有 ${a.witnesses.filter(w=>!w.equalAfterOrdering).length} 项。`)
 if(a.pairedScans?.static){
  const scope=a.pairedScans
  noteBox(box,`同次服务端定向扫描循环物品 · 静态图 ${scope.static.targeted} / ${scope.static.cycleItems} · 运行时图 ${scope.runtime.targeted} / ${scope.runtime.cycleItems}。扫描覆盖不等于首件可得。`)
 }
 for(const g of a.cycleMembership||[]){
  fold(box,`循环成员变化 · ${label(g.anchor)} · ${g.before} → ${g.after} · 移出后仍不可达 ${g.removedUnreachable.length} 项`,p=>{
   el('code',p,g.previous+' → '+g.current)
   if(g.reproducedWithoutUpgrades)noteBox(p,'固定运行时可达集合，仅撤去已验证的原地升级配方后可复现静态分组。分组缩小仍需核实首件来源。')
   for(const [k,title] of [['removedUnreachable','移出后仍不可达'],['removedReachable','移出后可达'],['removedUnknown','新图没有记录'],['added','新加入分组']]){
    if(g[k].length)fold(p,`${title} · ${g[k].length}`,d=>resourceList(d,g[k]))
   }
  },'evidenceSection')
 }
 const rows=[]
 function add(items,category){
  for(const entry of items){
   const r=typeof entry==='string'?{id:entry}:entry
   const rid=r.recipe||r.id
   const item=r.item||R[rid]?.[2]?.[0]
   const detail=[r.side==='runtime'?'仅运行时':r.side==='static'?'仅静态':'',evidenceNames[r.evidence]||r.evidence,r.source||rid].filter(Boolean).join(' · ')
   rows.push({id:r.id||item||category,item,category,title:item?label(item):r.id||category,note:detail,
    words:[item,...(item?terms(item):[]),r.recipe,r.runtimeId,...(r.recipes||[]),...(!r.item&&category==='必需循环'?[...r.static||[],...r.runtime||[]].flatMap(terms):[])],
    draw:d=>{
     if(item)resourceRow(d,item,{rid:R[rid]?rid:null})
     if(rid&&!R[rid])el('code',d,rid)
     if(r.inputs?.length&&r.inputs.every(x=>typeof x==='string'))resourceList(d,r.inputs)
     if(category==='必需循环'){
      for(const [name,items] of [['静态图',r.static],['运行时图',r.runtime]])if(items)fold(d,name+' · '+items.length,p=>resourceList(p,items))
     }else if('static' in r||'runtime' in r)compareFields(d,r.static,r.runtime)
     rawEvidence(d,r)
    }})
  }
 }
 for(const [key,title] of [['routeChanges','单侧可达'],['recipeChanges','输入产出'],['activityChanges','配方启停'],
  ['staticOnly','仅静态图'],['runtimeOnly','仅运行时图'],['targets','目标变化'],['cycles','必需循环'],['tasks','任务条件'],
  ['questIssues','任务关系'],['auditStatic','仅静态审计'],['auditRuntime','仅运行时审计'],['phaseChanges','阶段变化'],
  ['machineCycles','设备回路'],['witnesses','首选路线'],['gapEvidence','无候选槽位证据'],['implicitCounts','省略数量 1']])add(a[key],title)
 for(const [key,items] of Object.entries(a.worldChanges))add(items,({structures:'多方块结构',mining:'采掘与遗迹',dimensions:'生成维度',drops:'掉落来源'})[key]||'世界来源 · '+key)
 findingList(box,rows)
}
function reportAudit(box,key){
 if(!audit){noteBox(box,'没有导入审计数据。');return}
 const probeLabel={CONFIRMED:'默认匹配',PARTIAL:'部分重叠实测',MATCHED:'机器输入匹配',UNVERIFIED:'待核实'}
 const status=r=>probeLabel[r.probe?.status]||(r.overlap==='exact'?'完全相同':'部分重叠')
 const reviewIds=new Set(audit.review?.map(r=>r.id))
 const results=key==='conflict'?conflicts:key==='yield'?[...gains,...ratios]:questFindings
 if(key==='conflict'){
  reportIntro(box,'两条配方存在共同输入。默认匹配只代表实测样本，机器输入匹配也不能证明完整加工成功。')
  const c=audit.conflicts
  if(c)metrics(box,[
   ['完全相同',c.exact,'输入完全重叠'],['部分重叠',c.partial,'至少一种共同输入'],
   ['默认匹配',results.filter(r=>r.probe?.status==='CONFIRMED').length,'服务端实测'],
   ['额外策略命中',c.blocking.length,`已解析 ${c.parsed} / ${c.total}`]
  ])
  const risk=audit.conflictImpact?.firstSource
  if(risk)fold(box,'首件影响试算 · 高风险 '+(risk.counts.high||0)+' 项',d=>{
   reportIntro(d,'仅统计直接产物，按物品去重，独立试算不计入阻断。')
   for(const [id,r] of Object.entries(risk.items)){
    resourceRow(d,id,{caption:({high:'高风险',review:'待核对',retained:'试算仍可达'})[r.status]})
   }
  },'evidenceSection')
 }else if(key==='yield'){
  reportIntro(box,'先列往返加工后出现净增殖的路线，再列同原料、同产物的倍率差异。含概率或标签产物的期望值需另行验证。')
  noteBox(box,`往返增殖 ${gains.length} 条 · 倍率差异 ${ratios.length} 条 · 已解析产量 ${audit.coverage.parsed} / ${audit.coverage.total}`)
 }else{
  reportIntro(box,'任务顺序是排查线索。待核对项仍有设备、掉落、数量或任务条件缺口，不能直接认定能跳过主线。')
  noteBox(box,`检查 ${audit.stats.testedEdges} 条前置，跳过 ${audit.stats.skippedEdges} 条 · 待核对 ${reviewIds.size} 项 · 专项旁路 ${auditRows('scenario').length} 项`)
  if(qr.unmapped.length)fold(box,'任务物品缺少来源 · '+qr.unmapped.length,d=>{
   for(const row of qr.unmapped)resourceRow(d,row.item,{caption:questTitle(row.quest)})
  },'evidenceSection')
  if(qr.issues?.length)rawEvidence(box,qr.issues,'任务关系与规则问题 · '+qr.issues.length)
 }
 const rows=results.map(r=>{
  const category=r.kind==='conflict'?status(r):reviewIds.has(r.id)?'待核对':kinds[r.kind]
  const title=r.process?[0,1].map(i=>processOutputs(r,i)).join(' / '):
   r.kind==='conflict'?r.outputs.map(([id,n])=>label(id)+' × '+n).join(' / '):label(r.item)
  const note=r.quest?questTitle(r.quest)+(r.parent?' · 前置 '+questTitle(r.parent):'') :
   r.domain?`${r.domain} · ${r.overlap==='exact'?'完全相同':'部分重叠'}`:
   r.kind==='cycle'?r.inputs.map(label).join(' → '):r.rates.join(' / ')
  const words=[...terms(r.item),...r.recipes,r.domain,r.scenario,r.parent,r.quest,...r.reviewReasons||[]]
  for(const x of r.inputs||[]){
   if(typeof x==='string')words.push(...terms(x))
   else if(x?.alts)words.push(...x.alts.flatMap(terms))
  }
  return {id:r.id,item:r.item,title,note,category,badge:category+(r.factor?' × '+Number(r.factor.toPrecision(5)):''),
   tone:reviewIds.has(r.id)||r.probe?.status==='UNVERIFIED'?'warn':'',words,draw:d=>{
    auditEvidence(d,r,id=>questDialog(id))
    if(r.verification)el('p',d,r.verification)
    if(r.probe)rawEvidence(d,r.probe,'查看探针样本')
    if(qKeys.length)btn(d,'在任务图中复核与管理白名单 ↗',()=>{
     questDialog(r.quest&&book[r.quest]?r.quest:qKeys[0])
     gateFilter='all'
     showAudit(null,localRules[r.id]?'ignored':reviewIds.has(r.id)?'review':r.kind,r.id)
     const card=side.querySelector('.auditItem')
     if(card){card.open=true;card.scrollIntoView({block:'start'})}
    },'reviewLink')
   }}
 })
 const priority=r=>blocking.has(r.id)?-2:r.category==='默认匹配'?-1:0
 rows.sort((a,b)=>priority(a)-priority(b))
 findingList(box,rows,{placeholder:'搜索任务、原料、产物、工艺或配方 ID'})
 if(key==='quest'&&audit.ignored?.length)fold(box,'已配置白名单 · '+audit.ignored.length,d=>{
  for(const r of audit.ignored)resourceRow(d,r.item,{caption:r.rule?.reason||r.id})
 },'evidenceSection')
}
function reportCoverage(box){
 const c=reportData.coverage
 reportIntro(box,'区分未完整解析的配方和已入图但没有候选原料的槽位。近似标签仅作提示，不会替代原料。')
 for(const [title,reference] of [['门禁基线',gate?.trend],['上次完成',gate?.cycles]]){
  const delta=reference?.coverage
  if(!delta)continue
  const name=title+' · '+reference.baseline
  if(delta.warning){noteBox(box,name+' · '+delta.warning);continue}
  fold(box,`${name} · 未完整解析记录 ${delta.before} → ${delta.total}`,p=>{
   noteBox(p,'变化仅供核对。移出可能是配方被删除，或证据和分类发生变化。')
   if(delta.types.length)rawEvidence(p,delta.types,'数量变化的配方类型 · '+delta.types.length)
   if(!delta.details)noteBox(p,'旧版参考仅记录类型汇总，无法逐配方核对。')
   for(const [kind,r] of Object.entries(delta.details||{})){
    const label={issues:'未完整解析配方',inputs:'无候选输入槽',machines:'设备未知的启用配方'}[kind]
    el('p',p,`${label} ${r.before} → ${r.total} · 新增 ${r.added.length} · 移出 ${r.removed.length} · 变化 ${r.changed.length}`)
    for(const [key,text] of [['added','新增'],['removed','移出'],['changed','变化']]){
     if(r[key].length)fold(p,text+' · '+r[key].length,d=>pageList(d,r[key],entry=>{
      const row=(entry.after||entry)[0]
      recipeEvidence(d,row.id,row.slot?'槽 '+row.slot:row.type)
      rawEvidence(d,entry,'查看覆盖变化')
     }))
    }
   }
  })
 }
 if(c){
  metrics(box,[
   ['原始记录',c.inputRecords,`已识别 ${fmt(c.recognizedRecords)} 条`],
   ['未完整解析',c.issues.length,`涉及 ${Object.keys(c.issuesByType).length} 种类型`],
   ['无候选输入槽',gaps.length,`优先核对 ${gaps.filter(r=>r.gap.triage==='review').length} 处`],
   ['未解析标签',Object.keys(c.unresolvedTags).length,'按标签名去重']
  ])
 }else noteBox(box,'未导入完整的归一化覆盖报告。')
 const rows=gaps.map(({id,index,gap:g})=>{
  const item=R[id]?.[2]?.[0]
  return {id,item,title:(item?label(item):id)+' · 槽 '+index+' · '+g.label,category:g.triageLabel||'优先核对',
   note:id,words:g.tags.map(t=>t.tag),draw:d=>{
    if(g.explanation)el('p',d,g.explanation)
    for(const t of g.tags)el('code',d,t.tag+' · '+(t.count===null?'未收录':t.count+' 个成员'))
    recipeEvidence(d,id)
    if(g.relatedRecipe)recipeEvidence(d,g.relatedRecipe,'相关配方')
    rawEvidence(d,g)
   }}
 })
 if(c){
  for(const [name,count] of Object.entries(c.unresolvedTags)){
   rows.push({id:name,title:'#'+name,category:'未解析标签',note:'引用 '+count+' 次',draw:d=>{
    for(const g of gaps)if(g.gap.tags.some(t=>t.tag==='#'+name))recipeEvidence(d,g.id)
    if(!d.childElementCount)el('p',d,'没有与此标签关联的无候选槽位。')
   }})
  }
  for(const [type,n] of Object.entries(c.issuesByType)){
   const problems=c.issues.filter(r=>r.type===type)
   rows.push({id:type,title:processName(type)+' · '+n+' 条',note:type,category:'未完整解析',words:problems.map(r=>r.id),
    draw:d=>pageList(d,problems,r=>{
     el('p',d,r.reason==='NO_OUTPUT'?'未识别产物':r.reason)
     recipeEvidence(d,r.id)
     if(r.keys)el('code',d,'字段 · '+r.keys.join('、'))
    })})
  }
 }
 findingList(box,rows,{placeholder:'搜索输入槽、标签、模组、配方类型或 ID'})
 evidenceSections(box,'coverage')
}
function reportWorld(box){
 reportIntro(box,'世界来源包含维度、采掘条件和遗迹记录。宽松图允许的探索路线仍可能受生成位置和采集工具限制。')
 if(reportData.drops){
  const n=pendingDrops.length
  noteBox(box,`待核对生物掉落 ${n} 种 · ${reportData.drops.strict?'已执行严格掉落检查':'未执行严格掉落检查'}`,dropBlock?'warn':'')
  for(const row of pendingDrops)resourceRow(box,row.item,{caption:row.entities.map(mobLabel).join('、')+' → '+row.targets.map(label).join('、')})
 }
 evidenceSections(box,'world')
 sectionHeading(box,'采掘与探索')
 const rows=[]
 for(const [id,m] of Object.entries(data.mining.sources||{})){
  const item=R[id]?.[2]?.[0]
  if(!item)continue
  rows.push({id,item,title:label(item),note:label('@dim/'+m.dimension)+' · '+m.block,words:[...terms(item),m.dimension,...Object.keys(m.sources||{})],
   category:id.startsWith('@salvage/')?'遗迹与探索':'自然采掘',draw:d=>{
    recipeEvidence(d,id)
    for(const [k,v] of Object.entries(m.sources||{}))el('code',d,k+(v?' · '+v:''))
    if(m.conditions?.length)el('p',d,m.conditions.join('、'))
   }})
 }
 findingList(box,rows,{placeholder:'搜索物品、结构、生成位置或维度'})
}
function reportTrials(box){
 reportIntro(box,'假设补入指定资源，观察能否启动产线、重制首件或解锁目标。试算不改变实际配方和门禁。')
 evidenceSections(box,'trial')
}
