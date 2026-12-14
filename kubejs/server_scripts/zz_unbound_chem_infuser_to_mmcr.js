// ============================================================
// MEK 化学灌注器 → MMCR 化学反应釜 · 配方复制（2026-12-05 复核版 v3）
//
//   把包内所有 mekanism:chemical_infusing 配方复制成
//   unboundmm:chem_reactor 的 mmcr:machine_recipe：
//     已有同产物配方的 → 跳过（不重复注册）
//     没有的             → 新增
//
//   "已有" 的判定 = 反应釜池里已存在同输出化学品（按 id 比对，
//   再核对 amount 是否一致；不一致会单独 WARN 出来）。
//
//   ⚠ 两个来源：
//     ① event.forEachRecipe 扫 jar 自带的灌注配方（实测 17 条）
//     ② MIRROR 硬编码表 —— KubeJS 自建的灌注配方
//        （unbound_teflon.js：四氟乙烯、氢氟酸）
//
//   ⚠⚠ 为什么 ② 必须硬编码（2026-12-05 两次实测踩坑）：
//     · forEachRecipe 只扫得到"本次 reload 已加载的 jar 配方"，
//       同一 reload 内别的脚本 event.custom 出来的配方它完全看不见
//       → 四氟乙烯永远复制不进来（源 17 条 = 纯 jar 数量）。
//     · 想用 global 做跨脚本登记表也行不通：KubeJS 的 global 在
//       server 脚本里只读，赋值直接报
//       "'global' cannot be assigned to in client or server scripts"，
//       而且这错会让 unbound_teflon.js 整个脚本加载失败（连原配方都没了）。
//   → 改 unbound_teflon.js 里那两条配方的输入/产出量时，同步改本表。
//
//   ⚠ 文件名 zz_ 前缀：保证在所有配方脚本之后执行。
//   ⚠ 结构侧必须放 api.anyOfChemicalPorts() 才能实际使用这些配方
//     （见 server_scripts/mmcr_multiblock_structures.js）。
//
//   日志格式（/reload 后在 latest.log 里搜 [MEK→MMCR] 即可核对）：
//     + <产物>  <左输入> + <右输入> → <产物量>
//     = <产物>  已有，跳过
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['mmcr'] == null || Platform.mods['mekanism'] == null) return

	const POOL = 'unboundmm:chem_reactor'
	const TICK_TIME = 200
	const FE_PER_TICK = 210

	// KubeJS 自建灌注配方的镜像表（与 unbound_teflon.js 一一对应）
	const MIRROR = [
		{
			src: 'unbound:mek/chemical_infusing/tetrafluoroethylene',
			lid: 'mekanism:ethene', la: 1,
			rid: 'mekanism:hydrofluoric_acid', ra: 4,
			oid: 'unbound:tetrafluoroethylene', oa: 1
		},
		{
			src: 'unbound:mek/chemical_infusing/hydrofluoric_acid',
			lid: 'mekanism:hydrogen', la: 1,
			rid: 'unbound:fluorine', ra: 1,
			oid: 'mekanism:hydrofluoric_acid', oa: 2
		}
	]

	// ---------- ① 收集化学釜里已有配方的输出化学品 ----------
	//   key = 输出化学品 id，value = 输出量（用于核对）
	//   ⚠ 这段只能看到"已加载"的配方；同一次 reload 里别的脚本注册的化学釜
	//     配方它看不到（同上坑），所以 intra-run 判重（见 collect 末尾）也补了一遍。
	//   ⚠ 2026-12-10 迁移：配方类型从 mmcr:machine_recipe 改为
	//     new_horizoncore:chemical_reactor，结构从 requirements 改为 outputs。
	const existing = {}
	event.forEachRecipe({ type: 'new_horizoncore:chemical_reactor' }, r => {
		const j = r.json
		if (!j.has('outputs')) return
		const outs = j.getAsJsonObject('outputs')
		if (!outs.has('mek_chemical')) return
		const chems = outs.getAsJsonArray('mek_chemical')
		for (let i = 0; i < chems.size(); i++) {
			const o = chems.get(i).getAsJsonObject()
			if (!o.has('content')) continue
			const c = o.get('content').getAsJsonObject()
			if (!c.has('chemical')) continue
			const id = String(c.get('chemical').getAsString())
			if (existing[id] == null) existing[id] = c.has('amount') ? c.get('amount').getAsInt() : -1
		}
	})

	// ---------- ② 两个来源统一收口 ----------
	const pending = []
	const skipped = []
	let sourceTotal = 0

	const collect = (lid, rid, la, ra, oid, oa, src) => {
		sourceTotal++
		if (existing[oid] != null) {
			skipped.push(oid)
			if (existing[oid] !== oa) {
				console.warn('[MEK→MMCR] ⚠ 产物量不一致，仍按"已有"跳过：' + oid +
					'（反应釜 ' + existing[oid] + ' / 灌注器 ' + oa + '）')
			}
			return
		}
		pending.push({ lid, rid, oid, la, ra, oa, src })
		// 登记到已有表，避免两个来源里的同一条配方被注册两次
		existing[oid] = oa
	}

	// ②-a jar 自带灌注配方
	event.forEachRecipe({ type: 'mekanism:chemical_infusing' }, r => {
		const j = r.json
		if (!j.has('left_input') || !j.has('right_input') || !j.has('output')) return
		const L = j.get('left_input').getAsJsonObject()
		const R = j.get('right_input').getAsJsonObject()
		const O = j.get('output').getAsJsonObject()
		if (!L.has('chemical') || !R.has('chemical') || !O.has('id')) return
		collect(
			String(L.get('chemical').getAsString()), String(R.get('chemical').getAsString()),
			L.has('amount') ? L.get('amount').getAsInt() : 1,
			R.has('amount') ? R.get('amount').getAsInt() : 1,
			String(O.get('id').getAsString()),
			O.has('amount') ? O.get('amount').getAsInt() : 1,
			r.getId() != null ? String(r.getId()) : 'jar'
		)
	})

	// ②-b KubeJS 自建灌注配方（forEachRecipe 不可见，走硬编码镜像表）
	MIRROR.forEach(c => collect(c.lid, c.rid, c.la, c.ra, c.oid, c.oa, c.src + ' [mirror]'))

	// ---------- ③ 注册为 BD2 化学反应釜配方 ----------
	pending.forEach(c => {
		global.UB_CHEM_REACTOR(event, TICK_TIME, [
			{ type: 'mekanism:chemical', io: 'input', id: c.lid, amount: c.la },
			{ type: 'mekanism:chemical', io: 'input', id: c.rid, amount: c.ra },
			{ type: 'mekanism:chemical', io: 'output', id: c.oid, amount: c.oa },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: FE_PER_TICK }
		],
		// ⚠ c.oid 是 JsonElement.getAsString() 返回的 java.lang.String，
		//   直接 .replace(正则, '_') 会被 Rhino 匹配到 Java 的 replace(char,char)
		//   重载而抛 "Cannot convert /.../ to char"，必须先用 String() 转成 JS 原生字符串。
		'unbound:mmcr/chem_infuser/' + String(c.oid).replace(/[^a-z0-9_]/gi, '_'))

		console.info('[MEK→MMCR] + ' + c.oid + '  ' + c.lid + ':' + c.la +
			' + ' + c.rid + ':' + c.ra + ' → ' + c.oid + ':' + c.oa + '   (源 ' + c.src + ')')
	})

	skipped.forEach(id => {
		console.info('[MEK→MMCR] = ' + id + '  已有同产物配方，跳过')
	})

	console.info('[MEK→MMCR] 化学灌注配方复制：源 ' + sourceTotal + ' 条（jar ' +
		(sourceTotal - MIRROR.length) + ' + 自建 ' + MIRROR.length + '）→ 新增 ' +
		pending.length + ' 条，跳过已有 ' + skipped.length + ' 条（反应釜池 ' + POOL + '）')
})


