// Optional end-to-end check against an actual UBNH HTML export. No HTTP server.
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')

const file=path.resolve(process.argv[2]||'out/index.html')
const card=key=>`.graphCard[data-key="${key}"]`
const node=key=>card(key)+' .node'
const header='#resource'
const view=key=>`#reportNav [data-screen="${key}"]`
const section=key=>`#reportNav [data-page="${key}"]`
async function search(page,id){
 await page.fill('#search',id)
 await page.press('#search','Enter')
}
async function branches(page){
 await page.selectOption('#view','graph')
 await search(page,'minecraft:crafting_table')
 for(const [key,id] of [['i0','minecraft:oak_planks'],['i0/0','minecraft:oak_log'],['i0/0/0','@dim/minecraft:overworld']]){
  assert.equal(await page.getAttribute(node(key),'data-item'),id)
  await page.click(node(key))
 }
 assert.match(await page.innerText(node('i0/0/0/end')),/基础来源/)
 assert.equal(await page.innerText(header),'minecraft:crafting_table')
 assert.match(await page.innerText('#list .entry.active'),/minecraft:crafting_table/)
 await page.click('#foldOne')
 assert.equal(await page.locator(node('i0/0/0/end')).count(),0)
 await page.click(card('i0')+' .nodeTools button:has-text("详情")')
 await page.click('#options .locate')
 assert.equal(await page.innerText(header),'minecraft:oak_planks')
 await page.click('#back')
 assert.equal(await page.getAttribute(node('i0/0'),'aria-expanded'),'true')
 await page.click(card('i0/recipe')+' .pickRecipe')
 await page.fill('#options .inlineFilter','farmersdelight:salvaging/oak_furniture')
 await page.locator('#options .entry').first().click()
 assert.equal(await page.getAttribute(node('i0/recipe'),'data-recipe'),'farmersdelight:salvaging/oak_furniture')
 await page.click(card('i0')+' .nodeTools button:has-text("换料")')
 await page.fill('#options .inlineFilter','minecraft:spruce_planks')
 await page.locator('#options .entry').first().click()
 assert.equal(await page.getAttribute(node('i0'),'data-item'),'minecraft:spruce_planks')
 await page.click(node('root'))
 assert.equal(await page.getAttribute('#options .inlineRecipe .resourceRow','data-item'),'minecraft:spruce_planks')
 await page.click('#close')
 await page.click('#foldAll')
 assert.equal(await page.getAttribute(node('i0'),'data-item'),'minecraft:oak_planks')
 await search(page,'kubejs:ore_chain/iron_raw_smelt')
 for(const key of ['i0','i1','i0','o0'])await page.click(node(key))
 assert.equal(await page.getAttribute(node('i1'),'aria-expanded'),'true')
 assert.equal(await page.getAttribute(node('i0'),'aria-expanded'),'false')
 assert.ok(await page.getAttribute(node('o0/recipe'),'data-recipe'))
 await search(page,'minecraft:iron_ingot_from_nuggets')
 await page.click(node('i0'))
 await page.click(node('i0/0'))
 assert.match(await page.innerText(node('i0/0/end')),/形成回环/)
 assert.equal(await page.innerText(header),'minecraft:iron_ingot')
 await search(page,'cyber_ware_port:cybereyes_engineering')
 await page.click(node('i0'))
 assert.match(await page.innerText(node('i0/end')),/生物掉落/)
 assert.ok((await page.getAttribute(node('i0/0'),'data-item')).startsWith('@dim/'))
 await page.click(card('i0/end')+' .pickRecipe')
 await page.locator('#options .entry:not(.active)').first().click()
 assert.ok(await page.getAttribute(node('i0/recipe'),'data-recipe'))
 await page.click(card('i0/recipe')+' .pickRecipe')
 await page.fill('#options .inlineFilter','生物掉落')
 await page.locator('#options .entry').first().click()
 assert.match(await page.innerText(node('i0/end')),/生物掉落/)
}

