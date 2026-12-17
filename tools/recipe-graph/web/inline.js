// Resource previews share the same slot and route selection as the canvas.
// The view is explicit: opening a report must not change the graph's scenario.
const availableIn=(view,item)=>Object.hasOwn(data.views[view],item)
const externalSource=(item,view)=>data.views[view][item]===null
const sourceConditions=(item,view)=>view==='graph'&&externalSource(item,view)
 ?data.diagnostics?.chosen?.[item]||[]:[]
function slotItem(slot,rid,index,view,preferred,usage=false){
 const recorded=view==='graph'&&preferred&&data.views.graph[preferred]===rid
  ?data.diagnostics?.chosen?.[preferred]?.[index]:null
 return [usage&&preferred,recorded].find(x=>x&&slot.alts.includes(x))||
  slot.alts.find(x=>availableIn(view,x))||slot.alts[0]||slot.raw?.[0]||'空槽'
}
function toolRole(type,rid){
 if(type==='recipe_graph:water_wash')return '水环境'
 if(type==='recipe_graph:upgrade')return '采回工具'
 if(data.health?.fireCrafting?.[rid])return '触发方式'
 if(data.mining.sources?.[rid])return '采掘条件'
 return type==='recipe_graph:build'?'成型工具':'工具或催化剂'
}
function slotRole(slot,rid,index,id){
 const type=R[rid][0], amounts=data.inputCounts?.[rid]?.[index]
 const count=amounts?amounts[id]:slot.count
 const role=slot.machine?'机器前置':slot.tool?toolRole(type,rid):
  id.startsWith('@surface/')?'世界条件':id.startsWith('@dim/')?'所在维度':type==='recipe_graph:build'?'建造材料':'原料'
 const qty=slot.tool&&type==='recipe_graph:water_wash'?' · 不消耗':count?
  (slot.unit?' · '+count+' '+slot.unit:' × '+count):amounts?' · 用量待核实':''
 return role+qty+(slot.alts.length>1?' · '+slot.alts.length+' 选一':'')
}
function outputRole(rid,id){
 const [,,,chances,fluids,n]=R[rid],chance=chances?.[id]
 const count=fluids?.[id]?fluids[id]+' mB':n>1?processQty(id,n):''
 return '产出'+(count?' · '+count:'')+(chance!=null&&chance<1?' · '+Number((chance*100).toFixed(2))+'%':'')
}
function sourceIds(item,view){
 const ids=[...(P.get(item)||[])]
 const rank=id=>id===data.views[view][item]?-1:reason(id,view)==='可用'?0:1
 const weights=new Map(ids.map(id=>[id,rank(id)]))
 ids.sort((a,b)=>weights.get(a)-weights.get(b))
 // A null witness represents an actual source, even if recycling recipes
 // also happen to produce this item. Keep those alternatives selectable.
 if(externalSource(item,view))ids.unshift(null)
 return ids
}
function sourceNote(item,view){
 if(externalSource(item,view)){
  if(view==='graph'){
   const phase=data.diagnostics?.phases?.[item]
   return ['已设为基础来源','宽松图假定可取得','已接受的生物掉落','待确认的生物掉落'][phase]||'外部来源'
  }
  return '场景来源或生物掉落'
 }
 if(!P.has(item)){
  const evidence=data.health?.evidence
  if(evidence?.removedMachines?.[item]||evidence?.removedTravel?.[item])return '已移除配方，未推导出其他入口'
  return data.drops[item]?.length?'生物来源有待核对':'未找到生产配方'
 }
 return ''
}
function fold(parent,title,openBody,cls=''){
 const d=el('details',parent,null,cls)
 const summary=el('summary',d,title)
 d.addEventListener('toggle',()=>{
  if(d.open&&!summary.nextElementSibling)openBody(el('div',d))
 })
 return d
}
function pageList(parent,values,make,limit=16){
 let offset=0
 function next(){
  for(const value of values.slice(offset,offset+limit))make(value)
  offset+=limit
  if(offset<values.length){
   const more=btn(parent,'继续显示 · 还剩 '+(values.length-offset)+' 项',()=>{more.remove();next()},'loadMore')
  }
 }
 next()
}
function openOnGraph(item,rid,view){
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close()
 showScreen('recipes')
 go(item,rid,view)
}
function resourceList(parent,items,view='graph',path=[]){
 const unique=[...new Set(items)]
 const filter=unique.length>12?el('input',parent,null,'inlineFilter'):null
 const list=el('div',parent,null,'resourceList')
 function update(){
  list.replaceChildren()
  const q=filter?.value.trim().toLowerCase()
  const found=q?unique.filter(x=>terms(x).some(s=>s.includes(q))):unique
  if(!found.length)el('p',list,unique.length?'没有匹配的物品':'无候选物品')
  pageList(list,found,x=>resourceRow(list,x,{view,path}),12)
 }
 if(filter){
  filter.type='search'
  filter.placeholder='筛选 '+unique.length+' 项 · 名称或 ID'
  filter.setAttribute('aria-label',filter.placeholder)
  filter.oninput=update
 }
 update()
}
function resourceRow(parent,id,{title,rid,view='graph',path=[],caption}={}){
 const row=btn(parent,title||label(id),null,'resourceRow')
 row.title=id
 if(caption)el('small',row,caption)
 bindPreview(row,id,{rid,view,path})
 return row
}
function bindPreview(button,id,{rid,view='graph',path=[],members,inputs}={}){
 button.classList.add('previewTrigger')
 itemIcon(button,id)
 button.setAttribute('aria-expanded','false')
 button.dataset.item=id
 let pane
 button.onclick=()=>{
  if(!pane){
   pane=document.createElement('div')
   pane.className='resourcePreview'
   button.after(pane)
   if(members)resourceList(pane,members,view,path)
   else previewResource(pane,id,rid,view,path,inputs)
  }else pane.hidden=!pane.hidden
  button.setAttribute('aria-expanded',String(!pane.hidden))
 }
 return button
}
function previewResource(pane,id,rid,view='graph',path=[],inputs){
 const head=el('div',pane,null,'previewHead')
 itemIcon(head,id)
 el('strong',head,label(id))
 const reachable=availableIn(view,id)
 el('small',head,reachable?'可达':'未推导出',reachable?'ok':'bad')
 const recipes=sourceIds(id,view)
 let current=recipes.includes(rid)?rid:recipes[0]
 btn(head,'在图中定位 ↗',()=>openOnGraph(id,current,view),'locate')
 el('code',pane,id)
 if(path.includes(id)){
  el('p',pane,'回到上游的「'+label(id)+'」，这条分支在此停止。','loopNote')
  return
 }
 const nextPath=path.concat(id), mobs=data.drops[id]||[]
 if(mobs.length){
  fold(pane,'生物来源 · '+mobs.length,box=>{
   pageList(box,mobs,m=>{
    const dims=data.mobDimensions?.[m]||[]
    el('p',box,mobLabel(m)+' · '+(dims.map(d=>label('@dim/'+d)).join(' / ')||'维度待核对'))
    showDropEntries(box,data.dropCounts?.[m]?.[id])
   })
  })
 }
 if(sales.has(id))fold(pane,'交易样本 · '+sales.get(id).length,box=>{
  el('p',box,'交易样本不计入可达性，需另查职业和付款条件。')
  pageList(box,sales.get(id),offer=>{
   el('p',box,offer.merchant+' · '+offer.costs.map(([item,n])=>label(item)+' × '+n).join(' + ')+' → '+label(id)+' × '+offer.result[1])
  })
 })
 if(recipes.length>1){
  const select=el('select',pane,null,'previewSelect')
  select.setAttribute('aria-label',label(id)+'的来源配方')
  for(const [i,key] of recipes.entries()){
   const text=key===null?sourceNote(id,view):`${processName(R[key][0])} · ${reason(key,view)} · ${key}`
   select.add(new Option(`${i+1}/${recipes.length} · ${text}`,key??''))
  }
  select.value=current??''
  select.onchange=()=>{current=select.value||null;show()}
 }
 const body=el('div',pane,null,'inlineRecipe')
 function show(){
  body.replaceChildren()
  if(!current){
   el('p',body,sourceNote(id,view),'previewNote')
   for(const item of sourceConditions(id,view))resourceRow(body,item,{view,path:nextPath,caption:'来源前置'})
   return
  }
  const [kind,,outputs]=R[current]
  const slots=slotsOf(current,view)
  const chosen=slots.map((slot,index)=>{
   const witness=current===rid&&inputs?.[index]
   return witness&&slot.alts.includes(witness)?witness:slotItem(slot,current,index,view,id)
  })
  const status=reason(current,view,chosen)
  const method=el('div',body,null,'previewHead')
  el('b',method,processName(kind))
  el('small',method,status,status==='可用'?'ok':'bad')
  el('code',body,current)
  const source=data.diagnostics?.sources?.[current]||current
  const origin=data.diagnostics?.origins?.[source]
  if(origin?.file||origin?.jar)el('code',body,origin.file||origin.jar)
  const blocked=data.health?.blockedRecipes?.[current]
  if(blocked)el('p',body,blocked,'loopNote')
  const mine=data.mining.sources?.[current]
  if(mine)el('p',body,label('@dim/'+mine.dimension)+' · '+label(mine.block))
  const structure=kind==='recipe_graph:build'&&current.slice(7)
  if(structure&&buildings[structure])fold(body,'查看分层建造图',box=>showStructure(box,structure,view,nextPath))
  const actual=outputs.map(x=>label(x)+outputRole(current,x).slice(2)).join('、')
  if(outputs.length>1||actual!==label(id))el('p',body,'产出 · '+actual)
  if(!slots.length)el('p',body,data.health?.zeroInputDecisions?.recipes?.[current]?.reason||'未列出输入槽')
  for(const [index,slot] of slots.entries()){
   const x=chosen[index]
   if(!slot.alts.length){
    el('p',body,'无候选项 · '+(slot.raw?.join(' / ')||'空槽'),'loopNote')
    continue
   }
   const row=resourceRow(body,x,{view,path:nextPath,caption:slotRole(slot,current,index,x)})
   if(!availableIn(view,x))row.classList.add('unavailable')
   if(slot.alts.length>1)fold(body,'换看其他候选 · '+(slot.alts.length-1),
    box=>resourceList(box,slot.alts.filter(a=>a!==x),view,nextPath),'otherInputs')
  }
 }
 show()
}
