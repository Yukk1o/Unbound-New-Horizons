// Only text and references cross the extension boundary. Resolve references
// at display time so switching languages or adding local resources works.
function resourceNames(data,display){
 const own=(object,key)=>object&&Object.hasOwn(object,key)?object[key]:undefined
 const pretty=id=>id.split(':').pop().replaceAll('_',' ')
 let assets={}
 const alias=(id,lang)=>{
  const entry=own(data.aliases,id)
  return typeof entry==='string'?(lang==='zh_cn'?entry:undefined):entry?.[lang]
 }
 function parts(value,lang,depth=0){
  if(typeof value==='string')return value
  if(!Array.isArray(value))return ''
  return value.map(v=>typeof v==='string'?v:typeof v?.ref==='string'?resolve(v.ref,lang,depth+1):'').join('')
 }
 function resolve(id,lang,depth=0){
  if(typeof id!=='string'||lang==='id'||depth>8)return id
  const chosen=own(assets[lang],id)||alias(id,lang)||own(data.names?.[lang],id)
  if(chosen)return chosen
  const rendered=parts(own(display[lang]?.labels,id),lang,depth)
  return rendered||(lang==='zh_cn'?resolve(id,'en_us',depth):pretty(id))
 }
 function terms(id){
  const words=[id,pretty(id)]
  for(const lang of ['zh_cn','en_us']){
   words.push(resolve(id,lang),own(data.names?.[lang],id),alias(id,lang))
  }
  return [...new Set(words.filter(Boolean).map(v=>v.toLowerCase()))]
 }
 const entity=(id,lang)=>lang==='id'?id:own(assets[lang],'@'+id)||alias('@'+id,lang)||
  own(data.names?.[lang],'@'+id)||resolve(id,lang)
 return {resolve,parts,terms,entity,setAssets:extra=>{assets=extra||{}}}
}