async function reports(page){
 await page.click('#health')
 const nav=page.locator('#reportNav [data-page]')
 const keys=await nav.evaluateAll(nodes=>nodes.map(n=>n.dataset.page))
 assert.equal(keys.length,12)
 assert.deepEqual(await page.locator('#reportNav button').evaluateAll(nodes=>nodes.slice(0,3).map(n=>n.getAttribute('aria-label'))),['检查概览','配方图','任务图'])
 const current=page.locator('.reportPage:visible')
 const origin=await page.textContent(header)
 const details=current.locator('.trendCount.current')
 if(await details.count()){
  await details.first().click()
  assert.ok(await current.locator('.trendDetails:visible button.trendEntry').count())
  await current.locator('.trendDetails:visible button.trendEntry').first().click()
  assert.equal(await current.getAttribute('data-page'),'cycles')
  await page.click(section('overview'))
 }
 const gate=current.locator('.blockLink')
 if(await gate.count()){
  await gate.first().click()
  assert.notEqual(await current.getAttribute('data-page'),'overview')
 }
 for(const key of keys){
  await page.click(section(key))
  assert.equal(await current.getAttribute('data-page'),key)
  assert.ok(await current.evaluate(e=>e.scrollWidth<=e.clientWidth+1),key)
  const row=current.locator('.finding').first()
  if(await row.count()&&!(await row.evaluate(e=>e.open))){
   await row.locator('summary').first().click()
  }
  if(key==='cycles'){
   const step=current.locator('.routeSteps .resourceRow').first()
   if(await step.count()){
    await step.click()
    assert.ok(await current.locator('.resourcePreview').first().isVisible())
    assert.equal(await page.textContent(header),origin)
    await step.click()
   }
   const alternatives=current.locator('summary:has-text("查看这些配方")').first()
   if(await alternatives.count()){
    await alternatives.click()
    await alternatives.locator('..').locator('.resourceRow').first().waitFor()
   }
  }
  if(key==='first'&&await page.evaluate(()=>!!qr.assumptions?.removedRoots)){
   const impact=current.locator('summary:has-text("默认来源")').first()
   await impact.click()
   await impact.locator('..').locator('.resourceRow').first().waitFor()
   const q=current.locator('.reportSearch')
   await q.fill('kubejs:graphite_electrode')
   const press=current.locator('.finding').first()
   if(!await press.evaluate(e=>e.open))await press.locator('summary').first().click()
   await press.locator('.resourceRow').first().waitFor()
   assert.match(await press.innerText(),/电极成型机|60000 FE/)
   await q.fill('')
  }
  if(key==='first'&&await page.evaluate(()=>!!qr.scanCoverage?.hasServer)){
   const verdict=current.locator('[aria-label="筛选扫描结论"]')
   await verdict.selectOption('已实测阻塞')
   const electrode=current.locator('.finding[data-id="kubejs:graphite_electrode"]')
   assert.ok(await electrode.isVisible())
   await verdict.selectOption('存在条件来源')
   const q=current.locator('.reportSearch')
   await q.fill('unbound:thalassia_tide_lighthouse')
   const glass=current.locator('.finding[data-id="unbound:optical_glass"]')
   await glass.locator('summary').first().click()
   const filter=glass.locator('input[aria-label^="筛选维度"]')
   await filter.fill('unbound:thalassia_tide_lighthouse')
   const boxes=glass.locator('.probeContainers > details')
   assert.equal(await boxes.count(),1)
   await boxes.locator('summary').first().click()
   await boxes.locator('summary:has-text("入口需要 10 选一")').click()
   await boxes.locator('[data-item="unbound:ship_swift"]').waitFor()
   await glass.locator('summary:has-text("逐层核对")').first().click()
   const upstream=glass.locator('.probeBranch summary:has-text("逐层核对")').first()
   await upstream.click()
   await upstream.locator('..').locator('.probeBranch').first().waitFor()
   assert.equal(await page.textContent(header),origin)
   await q.fill('')
   await verdict.selectOption('')
  }
  if(key==='paired'&&await page.evaluate(()=>!!paired?.cycleMembership?.length)){
   assert.match(await current.innerText(),/同次服务端定向扫描循环物品/)
   const change=current.locator('summary:has-text("循环成员变化")').first()
   await change.click()
   await change.locator('..').locator('code').first().waitFor()
   assert.match(await change.innerText(),/移出后仍不可达/)
  }
  if(key==='coverage'&&await page.evaluate(()=>!!gate?.trend?.coverage?.types)){
   const change=current.locator('summary:has-text("门禁基线")').first()
   await change.click()
   await change.locator('..').locator('div').first().waitFor()
   assert.match(await change.locator('..').innerText(),/旧版参考|设备未知/)
  }
  if(key==='runtime'&&await current.locator('.reportSearch').count()){
   const q=current.locator('.reportSearch')
   await q.fill('无法核对')
   const expected=await page.evaluate(()=>data.runtime.unverified.length)
   assert.equal(await current.locator('.finding').count(),Math.min(expected,14))
   await page.click(section('overview'))
   await page.click(section(key))
   assert.equal(await q.inputValue(),'无法核对')
   await q.fill('')
   if(await page.evaluate(()=>!!data.runtime.resolutionCounts?.blocked)){
    const verdict=current.locator('[aria-label="筛选核查结论"]')
    await verdict.selectOption('已实测阻塞')
    assert.equal(await current.locator('.finding').count(),await page.evaluate(()=>data.runtime.resolutionCounts.blocked))
    await q.fill('#c:string')
    assert.equal(await current.locator('.finding').count(),2)
    assert.match(await current.locator('.finding').first().innerText(),/必需标签无成员/)
    await q.fill('')
    await verdict.selectOption('')
   }
  }
 }
 await page.click(view('recipes'))
 await page.click(view('quests'))
 await page.fill('#qQuery','minecraft:crafting_table')
 await page.press('#qQuery','Enter')
 const task=page.locator('#qSide .entry[data-item="minecraft:crafting_table"]').first()
 await task.click()
 assert.ok(await page.locator('#qSide .resourcePreview').first().isVisible())
 await task.click()
 await page.click('#qExit')
 assert.equal(await page.innerText(header),origin)
 await page.click('#buildings')
 await page.locator('#options .resourceRow').first().click()
 await page.locator('#options summary:has-text("分层建造图")').first().click()
 await page.locator('#options .plan .floor button').first().click()
 assert.ok(await page.locator('#options .plan .resourcePreview').first().isVisible())
 await page.click('#close')
}

