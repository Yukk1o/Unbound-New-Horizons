// Shared by the offline viewer's worker and Node. Only JSON and PNG entries
// are read. A mod archive is a data source, never an executable dependency.
function gameAssetIndex(inflate){
 const decode=new TextDecoder(), MiB=1024*1024
 const pattern=/^assets\/([a-z0-9_.-]+)\/(lang\/(?:zh_cn|en_us)\.json|(?:models|hilt\/fluid_texture)\/[a-z0-9_./-]+\.json|textures\/[a-z0-9_./-]+\.png)$/
 const valid=path=>pattern.test(path)&&!path.includes('..')
 const limit=path=>path.includes('/lang/')?4*MiB:path.endsWith('.png')?512*1024:256*1024
 const le=(buffer,i)=>buffer.getUint32(i,true)
 const short=(buffer,i)=>buffer.getUint16(i,true)
 const crcTable=Array.from({length:256},(_,v)=>{
  for(let n=0;n<8;n++)v=(v>>>1)^((v&1)?0xedb88320:0)
  return v
 })
 function checksum(bytes){
  let crc=0xffffffff
  for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255]
  return (crc^0xffffffff)>>>0
 }
 async function read(blob,start,length){
  if(start<0||length<0||start+length>blob.size)throw Error('记录超出文件范围')
  return new DataView(await blob.slice(start,start+length).arrayBuffer())
 }
 async function unpack(blob,offset,method,packed,size,crc){
  const h=await read(blob,offset,30)
  if(le(h,0)!==0x04034b50||method!==short(h,8))throw Error('无效 ZIP 条目')
  const start=offset+30+short(h,26)+short(h,28)
  const input=new Uint8Array((await read(blob,start,packed)).buffer)
  let bytes=input
  if(method===8&&inflate)bytes=inflate(input,size)
  else if(method===8){
   const stream=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
   bytes=new Uint8Array(size)
   let n=0
   for(;;){
    const {done,value}=await stream.read()
    if(done)break
    if(n+value.length>size){await stream.cancel();throw Error('解压长度超限')}
    bytes.set(value,n);n+=value.length
   }
   if(n!==size)throw Error('文件不完整')
  }
  if(bytes.length!==size||checksum(bytes)!==crc)throw Error('文件校验失败')
  return bytes
 }
 const metadata='META-INF/jarjar/metadata.json'
 const nested=path=>/^META-INF\/(?:jarjar|jars)\/[^/]+\.jar$/.test(path)
 async function archive(blob,skip,depth,budget){
  const len=Math.min(blob.size,65557)
  const tail=await read(blob,blob.size-len,len)
  let i=len-22
  while(i>=0&&(le(tail,i)!==0x06054b50||i+22+short(tail,i+20)!==len))i--
  if(i<0)throw Error('无法读取 ZIP 目录')
  const count=short(tail,i+10),size=le(tail,i+12),base=le(tail,i+16)
  if(count===65535||size>32*MiB||short(tail,i+4)||short(tail,i+6))throw Error('不支持分卷、超大目录或 ZIP64')
  const dir=await read(blob,base,size)
  const entries=new Map()
  let pos=0
  for(let k=0;k<count;k++){
   if(le(dir,pos)!==0x02014b50)throw Error('ZIP 目录不完整')
   const n=short(dir,pos+28)
   const path=decode.decode(new Uint8Array(dir.buffer,pos+46,n))
   if(valid(path)||path==='version.json'||path===metadata||nested(path)){
    const length=le(dir,pos+24),packed=le(dir,pos+20),method=short(dir,pos+10)
    const offset=le(dir,pos+42),crc=le(dir,pos+16)
    const cap=nested(path)?128*MiB:limit(path)
    if((short(dir,pos+8)&1)||![0,8].includes(method)||length>cap||packed>cap+MiB)skip('加密、超限或不支持的条目')
    else entries.set(path,async()=>{
     if(nested(path)){
      if(depth>=4||length>budget.remaining)throw Error('内嵌资源超限')
      budget.remaining-=length
     }
     return unpack(blob,offset,method,packed,length,crc)
    })
   }
   pos+=46+n+short(dir,pos+30)+short(dir,pos+32)
  }
  const layers=[]
  if(entries.has(metadata)){
   try{
    const declared=JSON.parse(decode.decode(await entries.get(metadata)()))
    for(const name of new Set(declared.jars.map(r=>r.path))){
     if(!nested(name)||!entries.has(name)){skip('内嵌 JAR 未找到');continue}
     try{
      const child=new Blob([await entries.get(name)()])
      layers.push(...await archive(child,skip,depth+1,budget))
     }catch{skip('内嵌 JAR 不可读或超过预算')}
    }
   }catch{skip('内嵌 JAR 清单不可读')}
  }
  for(const k of entries.keys())if(nested(k)||k===metadata)entries.delete(k)
  layers.push(entries)
  return layers
 }
 function wanted(data){
  const items=new Set(),entities=new Set()
  const add=id=>{if(typeof id==='string'&&!id.startsWith('@')&&!id.startsWith('#'))items.add(id)}
  for(const [id,mobs] of Object.entries(data.drops)){
   add(id)
   for(const m of mobs)entities.add(m)
  }
  for(const [,slots,outputs] of Object.values(data.recipes)){
   for(const [alts] of slots)for(const id of alts)add(id)
   for(const id of outputs)add(id)
  }
  for(const view of Object.values(data.views))for(const id of Object.keys(view))add(id)
  for(const q of Object.values(data.questReport?.book?.quests||{})){
   for(const t of [...q.tasks||[],...q.rewards||[]]){
    add(t.item)
    for(const id of t.members||[])add(id)
   }
  }
  return {items:[...items].sort(),entities:[...entities].sort()}
 }
 function resource(ref,dir,extension){
  if(typeof ref!=='string'||ref.startsWith('#'))return ''
  const [ns,path]=ref.includes(':')?ref.split(':'):['minecraft',ref]
  return `assets/${ns}/${dir}/${path}.${extension}`
 }
 function png(bytes){
  if(!bytes||bytes.length<33||bytes.length>512*1024)return false
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  if(view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a||view.getUint32(12)!==0x49484452)return false
  const w=view.getUint32(16),h=view.getUint32(20)
  return w>0&&w<=512&&h>=w&&h%w===0&&h<=8192
 }
 function b64(bytes){
  let text=''
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(text)
 }
 function classify(path,explicit=false){
  if(valid(path))return explicit?'pack':'loose'
  if(path.startsWith('kubejs/')&&valid(path.slice(7)))return 'kubejs'
  if(/^mods\/[^/]+\.jar$/i.test(path))return 'mod'
  if(/^(?:versions\/[^/]+\/)?[^/]+\.jar$/i.test(path))return explicit?'mod':'client'
  if(explicit&&/^[^/]+\.zip$/i.test(path))return 'pack'
  if(/^assets\/indexes\/[\w.-]+\.json$/.test(path))return 'index'
  if(/^assets\/objects\/[0-9a-f]{2}\/[0-9a-f]{40}$/.test(path))return 'object'
  return ''
 }
 async function languageObjects(blob){
  const objects=JSON.parse(await blob.text()).objects
  const result=[]
  for(const lang of ['zh_cn','en_us']){
   const key='minecraft/lang/'+lang+'.json',hash=objects?.[key]?.hash
   if(/^[a-f0-9]{40}$/.test(hash))result.push([key,`assets/objects/${hash.slice(0,2)}/${hash}`])
  }
  return result
 }
 async function load(files,requested,version,progress=()=>{}){
  const entries=new Map(),issues=new Map(),stats={archives:0,loose:0,clients:0,models:0,items:requested.items.length}
  const budget={remaining:256*MiB},translations=[]
  function register(path,read){
   if(path.includes('/lang/'))translations.push([path,read])
   else entries.set(path,read)
  }
  function skip(message){issues.set(message,(issues.get(message)||0)+1)}
  const groups={client:[],mod:[],pack:[],loose:[],kubejs:[],index:[],object:[]}
  for(const f of files){
   const kind=classify(f.path,f.explicit)
   if(kind)groups[kind].push(f)
  }
  const order=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0
  for(const kind of ['client','mod','loose','kubejs','pack']){
   // Preserve selection order for explicit ZIPs and unpacked packs alike.
   for(const f of kind==='pack'?groups[kind]:groups[kind].sort(order)){
    if(f.path.startsWith('assets/')||kind==='kubejs'){
     const path=f.path.replace(/^kubejs\//,'')
     if(f.blob.size>limit(path)){skip('资源文件过大');continue}
     register(path,async()=>new Uint8Array(await f.blob.arrayBuffer()))
     stats.loose++
     continue
    }
    if(kind==='client'&&stats.clients)break
    progress('正在索引资源包',stats.archives)
    try{
     const layers=await archive(f.blob,skip,0,budget),jar=layers.at(-1)
     const manifest=jar.get('version.json')
     if(kind==='client'||manifest&&jar.has('assets/minecraft/textures/item/iron_ingot.png')){
      if(!manifest)continue
      const id=JSON.parse(decode.decode(await manifest())).id
      if(version&&id!==version){skip('客户端版本不匹配');continue}
      stats.clients++
     }
     jar.delete('version.json')
     for(const layer of layers){
      for(const [path,read] of layer)if(valid(path))register(path,read)
      if(layer.size)stats.archives++
     }
    }catch{skip('归档不可读或格式不支持')}
   }
  }
  // The launcher stores vanilla translations under content hashes. Only
  // resolve the two known translation keys, never read unrelated objects.
  const byHash=new Map(groups.object.map(f=>[f.path,f.blob]))
  const vanilla=[]
  for(const index of groups.index.reverse()){
   if(index.blob.size>8*MiB){skip('语言索引过大');continue}
   try{
    for(const [key,path] of await languageObjects(index.blob)){
     const blob=byHash.get(path)
     if(blob&&blob.size<=limit(key))vanilla.push(['assets/'+key,async()=>new Uint8Array(await blob.arrayBuffer())])
    }
   }catch{skip('语言索引不可读')}
  }
  const tables={zh_cn:new Map(),en_us:new Map()}
  for(const [path,read] of [...vanilla,...translations]){
   try{
    const table=tables[path.endsWith('/zh_cn.json')?'zh_cn':'en_us']
    const names=JSON.parse(decode.decode(await read()))
    for(const [k,v] of Object.entries(names)){
     if(typeof v==='string'&&v.length<=96&&v.trim()&&!/%(\d+\$)?s/.test(v))table.set(k,v.replace(/§./g,'').trim())
    }
   }catch{skip('语言文件不可读')}
  }
  const result={stats,names:{zh_cn:{},en_us:{}},icons:{},textures:[]}
  for(const [lang,table] of Object.entries(tables)){
   for(const id of requested.items){
    const key=id.replace(/^(fluid|chem):/,'').replace(/[:/]/g,'.')
    const type=id.startsWith('fluid:')?'fluid':id.startsWith('chem:')?'chemical':'item'
    const fluidName=k=>table.get('fluid.'+k)||table.get('fluid_type.'+k)||table.get('block.'+k)
    const name=type==='fluid'?fluidName(key)||fluidName(key.replace(/^([^.]+)\.fluid_(.+)_still$/,'$1.$2').replace('.flowing_','.')):
     type==='chemical'?table.get('chemical.'+key)||table.get('gas.'+key):
     table.get('item.'+key)||table.get('block.'+key)||table.get('material.'+key)||table.get('modifier.'+key)
    const suffix=type==='item'?'':lang==='zh_cn'?(type==='fluid'?' · 流体':' · 化学品'):' · '+type
    if(name)result.names[lang][id]=name+suffix
   }
   for(const id of requested.entities){
    const name=table.get('entity.'+id.replace(':','.'))
    if(name)result.names[lang]['@'+id]=name
   }
  }
  const models=new Map(),images=new Map()
  async function modelTexture(ns,name,fluid){
   const modelPath=ref=>resource(ref,'models','json')
   const textures=new Map(),seen=new Set()
   let key=modelPath(ns+(fluid?':block/fluid/':':item/')+name)
   if(!entries.has(key))key=modelPath(ns+':block/'+name)
   while(entries.has(key)&&!seen.has(key)&&seen.size<16){
    seen.add(key)
    if(!models.has(key)){
     try{models.set(key,JSON.parse(decode.decode(await entries.get(key)())))}
     catch{skip('模型 JSON 不可读');models.set(key,null)}
    }
    const obj=models.get(key)
    if(!obj)break
    for(const [k,v] of Object.entries(obj.textures||{})){
     if(!textures.has(k)&&typeof v==='string')textures.set(k,v)
    }
    key=modelPath(obj.parent)
   }
   // Models also use arbitrary keys (including numeric texture slots).
   const slots=new Set(['layer0','front','all','side','north','base','particle','texture','top','end',...textures.keys()])
   for(const slot of slots){
    let v=textures.get(slot)
    for(let i=0;i<16&&v?.startsWith('#');i++)v=textures.get(v.slice(1))
    const path=resource(v,'textures','png')
    if(entries.has(path)){stats.models++;return path}
   }
  }
  async function stillTexture(ns,key){
   const definition=`assets/${ns}/hilt/fluid_texture/${key}.json`
   if(entries.has(definition)){
    try{
     const obj=JSON.parse(decode.decode(await entries.get(definition)()))
     const path=resource(obj.still,'textures','png')
     if(entries.has(path))return path
    }catch{skip('流体贴图定义不可读')}
   }
   return modelTexture(ns,key,true)
  }
  let bytes=0,done=0
  for(const id of requested.items){
   if(done++%250===0)progress('正在匹配物品贴图',done-1,requested.items.length)
   const match=/^(?:(fluid|chem):)?([a-z0-9_.-]+):([a-z0-9_./-]+)$/.exec(id)
   if(!match)continue
   const [,kind,ns,key]=match
   const paths=kind==='fluid'?['fluid/'+key+'_still','block/'+key+'_still','block/fluid/'+key+'_still',
    'fluid/'+key+'/still','fluid/'+key,...(/^fluid_.+_still$/.test(key)?['block/'+key.slice(6)]:[])]:
    kind==='chem'?['chemical/'+key,'gas/'+key]:['item/'+key,'block/'+key,'block/'+key+'_front','block/'+key+'_side']
   const model=kind==='fluid'?await stillTexture(ns,key):!kind&&await modelTexture(ns,key,false)
   const path=model||paths.map(x=>`assets/${ns}/textures/${x}.png`).find(k=>entries.has(k))
   if(!path)continue
   if(!images.has(path)){
    images.set(path,null)
    try{
     const image=await entries.get(path)()
     if(!png(image)){skip('非方形帧或无效 PNG');continue}
     if(bytes+image.length>24*MiB){skip('贴图总量超过 24 MiB');continue}
     bytes+=image.length
     images.set(path,result.textures.length);result.textures.push(b64(image))
    }catch{skip('贴图不可读')}
   }
   if(images.get(path)!=null)result.icons[id]=images.get(path)
  }
  result.issues=Object.fromEntries(issues)
  return result
 }
 return {load,wanted,classify,languageObjects}
}
if(typeof module!=='undefined'&&module.exports)module.exports=gameAssetIndex