// ============================================================
// LTX 化学反应器 → BD2 化学反应釜（2026-12-12 用户定稿）
//
//   把 ltxi:chem_lab 的 ltxi:chemical_reacting 配方整体移植到
//   new_horizoncore:chemical_reactor，然后删除 chem_lab 机器本体配方。
//   本块在 zz_ 脚本末尾，字典序晚于所有配方脚本，能清掉同 reload 内
//   其他脚本新加的 ltxi:chemical_reacting 配方。
//
//   ⚠ ltxi:chemical_reacting/circuit_board（电路底板）在 recipes.js 中
//     已被刻意删除并改走装配机，这里不恢复。
//   ⚠ LTX 配方 JSON 不含能量字段，BD2 反应釜必须显式 forge_energy；
//     统一按反应釜既有标准 210 FE/t 填（用户未另行指定）。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['ltxi'] == null) return

	// ① 删除 LTX 化学反应器机器本体配方
	event.remove({ id: 'ltxi:shaped_recipes/chem_lab' })
	event.remove({ output: 'ltxi:chem_lab' })

	// ② 删除全部 LTX 化学反应配方（下面重新注册到 BD2 反应釜）
	event.remove({ type: 'ltxi:chemical_reacting' })

	var EN = { type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }

	// ③ 聚合物锭：单体化学品 + 氧气 125mB → 聚合物锭（LTX 原时长默认 100t）
	global.UB_CHEM_REACTOR(event, 100, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'ltxi:monomer_chemical' }, count: 1 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { tag: 'c:oxygen' }, amount: 125 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'ltxi:polymer_ingot' }, count: 1 },
		EN
	], 'unbound:mmcr/chem_reactor/ltx_polymer_ingot')

	// ④ 翠绿战剂：电化化学品×2 + 绿酸 8000mB + 氢 2000mB → 翠绿战剂（900t）
	global.UB_CHEM_REACTOR(event, 900, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'ltxi:electric_chemical' }, count: 2 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'ltxi:viridic_acid' }, amount: 8000 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { tag: 'c:hydrogen' }, amount: 2000 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'ltxi:viridic_weapon_chemical' }, count: 1 },
		EN
	], 'unbound:mmcr/chem_reactor/ltx_viridic_weapon_chemical')

	// ⑤ 双层电容：基础电容 + 充能合金锭×2 + 氧气 125mB → 双层电容×2（400t）
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'enderio:basic_capacitor' }, count: 1 },
		{ type: 'minecraft:item', io: 'input', item: { item: 'enderio:energetic_alloy_ingot' }, count: 2 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { tag: 'c:oxygen' }, amount: 125 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'enderio:double_layer_capacitor' }, count: 2 },
		EN
	], 'unbound:mmcr/chem_reactor/ltx_double_layer_capacitor')

	// ⑥ 铌湿法萃取：铌酸液 1000mB + 寒酮 500mB → 五氧化二铌 + 寒酮 400mB（400t）
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:niobium_solution' }, amount: 1000 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:cryoketone' }, amount: 500 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:niobium_pentoxide' }, count: 1 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:cryoketone', amount: 400 } },
		EN
	], 'unbound:mmcr/chem_reactor/ltx_niobium_solvent_extraction')

	console.info('[LTX→化学釜] 已移植 4 条化学反应配方；ltxi:chem_lab 本体配方与 ltxi:chemical_reacting 全部旧配方已删除')
})