async function localCopy(page,dir){
 const testName='本地测试工作台'
 const folder=path.join(dir,'unique-local-directory','assets','minecraft')
 await fs.mkdir(path.join(folder,'lang'),{recursive:true})
 await fs.mkdir(path.join(folder,'textures','item'),{recursive:true})
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 await fs.writeFile(path.join(folder,'textures','item','crafting_table.png'),Buffer.from(png,'base64'))
 await fs.writeFile(path.join(folder,'lang','zh_cn.json'),JSON.stringify({
  'block.minecraft.crafting_table':testName,
  'item.minecraft.iron_ingot':'</script><script>throw Error("language file executed")</script>'
 }))
 await search(page,'minecraft:crafting_table')
 const before=await page.innerText('#title')
 await page.click(node('i0'))
 await page.click('#assetsOpen')
 await page.setInputFiles('#gameFolder',path.join(dir,'unique-local-directory'))
 await page.click('#applyAssets')
 await page.waitForFunction(()=>document.querySelector('#assetsProgress').textContent.includes('已加载'))
 assert.equal(await page.innerText('#title'),testName)
 assert.equal(await page.getAttribute(node('i0'),'aria-expanded'),'true')
 const saved=path.join(dir,'copy.html')
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#saveAssets')])
 await download.saveAs(saved)
 await page.click('#resetAssets')
 assert.equal(await page.innerText('#title'),before)
 const copy=await fs.readFile(saved,'utf8'),original=await fs.readFile(file,'utf8')
 assert.equal(copy.includes('unique-local-directory'),false)
 for(const id of ['data','reportData']){
  const read=html=>html.split(`<script id="${id}" type="application/json">`)[1].split('</script>')[0]
  assert.ok(read(copy)===read(original),`changed ${id} in local copy`)
 }
 await page.goto(pathToFileURL(saved).href+'#report/runtime')
 await page.waitForSelector('.reportPage[data-page=runtime]:visible')
 await page.click(view('recipes'))
 await search(page,testName)
 assert.equal(await page.innerText(header),'minecraft:crafting_table')
 assert.equal(await page.innerText('#title'),testName)
 await page.waitForFunction(()=>document.querySelector('#title img')?.naturalWidth>0)
}

