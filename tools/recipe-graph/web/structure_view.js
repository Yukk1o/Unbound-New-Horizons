const buildings=data.structures||{}
const portNames={item_input_bus:'物品输入总线',item_output_bus:'物品输出总线',energy_input_hatch:'能量输入仓',energy_output_hatch:'能量输出仓',fluid_input_hatch:'流体输入仓',fluid_output_hatch:'流体输出仓'}
function buildingList(){
 const panel=$('options')
 panel.replaceChildren()
 $('heading').textContent='多方块结构 · '+Object.keys(buildings).length
 for(const [key,s] of Object.entries(buildings)){
  const id='@built/'+key
  const b=resourceRow(panel,id,{title:label(id)+' · '+s.size.join(' × '),rid:'@build/'+key})
  el('small',b,s.disabled?'含基岩':Object.hasOwn(data.views.graph,id)?'可达':'缺前置',!s.disabled&&Object.hasOwn(data.views.graph,id)?'ok':'bad')
  el('code',b,key)
 }
 $('dialog').showModal()
}
$('buildings').hidden=!Object.keys(buildings).length
$('buildings').onclick=buildingList
function showStructure(panel,key,view=mode,path=[]){
 const info=buildings[key],parts=Object.keys(info.parts)
 const slots=R['@build/'+key][1]
 const box=el('div',panel,null,'plan')
 el('h2',box,label('@built/'+key)+' · '+info.size.join(' × '))
 el('p',box,'宽 × 高 × 深 · '+Object.values(info.parts).reduce((a,b)=>a+b,0)+' 格 · '+info.source)
 if(info.disabled)el('p',box,'结构覆盖含基岩，按生存模式禁用。','bad')
 if(info.ports)el('p',box,'按最低接口数示例摆放，接口替换机身格。')
 if(info.fluidInputRecipes?.length)el('p',box,info.fluidInputRecipes.length+' 条流体配方另需用流体输入仓替换一个机身格。')
 const controls=el('div',box,null,'row')
 const prev=btn(controls,'−',()=>paint(level-1))
 const title=el('strong',controls,null,'fill')
 const next=btn(controls,'＋',()=>paint(level+1))
 const grid=el('div',box,null,'floor')
 grid.style.gridTemplateColumns='repeat('+info.size[0]+',minmax(0,1fr))'
 const color=i=>'hsl('+((160+47*i)%360)+' 46% 84%)'
 const name=x=>x.startsWith('@port/')?portNames[x.slice(6)]:label(x)
 const rows=[]
 function inspect(i){
  if(rows[i].getAttribute('aria-expanded')!=='true')rows[i].click()
  rows[i].scrollIntoView({block:'nearest'})
 }
 let level=0
 function paint(y){
  level=y;prev.disabled=y===0;next.disabled=y===info.layers.length-1
  title.textContent='第 '+(y+1)+' / '+info.layers.length+' 层 · 自下向上'
  grid.replaceChildren()
  for(const x of info.layers[y].flat()){
   const i=parts.indexOf(x)
   if(!x){el('span',grid);continue}
   const cell=btn(grid,String(i+1),()=>inspect(i))
   itemIcon(cell,slots[i][0][0])
   cell.title=name(x);cell.setAttribute('aria-label',name(x));cell.style.background=color(i)
  }
 }
 paint(0)
 el('strong',box,'建造清单 · 按材料种类判断可达性')
 parts.forEach((x,i)=>{
  const row=btn(box,null,null,'part'),values=slots[i][0]
  rows.push(row)
  bindPreview(row,values[0]||x,{view,path,members:values.length===1?null:values})
  const n=el('b',row,i+1);n.style.background=color(i)
  const range=info.ports?.[x.slice(6)]
  el('span',row,name(x)+(range?.[1]?'（上限 '+range[1]+'）':''),'fill')
  el('strong',row,'× '+info.parts[x])
  if(!values.some(item=>availableIn(view,item)))el('small',row,'缺','bad')
 })
 for(const tool of info.tools)resourceRow(box,tool,{title:'成型工具 · '+label(tool),view,path})
}
