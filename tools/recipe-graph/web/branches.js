// A path identifies a slot occurrence. Two branches using the same item may
// intentionally use different recipes, ingredients and expansion states.
const compactTree=()=>matchMedia('(max-width:53.125rem)').matches
const cardHeight=100,rowStep=118
let cardWidth=244,colStep=296
let diagram,expanded=new Map(),alternatives=new Map(),lastCompact,canvasWidth,canvasHeight
function branchState(){
 return {expanded,alternatives,x,y,z,compact:compactTree(),top:canvas.scrollTop,scroll:document.querySelector('aside').scrollTop}
}
function paintRecipe(inputs,process,outputs,state){
 diagram={inputs,process,outputs}
 expanded=state?.expanded||new Map()
 alternatives=state?.alternatives||new Map()
 repaintBranches()
 if(state&&state.compact===compactTree()){
  x=state.x;y=state.y;z=state.z;transform()
  canvas.scrollTop=state.top
 }else canvas.scrollTop=0
}
function pruneBranch(key){
 expanded.delete(key)
 for(const map of [expanded,alternatives]){
  for(const k of map.keys())if(k.startsWith(key+'/'))map.delete(k)
 }
}
function branchChoices(n){
 if(n.side<0)return sourceIds(n.id,mode)
 const choices=[...(C.get(n.id)||[])]
 const weights=new Map(choices.map(k=>[k,reason(k)==='可用'?0:1]))
 return choices.sort((a,b)=>weights.get(a)-weights.get(b))
}
function toggleBranch(n){
 if(expanded.has(n.key))pruneBranch(n.key)
 else{
  const choices=n.loop||n.mob||n.slot?.alts.length===0?[]:branchChoices(n)
  expanded.set(n.key,{rid:choices[0],choices})
 }
 repaintBranches(n.key)
}
function switchBranch(n,ingredient=false){
 const info=expanded.get(n.key)
 const list=ingredient?n.slot.alts:info.choices
 const active=ingredient?n.id:info.rid
 const title=ingredient?'选择原料':n.side<0?'选择来源':'选择用途'
 const options=$('options')
 $('heading').textContent=title+' · '+list.length
 options.replaceChildren()
 el('p',options,label(n.id)+' · 只更换这条分支')
 const input=el('input',options,null,'inlineFilter')
 input.type='search';input.placeholder=ingredient?'筛选名称或 ID':'筛选物品、工艺或配方 ID'
 input.setAttribute('aria-label',input.placeholder)
 const results=el('div',options)
 const items=rid=>rid===null?sourceConditions(n.id,mode):n.side<0?slotsOf(rid).map((s,i)=>slotItem(s,rid,i,mode,n.id)):R[rid][2]
 function refresh(){
  results.replaceChildren()
  const q=input.value.trim().toLowerCase()
  const found=q?list.filter(id=>{
   if(id===null)return sourceNote(n.id,mode).includes(q)||items(id).some(x=>terms(x).some(t=>t.includes(q)))
   if(terms(id).some(s=>s.includes(q)))return true
   return !ingredient&&[R[id][0],...items(id)].some(x=>terms(x).some(s=>s.includes(q)))
  }):list
  if(!found.length)el('p',results,'没有匹配项')
  pageList(results,found,id=>{
   const status=id===null?'推导来源':ingredient?(has(id)?'可达':'未推导出'):reason(id)
   const b=btn(results,null,()=>{
    $('dialog').close()
    if(active===id)return
    pruneBranch(n.key)
    if(ingredient){
     alternatives.set(n.key,id)
     const replacement={...n,id,loop:n.path.includes(id)}
     if(!info)return repaintBranches(n.key)
     toggleBranch(replacement)
    }else{
     expanded.set(n.key,{...info,rid:id})
     repaintBranches(n.key)
    }
   },'entry'+(active===id?' active':''))
   el('small',b,status,['可达','可用','推导来源'].includes(status)?'ok':'bad')
   el('b',b,(active===id?'当前 · ':'')+(id===null?sourceNote(n.id,mode):ingredient?label(id):processName(R[id][0])))
   itemIcon(b,id===null?n.id:ingredient?id:R[id][2][0])
   if(!ingredient){
    const names=items(id).map(label)
    el('p',b,names.slice(0,5).join(n.side<0?' + ':'、')+(names.length>5?' 等 '+names.length+' 项':''))
   }
   el('code',b,id??n.id)
  })
 }
 input.oninput=refresh;refresh()
 $('dialog').showModal()
}
function inspectBranch(n){
 const box=$('options')
 box.replaceChildren()
 if(n.mob)return choose('该生物的关联资源',Object.keys(data.drops).filter(k=>data.drops[k].includes(n.id)))
 if(n.process&&!R[n.sub]){
  $('heading').textContent=n.id
  el('p',box,n.sub)
  showDropEntries(box,data.dropCounts?.[selected]?.[focusId])
 }else{
  const branch=n.process?n:n.side<0?n.children[0]:null
  const rid=branch?.process?branch.sub:null
  const output=n.parent?.id||focusId
  const id=n.process?(R[rid][2].includes(output)?output:R[rid][2][0]):n.id
  $('heading').textContent=n.process?'配方详情':'物品详情'
  if(id)previewResource(box,id,rid,mode,[],branch?.inputs)
  else el('code',box,rid)
 }
 $('dialog').showModal()
}
function branchProcess(rid,inputs){
 return {inputs,role:reason(rid,mode,inputs)}
}
function terminal(n){
 if(n.loop)return {title:'此分支形成回环',note:'本路径已出现 '+label(n.id),loop:true}
 if(n.mob)return {title:mobLabel(n.id),note:data.mobDimensions?.[n.id]?.map(d=>label('@dim/'+d)).join(' / ')||'生成维度待核对'}
 if(n.slot?.alts.length===0)return {title:'输入槽缺少候选项',note:n.slot.raw.join(' / ')}
 if(n.side>0)return {title:'未找到后续用途',note:'查看物品来源和其他证据'}
 const mobs=data.drops[n.id]||[]
 return {title:sourceNote(n.id,mode)||'未记录生产配方',
  note:mobs.length?mobLabel(mobs[0])+(mobs.length>1?' 等 '+mobs.length+' 种生物':''):
   sales.has(n.id)?'有交易样本，未计入可达性':'查看物品详情'}
}
function buildBranch(item,side,key,path){
 const id=alternatives.get(key)||item.id
 const n={...item,id,key,path,side,loop:path.includes(id),children:[]}
 if(item.slot){
  n.role=slotRole(item.slot,item.rid,item.index,id)
  n.blocked=!has(id)
 }else n.blocked??=!has(id)
 const info=expanded.get(key)
 if(!info)return n
 const rid=info.rid
 if(!rid){
  const conditions=rid===null?sourceConditions(id,mode):[]
  n.children.push({...terminal(n),key:key+'/end',end:true,parent:n,
   children:conditions.map((x,i)=>buildBranch({id:x,role:'来源前置'},side,key+'/'+i,path.concat(id)))})
  return n
 }
 const next=path.concat(id),[type,,outs]=R[rid]
 const more=side<0?slotsOf(rid).map((slot,index)=>({
  id:slotItem(slot,rid,index,mode,id),slot,rid,index,machine:slot.machine
 })):outs.map(x=>({id:x,role:outputRole(rid,x)}))
 const children=more.map((child,i)=>buildBranch(child,side,key+'/'+i,next))
 const inputs=side<0?children.map(c=>c.id):slotsOf(rid).map((s,i)=>slotItem(s,rid,i,mode,id,true))
 n.children.push({id:type,...branchProcess(rid,inputs),process:true,sub:rid,parent:n,
  key:key+'/recipe',children,otherInputs:side>0?inputs.filter(x=>x!==id).length:0})
 return n
}
function choiceButton(node,parent){
 const info=parent&&expanded.get(parent.key)
 if(!info||info.choices.length<2)return
 node.classList.add('choice')
 const choice=btn(node,(parent.side<0?'来源 ':'用途 ')+(info.choices.indexOf(info.rid)+1)+' / '+info.choices.length+' ▾',
  ()=>switchBranch(parent),'pickRecipe')
 choice.title='更换这条分支的配方'
}
function showCard(n,depth){
 const node=el('div',world,null,'graphCard')
 node.dataset.key=n.key
 node.style.left=n.x+'px';node.style.top=n.y+'px'
 node.style.setProperty('--level',Math.min(5,depth))
 const action=n.end?()=>inspectBranch(n.parent):n.process?()=>inspectBranch(n):()=>toggleBranch(n)
 const css=n.end?' end'+(n.loop?' loop':''):n.process?' process':
  (n.id===focusId?' chosen':'')+(n.machine?' machine':'')+(n.blocked?' missing':'')
 const b=btn(node,null,action,'node'+css)
 if(n.end){
  el('small',b,n.loop?'停止展开':n.children.length?'来源条件':'分支终点')
  el('b',b,n.title);el('code',b,n.note)
  b.title=n.note;b.setAttribute('aria-label',n.title+' · '+n.note+' · 查看详情')
  choiceButton(node,n.parent)
  return
 }
 const name=n.mob?mobLabel(n.id):n.process?processName(n.id):label(n.id)
 const role=(n.loop?'回环 · ':'')+n.role+(n.blocked?' · 不可用':'')+(n.otherInputs?' · 另需 '+n.otherInputs+' 项':'')
 el('small',b,role);el('b',b,name);el('code',b,n.sub||n.id)
 b.title=[name,n.sub||n.id,role].join(' · ')
 if(n.process){
  b.dataset.recipe=n.sub
  b.setAttribute('aria-label','查看配方详情 · '+b.title)
  choiceButton(node,n.parent)
  return
 }
 const active=expanded.has(n.key),dir=n.side<0?'来源':'用途'
 if(!n.mob)itemIcon(b,n.id)
 b.dataset.item=n.id
 b.setAttribute('aria-expanded',String(active))
 b.setAttribute('aria-label',(active?'收起':'展开')+dir+' · '+b.title)
 b.title+=' · '+(active?'收起':'展开')+dir
 el('span',b,active?'−':'＋','branchToggle').setAttribute('aria-hidden','true')
 const tools=el('div',node,null,'nodeTools')
 if(n.slot?.alts.length>1)btn(tools,'换料',()=>switchBranch(n,true)).title='切换候选原料'
 btn(tools,'详情',()=>inspectBranch(n)).title='查看'+name+'的配方与证据'
}
function drawEdge(svg,from,to){
 const path=document.createElementNS(svg.namespaceURI,'path')
 const a=from.x+cardWidth,b=from.y+cardHeight/2,c=to.x,d=to.y+cardHeight/2
 const blocked=from.blocked||to.blocked||[from,to].some(n=>n.process&&!['已登记','可用'].includes(n.role))
 const bend=(c-a)*.6
 path.setAttribute('d',`M${a} ${b} C${a+bend} ${b} ${c-bend} ${d} ${c} ${d}`)
 path.setAttribute('fill','none')
 path.setAttribute('stroke',blocked?'#c87c63':from.machine||to.machine?'#728ec1':'#608e84')
 path.setAttribute('stroke-width','2')
 path.setAttribute('marker-end','url(#arrow)')
 if(blocked)path.setAttribute('stroke-dasharray','5 5')
 svg.append(path)
}
function fit(auto=false){
 if(!W||!H||compactTree())return
 const pad=76
 const scale=Math.min(1.12,(canvas.clientWidth-48)/W,(canvas.clientHeight-pad)/H)
 z=Math.max(auto===true ? .73 : .04,scale)
 x=(canvas.clientWidth-W*z)/2;y=(canvas.clientHeight-H*z)/2
 transform()
}
function repaintBranches(key){
 if(!diagram)return
 const compact=compactTree(),before=world.querySelector(`[data-key="${key}"]`)
 const anchor=before?.getBoundingClientRect()
 $('branchBar').hidden=!expanded.size&&!alternatives.size
 $('foldOne').disabled=!expanded.size
 const bounds=canvas.getBoundingClientRect()
 canvasWidth=canvas.clientWidth;canvasHeight=canvas.clientHeight
 // Preserve all three initial columns when the two side panels narrow the canvas.
 const gap=Math.max(32,Math.min(52,Math.round(canvasWidth/15)))
 cardWidth=Math.max(208,Math.min(244,Math.floor(((canvasWidth-40)/.78-2*gap)/3)))
 colStep=cardWidth+gap
 world.style.setProperty('--card-width',cardWidth+'px')
 const {inputs,process,outputs}=diagram
 const start={...process,key:'root',x:0,y:0}
 const inputPath=tab===0&&outputs.some(n=>n.id===focusId)?[focusId]:[]
 const left=inputs.map((n,i)=>buildBranch(n,-1,'i'+i,inputPath))
 const right=outputs.map((n,i)=>buildBranch(n,1,'o'+i,tab===1?[focusId]:[]))
 if(process&&R[process.sub])Object.assign(start,branchProcess(process.sub,left.map(n=>n.id)))
 const cards=[],edges=[]
 // Each subtree gets a disjoint vertical interval. Left and right sides
 // share only the central process, so neither side stretches the other.
 function measure(group){
  let size=0
  for(const n of group){
   n.span=Math.max(1,measure(n.children))
   size+=n.span
  }
  return size
 }
 function place(group,col,top,parent){
  for(const n of group){
   n.x=col*colStep;n.y=(top+n.span/2)*rowStep
   cards.push(n)
   if(parent)edges.push(col<0?[n,parent]:[parent,n])
   place(n.children,col+Math.sign(col),top,n)
   top+=n.span
  }
 }
 if(process)cards.push(start)
 place(left,-1,-measure(left)/2,process&&start)
 place(right,1,-measure(right)/2,process&&start)
 const xs=cards.map(n=>n.x),ys=cards.map(n=>n.y)
 const minX=Math.min(...xs),minY=Math.min(...ys)
 W=Math.max(...xs)-minX+cardWidth;H=Math.max(...ys)-minY+cardHeight
 world.replaceChildren()
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.id='edges'
 svg.innerHTML='<defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#608e84"/></marker></defs>'
 if(!compact)world.append(svg)
 for(const n of cards){
  n.x-=minX;n.y-=minY
  showCard(n,n.parent?n.key.split('/').length*2-3:(n.key.split('/').length-1)*2)
 }
 if(!compact)for(const [a,b] of edges)drawEdge(svg,a,b)
 if(lastCompact!==compact){
  canvas.scrollTop=0;canvas.scrollLeft=0;lastCompact=compact
 }
 const target=world.querySelector(`[data-key="${key}"]`)
 if(!key||!target||!anchor){fit(true);return}
 if(compact){
  canvas.scrollTop+=target.getBoundingClientRect().top-anchor.top
  if(expanded.has(key))canvas.scrollTop+=anchor.top-bounds.top-14
 }else{
  const n=cards.find(c=>c.key===key)
  if((!expanded.size||W*.73<=bounds.width-32&&H*.73<=bounds.height-76)&&z<=1.12)fit(true)
  else{
   const margin=20
   let left=anchor.left-bounds.left
   if(expanded.has(key)&&z<=1.12)z=Math.min(z,Math.max(.82,(bounds.width-44)/(3*colStep+cardWidth)))
   if(expanded.has(key)){
    // Keep the clicked item and its immediate children on screen even in
    // deep trees. Preserve explicit zoom instead of fitting to tiny labels.
    const extent=(n.children[0]?.children?.length?2:1)*colStep*z
    left=n.side<0?Math.max(left,margin+extent):Math.min(left,bounds.width-margin-extent-cardWidth*z)
   }
   x=Math.max(margin,Math.min(bounds.width-margin-cardWidth*z,left))-n.x*z
   y=Math.min(bounds.height-62-cardHeight*z,Math.max(20,anchor.top-bounds.top))-n.y*z
   transform()
  }
 }
 target.querySelector('button').focus({preventScroll:true})
}
$('foldOne').onclick=()=>{
 const key=Array.from(expanded.keys()).pop()
 if(key){pruneBranch(key);repaintBranches(key)}
}
$('foldAll').onclick=()=>{
 expanded.clear();alternatives.clear();repaintBranches()
 canvas.scrollTop=0
}