async function navigation(page){
 const selected=async key=>{
  const selector=['recipes','quests'].includes(key)?view(key):section(key)
  await page.waitForSelector(selector+'[aria-current=page]')
  assert.equal(await page.locator('#reportNav [aria-current]').count(),1)
  const hash=key==='overview'?'#report':key==='recipes'||key==='quests'?'#'+key:'#report/'+key
  assert.equal(new URL(page.url()).hash,hash)
 }
 await search(page,'minecraft:crafting_table')
 await page.click(node('i0'))
 await page.click('#plus')
 const recipeZoom=await page.innerText('#percent')
 await page.click(section('cycles'))
 const filter=page.locator('.reportPage:visible .reportSearch')
 await filter.fill('assembly_foundry')
 const row=page.locator('.reportPage:visible .finding').first()
 if(!(await row.evaluate(e=>e.open)))await row.locator('summary').first().click()
 const pos=await page.locator('#reportMain').evaluate(e=>{e.scrollTop=240;return e.scrollTop})
 await page.click(view('quests'))
 await selected('quests')
 assert.equal(await page.innerText('#qExit'),'返回报告')
 await page.click('#qPlus')
 const questZoom=await page.innerText('#qScale')
 await page.click('#qExit')
 await selected('cycles')
 assert.equal(await filter.inputValue(),'assembly_foundry')
 assert.equal(await row.evaluate(e=>e.open),true)
 assert.equal(await page.locator('#reportMain').evaluate(e=>e.scrollTop),pos)
 await page.click(view('recipes'))
 await selected('recipes')
 assert.equal(await page.getAttribute(node('i0'),'aria-expanded'),'true')
 assert.equal(await page.innerText('#percent'),recipeZoom)
 await page.goBack()
 await selected('cycles')
 await page.goBack()
 await selected('quests')
 assert.equal(await page.innerText('#qScale'),questZoom)
 await page.goForward()
 await selected('cycles')
 await filter.fill('')
 await page.click('#navToggle')
 assert.equal(await page.getAttribute('#navToggle','aria-expanded'),'false')
 const thin=await page.locator('#reportNav').boundingBox()
 await page.click(view('recipes'))
 await page.click('#navToggle')
 assert.ok((await page.locator('#reportNav').boundingBox()).width>thin.width)
 assert.equal(await page.getAttribute(node('i0'),'aria-expanded'),'true')
 await page.click('#foldAll')
}

async function main(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ubnh-viewer-'))
 const browser=await chromium.launch()
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network request '+r.url())})
  page.setDefaultTimeout(8000)
  page.setDefaultNavigationTimeout(30000)
  await page.goto(pathToFileURL(file).href)
  await branches(page)
  await reports(page)
  await navigation(page)
  await localCopy(page,dir)
  for(const width of [851,928,1120]){
   await page.setViewportSize({width,height:768})
   await page.waitForFunction(()=>canvasWidth===canvas.clientWidth)
   const bounds=await page.locator('#canvas').boundingBox()
   for(const key of ['i0','root','o0']){
    const box=await page.locator(node(key)).boundingBox()
    assert.ok(box.x>=bounds.x&&box.x+box.width<=bounds.x+bounds.width,`${width} · ${key}`)
   }
  }
  for(const width of [390,320]){
   await page.setViewportSize({width,height:780})
   await page.click(node('i0'))
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await page.click(section('overview'))
   assert.ok(await page.evaluate(()=>document.querySelector('#reportMain').scrollWidth<=innerWidth))
   await page.click(view('quests'))
   assert.ok(await page.evaluate(()=>document.querySelector('#questHeader').scrollWidth<=innerWidth))
   await page.click(view('recipes'))
   assert.ok(await page.evaluate(()=>document.querySelector('#graphHeader').scrollWidth<=innerWidth))
  }
  assert.deepEqual(errors,[])
  console.log('通过 · 离线图谱、检查报告、分支、任务、多方块、游戏目录与本地副本')
 }finally{
  await browser.close()
  assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()))
  assert.match(path.basename(dir),/^ubnh-viewer-/)
  await fs.rm(dir,{recursive:true,force:true})
 }
}
main().catch(error=>{console.error(error);process.exitCode=1})
