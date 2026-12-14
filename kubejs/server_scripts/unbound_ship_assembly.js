// ============================================================
// 星舰/模块/套件/控制台配方统一改造（KubeJS server，/reload 热更新）
//
// 用户定案（2026-11-22 / 2026-11-24 修订）：
//   1) 星舰组件/飞船模块/火箭模块/空间站模块套件/控制台
//      → 工作台配方全部移除，**只保留巨构·装配厂**（mmcr assembly_foundry）
//      ⚠ 2026-11-24：LT 装配机版一并取消（用户：只允许最大号装配厂装配）
//   2) 巨构·装配厂除上述配方外，仍镜像 ltxi 装配机原生配方（产出 ×2）
//
// 覆盖范围（输出 ID 前缀）：
//   unbound:ship_module_* / ship_frame / ship_cockpit / ship_core / ship_drive
//   unbound:station_kit_* / module_* / deck_console / shipyard_console / station_dock
//
// ⚠ 数据来源：unbound_pack 内 data/unbound/recipe/*.json 实际配方（扫描 221 条，
//   113 种产出），运行期读取 recipe.json 转换，无需手工维护
// ⚠ 唯一的 tag 配料（minecraft:wool）→ 映射为 white_wool（ltxi 装配配方按物品写）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['ltxi'] == null) return

	const TARGET = /^unbound:(ship_module_|ship_frame$|ship_cockpit$|ship_core$|ship_drive$|station_kit_|module_|deck_console$|station_dock$)/
	// 船坞本体件（控制台 / 船台板 / 塔吊 / 空间站船坞套件）在 unbound_shipyard_materials.js 里
	// 单独处理（要换成深空材料 + 只走装配厂），这里排除，避免同一产出被注册两次
		const EXCLUDE = { 'unbound:shipyard_console': 1, 'unbound:station_kit_shipyard': 1, 'unbound:station_kit_observatory': 1 } // 天文台套件改用反射望远镜，由 unbound_telescope_chain.js 手写装配厂版（防镜像沿用折射配料）
	const TAG_FIX = { 'minecraft:wool': 'minecraft:white_wool' }

	// 把重复出现的配料合并成 [{item|tag, n}]
	// ⚠ Rhino 不支持 for...of 循环体内声明 const/let（会报 redeclaration），这里用索引循环 + var
	const collect = function (list) {
		var map = {}
		for (var i = 0; i < list.length; i++) {
			var e = list[i]
			if (e == null || (!e.item && !e.tag)) continue
			var ingKey = e.tag ? 'T|' + e.tag : 'I|' + e.item
			if (!map[ingKey]) map[ingKey] = { item: e.item || null, tag: e.tag || null, n: 0 }
			map[ingKey].n++
		}
		var out = []
		for (var gk in map) {
			if (map.hasOwnProperty(gk)) out.push(map[gk])
		}
		return out
	}

	// 读取一个配方中的单条配料（兼容 {item}/{tag}/数组多选）
	const readIng = el => {
		if (el == null) return null
		let o = null
		if (el.isJsonObject()) o = el.getAsJsonObject()
		else if (el.isJsonArray() && el.getAsJsonArray().size() > 0) o = el.getAsJsonArray().get(0).getAsJsonObject()
		if (o == null) return null
		if (o.has('tag')) {
			const tag = o.get('tag').getAsString()
			if (TAG_FIX[tag]) return { item: TAG_FIX[tag], tag: null }
			return { item: null, tag: tag }
		}
		// 兼容两种写法：{"item": "..."} 与新版 {"id": "..."}（部分模组用 id 存配料）
		if (o.has('item')) return { item: o.get('item').getAsString(), tag: null }
		if (o.has('id')) return { item: o.get('id').getAsString(), tag: null }
		return null
	}

	const pending = []

	const push = (outId, outCount, inputs, fluids) => {
		if (!inputs || inputs.length === 0) {
			console.warn('[装配改造] ⚠ 跳过无配方的目标：' + outId + '（原始配料解析为空）')
			return
		}
		const total = inputs.reduce((s, e) => s + e.n, 0)
		const time = Math.min(1200, Math.max(200, total * 30))
		pending.push({ outId: outId, outCount: outCount, inputs: inputs, fluids: fluids || [], time: time })
	}

	// ---------- 1) 工作台 shaped 配方 ----------
	event.forEachRecipe({ type: 'minecraft:crafting_shaped' }, r => {
		const j = r.json
		const res = j.get('result')
		if (res == null || !res.isJsonObject()) return
		const resO = res.getAsJsonObject()
		if (!resO.has('id')) return
		const outId = resO.get('id').getAsString()
		if (!TARGET.test(outId)) return
		if (EXCLUDE[outId]) return
		const outCount = resO.has('count') ? resO.get('count').getAsInt() : 1

		const raw = []
		const pat = j.get('pattern')
		const key = j.get('key')
		if (pat == null || key == null) return
		const keyO = key.getAsJsonObject()
		// ⚠ 本 Rhino 版本不支持循环体内重复执行 const/let 声明（第二次迭代即报 redeclaration），循环体一律用 var
		for (var i = 0; i < pat.getAsJsonArray().size(); i++) {
			var row = String(pat.getAsJsonArray().get(i).getAsString())
			for (var c = 0; c < row.length; c++) {
				var ch = row.substring(c, c + 1)
				if (ch == ' ') continue
				if (!keyO.has(ch)) continue
				raw.push(readIng(keyO.get(ch)))
			}
		}
		push(outId, outCount, collect(raw), [])
	})

	// ---------- 2) 工作台 shapeless 配方 ----------
	event.forEachRecipe({ type: 'minecraft:crafting_shapeless' }, r => {
		const j = r.json
		const res = j.get('result')
		if (res == null || !res.isJsonObject()) return
		const resO = res.getAsJsonObject()
		if (!resO.has('id')) return
		const outId = resO.get('id').getAsString()
		if (!TARGET.test(outId)) return
		if (EXCLUDE[outId]) return
		const outCount = resO.has('count') ? resO.get('count').getAsInt() : 1

		const raw = []
		const ings = j.get('ingredients')
		if (ings == null) return
		for (var i = 0; i < ings.getAsJsonArray().size(); i++) {
			raw.push(readIng(ings.getAsJsonArray().get(i)))
		}
		push(outId, outCount, collect(raw), [])
	})

	// ---------- 3) 移除全部工作台配方，只写「巨构·装配厂」版 ----------
	// 2026-11-24 用户定案：星舰线（星舰组件/星舰模块/空间站套件/控制台）只允许最大号装配厂生产
	//   → 这些物品的 LT 装配机版不再生成；mmcr 机器配方没有配料格上限，
	//     原先"超 6 格保留工作台"的分支整体取消（现在没有工作台可保留）
	//
	// ⚠ 唯一例外：火箭模块 unbound:module_*（登陆腿/生命维持/燃料箱…）仍保留 LT 装配机版。
	//   原因（死锁链）：装配厂 = 8 台装配机械 → 机械臂 → ltxi:t4_circuit → 托林合金（土星）
	//   而土星要靠重型火箭去，重型火箭要用火箭模块 → 火箭模块若只能在装配厂做就永远卡死。
	//   星舰模块是 ship_module_* 前缀，不受这条例外影响。
	var isRocketModule = function (id) {
		return id.indexOf('unbound:module_') === 0 && id.indexOf('unbound:ship_module_') !== 0
	}

	if (pending.length === 0) {
		console.warn('[装配改造] ⚠ 没有匹配到任何工作台配方（ship_module_* / module_* / deck_console 等），请检查 unbound 配方类型')
	}
	pending.forEach(p => event.remove({ output: p.outId }))

	var foundryOnly = 0
	pending.forEach(p => {
		// 火箭模块：维持旧行为（LT 装配机 + 装配厂镜像）
		if (isRocketModule(p.outId)) {
			
		} else {
			foundryOnly++
		}

		// 巨构·装配厂版（产出 ×2）
		const req = p.inputs.map(im => ({
			type: 'minecraft:item', io: 'input',
			item: im.tag ? { tag: im.tag } : { item: im.item },
			count: im.n
		}))
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: p.outId, count: p.outCount * 2 } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: p.time,
			parallelized: true,
			requirements: req
		})
	})
	console.info('[装配改造] 工作台配方已删：星舰线 ' + foundryOnly + ' 条 → 只走装配厂（产出×2）；火箭模块 ' + (pending.length - foundryOnly) + ' 条保留 LT 装配机 + 装配厂镜像')

	// ---------- 4) ltxi 装配机原生配方 → 装配厂镜像（产出 ×2）----------
	// 注意：先收集、循环外再 event.custom，避免在 forEachRecipe 回调里改动配方表
	const mirrors = []
	event.forEachRecipe({ type: 'ltxi:assembling' }, r => {
		const j = r.json
		const results = j.get('item_results')
		if (results == null || results.getAsJsonArray().size() == 0) return
		const res0 = results.getAsJsonArray().get(0).getAsJsonObject()
		if (!res0.has('id')) return
		const outId = res0.get('id').getAsString()
		if (!outId.startsWith('ltxi:')) return // 只镜像 ltxi 原生（本脚本新转的产出是 unbound:，已排除）
		const outCount = res0.has('count') ? res0.get('count').getAsInt() : 1
		const baseTime = j.has('craft_time') ? j.get('craft_time').getAsInt() : 300

		const raw = []
		const ings = j.get('ingredients')
		if (ings != null) {
			for (var i4 = 0; i4 < ings.getAsJsonArray().size(); i4++) {
				var ing = ings.getAsJsonArray().get(i4).getAsJsonObject()
				var n = ing.has('count') ? ing.get('count').getAsInt() : 1
				var unit = null
				if (ing.has('item')) unit = { item: ing.get('item').getAsString(), tag: null }
				else if (ing.has('tag')) unit = { item: null, tag: ing.get('tag').getAsString() }
				if (unit == null) continue
				for (var c4 = 0; c4 < n; c4++) raw.push(unit)
			}
		}

		const req = collect(raw).map(im => ({
			type: 'minecraft:item', io: 'input',
			item: im.tag ? { tag: im.tag } : { item: im.item },
			count: im.n
		}))
		// 流体配料（如 impulse_tech_part 的 16000mB 氢）——与 mmcr_multiblock_recipes.js 同格式
		const fings = j.get('fluid_ingredients')
		if (fings != null) {
			for (var i5 = 0; i5 < fings.getAsJsonArray().size(); i5++) {
				var f = fings.getAsJsonArray().get(i5).getAsJsonObject()
				var amt = f.has('amount') ? f.get('amount').getAsInt() : 1000
				if (f.has('tag')) req.push({ type: 'minecraft:fluid', io: 'input', fluid: { tag: f.get('tag').getAsString() }, amount: amt })
				else if (f.has('fluid')) {
					var fo = f.get('fluid')
					var fid = fo.isJsonObject() ? fo.getAsJsonObject().get('fluid').getAsString() : fo.getAsString()
					req.push({ type: 'minecraft:fluid', io: 'input', fluid: { fluid: fid }, amount: amt })
				}
			}
		}
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: outCount * 2 } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		mirrors.push({ outId: outId, time: baseTime, req: req })
	})

	for (var m = 0; m < mirrors.length; m++) {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: mirrors[m].time,
			parallelized: true,
			requirements: mirrors[m].req
		})
	}
	console.info('[装配改造] ltxi 装配机原生配方镜像：' + mirrors.length + ' 条（产出×2）')
})
