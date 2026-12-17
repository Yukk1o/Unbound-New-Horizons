// Report data is independent of the active graph view and of local review notes.
const reportMain=$('reportMain'),reportPages=new Map()
const health=data.health||{},diff=data.runtime,gate=reportData.gate,paired=reportData.paired
const cycles=qr?.cycleGate||[],targets=Object.entries(health.targets||{}),firstCopies=Object.entries(qr?.firstCopy||{})
const gaps=Object.entries(health.inputGaps||{}).flatMap(([id,slots])=>
 Object.entries(slots).map(([index,gap])=>({id,index,gap})))
const auditRows=kind=>(audit?.active||[]).filter(r=>r.kind===kind)
const conflicts=auditRows('conflict'),ratios=auditRows('ratio'),gains=auditRows('cycle')
const questFindings=[...auditRows('bypass'),...auditRows('scenario'),...(audit?.review||[])]
const tagsChanged=Object.entries(diff?.tags||{}).flatMap(([kind,entries])=>
 Object.entries(entries).map(([name,change])=>({name,kind,...change})))
const rawCount=['changed','unverified','staticOnly','runtimeOnly'].reduce((n,key)=>n+(diff?.[key]?.length||0),tagsChanged.length)
const changeFor=id=>gate?.cycles?.dependencyChanges?.filter(x=>x.current===id)||[]
const blocking=new Map()
for(const [kind,ids] of Object.entries(gate?.trend?.blocking||{}))for(const id of ids)blocking.set(id,kind)
for(const id of gate?.strictBlocks||[]){
 if(!blocking.has(id))blocking.set(id,cycles.some(r=>r.id===id)?'dependency':gains.some(r=>r.id===id)?'cycle':'quest_cycle')
}
for(const id of gate?.conflictBlocks||[])if(!blocking.has(id))blocking.set(id,'conflict')
const pendingDrops=reportData.drops?.pending||[]
const dropBlock=reportData.drops?.strict&&pendingDrops.length>0
const reportBlocked=gate?.blocked||dropBlock
const reportStatus=reportBlocked?'未通过':gate?'已通过':'未执行门禁'
const reportIndex={
 overview:['检查概览','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
 cycles:['依赖循环','M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6 M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6',qr?.cycleGate?cycles.length+(gate?.questCycles?.length||0):null],
 target:['主线目标','M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18 M12 16a4 4 0 1 1 0-8 4 4 0 1 1 0 8',targets.length],
 first:['首件来源','M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',firstCopies.length],
 runtime:['配方对账','M3 7h17l-4-4 M21 17H4l4 4',diff?.status==='compared'?rawCount:null],
 paired:['双图对账','M3 4h7v16H3z M14 4h7v16h-7z'],
 conflict:['配方冲突','M3 6h3c5 0 6 12 12 12h3l-3-3 M3 18h3c5 0 6-12 12-12h3l-3 3',conflicts.length],
 yield:['倍率与增殖','M4 20V4 M4 20h16 M8 15l5-6 3 3 5-7',ratios.length+gains.length],
 quest:['任务旁路','M6 3h12v18H6z M9 9l2 2 4-5 M9 16h6',questFindings.length],
 coverage:['解析覆盖','M10 18a8 8 0 1 1 0-16 8 8 0 1 1 0 16 M16 16l6 6'],
 world:['世界与交互','M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0 M3 12h18 M12 3q-8 9 0 18 8-9 0-18'],
 trial:['启动试算','M7 3h10 M9 3v7L3 20h18l-6-10V3 M7 14h10']
}
const sectionFor=kind=>({dependency:'cycles',quest_cycle:'cycles',cycle:'yield',ratio:'yield',
 confirmed:'conflict',bypass:'quest',review:'quest',scenario:'quest',unsupported:'coverage'})[kind]||kind
const fmt=n=>Number(n).toLocaleString('zh-CN')
let activeReport='overview',activeScreen='recipes',questReturn='recipes',readingHash=false
const screens={recipes:['graphHeader','recipeMap'],quests:['questHeader','questMap'],report:['report','reportMain']}
function showScreen(screen){
 if(screen==='quests'&&activeScreen!=='quests'){
  questReturn=activeScreen
  $('qExit').textContent=questReturn==='report'?'返回报告':'返回配方图'
 }
 activeScreen=screen
 for(const [key,[header,body]] of Object.entries(screens)){
  $(header).hidden=key!==screen
  $(body).inert=key!==screen
 }
 const page=screen==='report'?activeReport:screen
 const nav=$('reportNav')
 const vertical=getComputedStyle(nav).flexDirection==='column'
 for(const b of nav.querySelectorAll('button')){
  if((b.dataset.page||b.dataset.screen)===page){
   b.setAttribute('aria-current','page')
   if(vertical){
    if(b.offsetTop<nav.scrollTop)nav.scrollTop=b.offsetTop
    else if(b.offsetTop+b.offsetHeight>nav.scrollTop+nav.clientHeight)nav.scrollTop=b.offsetTop+b.offsetHeight-nav.clientHeight
   }else{
    const left=b.offsetLeft,right=left+b.offsetWidth
    if(page==='overview'||page==='recipes'||page==='quests')nav.scrollLeft=0
    else if(left<nav.scrollLeft||right>nav.scrollLeft+nav.clientWidth)nav.scrollLeft=left-(nav.clientWidth-b.offsetWidth)/2
   }
  }else b.removeAttribute('aria-current')
 }
 const hash=screen==='report'&&page!=='overview'?'#report/'+page:'#'+screen
 if(!readingHash&&location.hash!==hash){
  try{history.pushState(null,'',hash)}catch{} // Some offline viewers restrict history.
 }
}
function invalidateReport(){
 reportPages.clear()
 reportMain.replaceChildren()
 if(activeScreen==='report')reportPage(activeReport)
}
function reportPage(key,search=''){
 if(!Object.hasOwn(reportIndex,key)||!$('reportNav').querySelector(`[data-page="${key}"]`))key='overview'
 const old=reportPages.get(activeReport)
 if(old){old.scroll=reportMain.scrollTop;old.body.hidden=true}
 activeReport=key
 showScreen('report')
 if(!reportPages.has(key)){
  const body=el('div',reportMain,null,'reportPage')
  body.dataset.page=key
  reportPages.set(key,{body,scroll:0})
  el('h1',body,reportIndex[key][0])
  const pages={overview:reportOverview,cycles:reportCycles,target:reportTargets,first:reportFirst,
   runtime:reportRuntime,paired:reportPaired,conflict:reportAudit,yield:reportAudit,quest:reportAudit,
   coverage:reportCoverage,world:reportWorld,trial:reportTrials}
  pages[key](body,key)
 }
 const page=reportPages.get(key)
 page.body.hidden=false
 reportMain.scrollTop=page.scroll
 if(search){
  const input=page.body.querySelector('.reportSearch')
  if(input){
   input.value=search
   const select=input.parentElement.querySelector('select')
   if(select)select.selectedIndex=0
   input.oninput()
   const matches=[...page.body.querySelectorAll('.finding')]
   const row=matches.find(d=>d.dataset.id===search)||matches[0]
   if(row){row.open=true;row.scrollIntoView({block:'nearest'})}
  }else{
   const resource=[...page.body.querySelectorAll('button[data-item]')].find(b=>b.dataset.item===search)
   if(resource){
    if(resource.getAttribute('aria-expanded')!=='true')resource.click()
    resource.scrollIntoView({block:'nearest'})
   }
  }
 }
}
function initReport(){
 const snapshot=data.diagnostics?.snapshot
 $('reportPack').textContent=data.pack
 $('reportSource').textContent=snapshot?.source==='runtime'?'运行时图':snapshot?.source?.startsWith('static')?'静态图':'配方图'
 const time=snapshot?.exportedAt||diff?.exportedAt||snapshot?.generatedAt
 if(time){
  const zone=/Z$|[+-]\d\d:\d\d$/.test(time)&&Number.isFinite(Date.parse(time))?' UTC':''
  const stamp=zone?new Date(time).toISOString().slice(0,19):String(time)
  $('reportTime').textContent='快照 · '+stamp.replace('T',' ')+zone
  $('reportTime').title=time
 }
 const nav=$('reportNav')
 function entry([title,d,count],action){
  const b=btn(nav,null,action)
  b.setAttribute('aria-label',title)
  b.title=count==null?title:title+' · '+fmt(count)
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg')
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true')
  const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d',d)
  icon.append(path);b.append(icon)
  el('span',b,title)
  if(count!=null)el('small',b,fmt(count))
  return b
 }
 el('small',nav,'浏览')
 entry(reportIndex.overview,()=>reportPage('overview')).dataset.page='overview'
 entry(['配方图','M3 3h6v6H3z M3 15h6v6H3z M15 9h6v6h-6z M9 6h3v12H9 M12 12h3'],()=>showScreen('recipes')).dataset.screen='recipes'
 if(qKeys.length)entry(['任务图','M5 3h6v6H5z M3 15h6v6H3z M15 15h6v6h-6z M8 9v3h10v3 M8 12H6v3'],()=>questDialog()).dataset.screen='quests'
 for(const key of Object.keys(reportIndex)){
  if(key==='overview')continue
  if(!qr&&['quest','first','conflict','yield'].includes(key))continue
  if(!data.health&&['target','trial'].includes(key))continue
  if(['cycles','runtime','coverage'].includes(key))el('small',nav,{cycles:'检查结果',runtime:'核对与审计',coverage:'来源证据'}[key])
  entry(reportIndex[key],()=>reportPage(key)).dataset.page=key
 }
 $('health').classList.toggle('hasBlock',!!reportBlocked)
 $('health').title='本图门禁 · '+reportStatus
 $('health').onclick=()=>reportPage(activeReport)
 const toggle=$('navToggle')
 function setCompact(compact){
  $('viewer').classList.toggle('navCompact',compact)
  toggle.setAttribute('aria-expanded',String(!compact))
  toggle.title=compact?'展开目录':'收起目录'
  toggle.setAttribute('aria-label',toggle.title)
 }
 setCompact(false)
 toggle.onclick=()=>setCompact(!$('viewer').classList.contains('navCompact'))
 $('qExit').onclick=()=>questReturn==='report'?reportPage(activeReport):showScreen('recipes')
 function readHash(){
  const [hash,key]=location.hash.split('/')
  readingHash=true
  try{
   if(hash==='#report')reportPage(key)
   else if(qKeys.length&&hash==='#quests')questDialog()
   else showScreen('recipes')
  }finally{readingHash=false}
 }
 window.addEventListener('hashchange',readHash)
 readHash()
}
function sectionHeading(box,title,count){
 const head=el('h2',box,title,'reportSub')
 if(count!=null)el('small',head,fmt(count))
 return head
}
function reportIntro(box,text){return el('p',box,text,'reportIntro')}
function noteBox(box,text,kind=''){return el('p',box,text,'reportNote '+kind)}
function statusPill(box,text,kind=''){return el('span',box,text,'reportPill '+kind)}
function metrics(box,stats){
 const group=el('div',box,null,'reportMetrics')
 for(const [name,num,detail,key] of stats){
  const row=key&&num!=='—'?btn(group,null,()=>reportPage(key)):el('div',group)
  el('span',row,name)
  el('strong',row,typeof num==='number'?fmt(num):num)
  el('small',row,detail)
 }
}
function trendRow(tbody,kind,title,trend){
 const delta=trend.changes[kind]
 const row=el('tr',tbody),panel=el('tr',tbody,null,'trendDetails')
 panel.hidden=true
 const box=el('td',panel)
 box.colSpan=6
 const section=sectionFor(kind)
 const ids={current:[...delta.added,...delta.retained],...delta,blocking:trend.blocking[kind]||[]}
 const names={current:'当前',added:'新增',retained:'延续',removed:'移出',blocking:'阻断'}
 const jump=id=>reportPage(section,kind==='runtime'?id.slice(id.indexOf('/')+1):id)
 let opened
 function toggle(button,key){
  const close=button===opened
  opened?.setAttribute('aria-expanded','false')
  box.replaceChildren()
  panel.hidden=close
  opened=close?null:button
  if(close)return
  button.setAttribute('aria-expanded','true')
  const head=el('div',box,null,'row')
  el('strong',head,`${title} · ${names[key]} ${ids[key].length} 项`,'fill')
  btn(head,'收起',()=>{toggle(button,key);button.focus()})
  if(key==='removed')el('p',box,'保留上次检查的名称和 ID。移出此分类不代表问题已解决。')
  pageList(box,ids[key],id=>{
   const value=gate.identities?.[kind]?.[id]
   const name=!value?id:kind==='runtime'?value:kind==='unsupported'?processName(id)+' · '+value+' 条':
    kind==='quest_cycle'?questTitle(value):label(value)
   const entry=key==='removed'?el('div',box,null,'trendEntry'):btn(box,null,()=>jump(id),'trendEntry')
   if(value)itemIcon(entry,value)
   el('b',entry,name)
   el('code',entry,id)
  },10)
 }
 btn(el('td',row),title,()=>reportPage(section))
 for(const [key,name] of Object.entries(names)){
  const n=ids[key].length,cell=el('td',row)
  if(!trend.baseline&&!['current','blocking'].includes(key)){cell.textContent='—';continue}
  if(!n){cell.textContent='0';continue}
  const b=btn(cell,fmt(n),()=>toggle(b,key),'trendCount '+key)
  b.setAttribute('aria-expanded','false')
  b.setAttribute('aria-label',`${title} · ${name} ${n} 项`)
 }
}
// 阻断项的人话说明：[这是什么, 建议怎么办]。键的书写顺序就是概览里的排列顺序。
const KIND_GUIDE={
 target:['主线要求的物品，按现有配方玩家做不出来。','点开查看缺了哪个前置，补上配方或来源。'],
 dependency:['做甲要先有乙，做乙又要先有甲，在核实到别的来源之前，玩家两个都拿不到。','给环里任一物品补一个外部来源，例如掉落、交易或世界生成。'],
 quest_cycle:['几个任务互为前置绕成了圈，玩家一个都接不了。','去掉圈里的某一条前置关系。'],
 confirmed:['两个配方用同样的输入，机器默认只做其中一个，另一个可能永远做不出。','改掉其中一个配方的输入，或删掉多余的配方。'],
 cycle:['物品来回加工后越变越多，可以无限刷。','核对这两步的产量和概率，让来回一圈不再赚。'],
}
function blockGroups(box){
 const order=Object.keys(KIND_GUIDE),groups=new Map()
 for(const [id,kind] of blocking)groups.set(kind,[...(groups.get(kind)||[]),id])
 const rank=kind=>order.includes(kind)?order.indexOf(kind):order.length
 const entries=[...cycles,...(gate?.questCycles||[]),...(audit?.active||[])]
 let step=0
 for(const [kind,ids] of [...groups].sort((a,b)=>rank(a[0])-rank(b[0]))){
  const card=el('section',box,null,'blockGroup')
  const head=el('h2',card,null,'blockHead')
  el('i',head,String(++step))
  el('span',head,gate.labels[kind]||kind)
  el('small',head,fmt(ids.length)+' 项')
  const guide=KIND_GUIDE[kind]
  if(guide){
   el('p',card,guide[0])
   el('p',card,'怎么办：'+guide[1],'blockFix')
  }
  const list=el('div',card)
  pageList(list,ids,id=>{
   const r=entries.find(row=>row.id===id)
   const row=btn(list,null,()=>reportPage(sectionFor(kind),id),'blockLink')
   const item=r?.item||id
   el('b',row,kind==='quest_cycle'?questTitle(item):label(item))
   const changes=changeFor(id)
   if(changes.length){
    const c=changes[0]
    const removed=c.removedUnreachable?.length
    el('span',row,`循环组 ${c.before} → ${c.after} 个节点`+(removed?`，移出的节点中 ${removed} 个仍不可达`:''))
   }else if(r?.verification)el('span',row,r.verification)
   el('small',row,'查看证据 →')
  },3)
 }
}
function reportOverview(box){
 const verdict=el('div',box,null,'reportVerdict '+(reportBlocked?'failed':gate?'passed':'inactive'))
 const verdictHead=el('div',verdict,null,'verdictHead')
 el('strong',verdictHead,'本图门禁'+(gate||dropBlock?' · '+reportStatus:'尚未执行'))
 if(gate)statusPill(verdictHead,gate.mode==='incremental'?'增量检查':'严格检查')
 if(gate?.trend?.baseline)el('span',verdictHead,'基线 '+gate.trend.baseline)
 if(!gate)el('p',verdict,'当前导出包含分析结果。运行循环门禁后，此处会显示阻断原因和基线变化。')
 if(gate&&!reportBlocked)el('p',verdict,'本图没有触发当前门禁。待核对项和其他 CI 阶段请分别查看。')
 if(blocking.size){
  el('p',verdict,`共有 ${fmt(blocking.size)} 项需要处理。按下面的编号从上往下看，点任意一项查看证据。`)
  blockGroups(verdict)
 }
 if(gate?.probeFailure)noteBox(verdict,gate.probeFailure,'warn')
 if(dropBlock)btn(verdict,'严格掉落检查未通过 · '+pendingDrops.length+' 种物品 →',()=>reportPage('world'),'blockLink')
 if(diff?.stale||diff?.probeWarning)noteBox(box,diff.probeWarning||'本地脚本比服务端快照新，需重新导出核对。','warn')
 const inaccessible=targets.filter(([,ok])=>!ok).length
 const confirmed=conflicts.filter(r=>r.probe?.status==='CONFIRMED').length
 metrics(box,[
  ['必需依赖循环',qr?.cycleGate?cycles.length:'—',qr?.cycleGate?'检查环内首件来源':'未导入循环检查','cycles'],
  ['主线不可达',targets.length?`${inaccessible} / ${targets.length}`:'—',`常规图可达 ${fmt(Object.keys(data.views.graph).length)} 项`,'target'],
  ['配方对账差异',diff?.status==='compared'?rawCount:'—',diff?.status==='compared'?`内容 ${diff.changed.length} · 无法核对 ${diff.unverified.length}`:'未导入同次对账','runtime'],
  ['配方冲突',audit?conflicts.length:'—',audit?`实测默认匹配 ${confirmed} 对`:'未导入审计','conflict']
 ])
 const trend=gate?.trend
 if(trend){
  const head=sectionHeading(box,'检查明细')
  el('span',head,trend.baseline?'与基线 '+trend.baseline+' 对比':'全量结果 · 无对比基线')
  const table=el('table',box,null,'reportTable')
  const tr=el('tr',el('thead',table))
  for(const k of ['检查项目','当前','新增','延续','移出','阻断'])el('th',tr,k)
  const tbody=el('tbody',table)
  for(const [kind,title] of Object.entries(gate.labels)){
   if(trend.changes[kind])trendRow(tbody,kind,title,trend)
  }
  reportIntro(box,'点击数字查看检查 ID。移出可能来自分类变化、豁免或证据更新。阻断列只统计基线检查，独立策略与探针结果见页首。')
 }else{
  sectionHeading(box,'本次分析')
  reportIntro(box,'从目录选择要核对的内容。点击物品可逐层展开配方，保留当前报告位置。')
 }
 if(reportData.snapshotSha256)fold(box,'查看快照标识',d=>el('code',d,reportData.snapshotSha256),'evidenceSection')
}
