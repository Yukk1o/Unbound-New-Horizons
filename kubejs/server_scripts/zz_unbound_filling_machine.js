// ============================================================
// 基础/高级灌装器 · 配方镜像（2026-12-13 用户定稿）
//
//   两台机器 = new_horizoncore:basic_filling_machine / advanced_filling_machine
//   配方类型  = new_horizoncore:basic_filling / advanced_filling
//
//   灌装器拥有 IE 灌装机（immersiveengineering:bottling_machine）的全部配方。
//   数据源：IE 灌装配方分散在 4 个 server 脚本里且多为 event.custom 注册，
//   zz_ 前缀脚本的 forEachRecipe 受 reload 时序限制看不到同批脚本新增的配方，
//   因此这里按各注册脚本的实际内容 1:1 硬编码镜像表（与 IE 灌装机完全对应）。
//
//   镜像标准：
//     基础机 = 原样复制（duration 100t / 与 IE 灌装机默认一致）；
//     高级机 = 工时 ×0.85 + 功率分档（≤2项 280 / 3~4项 320 / ≥5项 360 FE/t）。
//
//   ⚠ 只镜像配方，不改任何现有 IE 灌装机配方、不重复注册。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['new_horizoncore'] == null) return

	var BASIC = 'new_horizoncore:basic_filling'
	var ADVANCED = 'new_horizoncore:advanced_filling'

	// ---------- IE 灌装机镜像表 ----------
	// 每项：{ in: 输入(物品或tag对象), fluid: 流体(tag对象或具体item), amount: mB, out: 输出物品id, count, duration }
	var list = []

	// ① 污浊粉洗净：水 250mB（矿链 17 种金属）
	var WASH = [
		['mekanism:dirty_dust_iron',      'mekanism:dust_iron'],
		['mekanism:dirty_dust_gold',      'mekanism:dust_gold'],
		['mekanism:dirty_dust_copper',    'mekanism:dust_copper'],
		['mekanism:dirty_dust_lead',      'mekanism:dust_lead'],
		['mekanism:dirty_dust_uranium',   'mekanism:dust_uranium'],
		['kubejs:dirty_dust_nickel',      'immersiveengineering:dust_nickel'],
		['kubejs:dirty_dust_silver',      'immersiveengineering:dust_silver'],
		['kubejs:dirty_dust_aluminum',    'immersiveengineering:dust_aluminum'],
		['kubejs:dirty_dust_cobalt',      'abyssia:cobalt_powder'],
		['kubejs:dirty_dust_manganese',   'abyssia:manganese_powder'],
		['kubejs:dirty_dust_tungsten',    'abyssia:tungsten_powder'],
		['kubejs:dirty_dust_vanadium',    'abyssia:vanadium_powder'],
		['kubejs:dirty_dust_yttrium',     'abyssia:yttrium_powder'],
		['kubejs:dirty_dust_tellurium',   'abyssia:tellurium_powder'],
		['kubejs:dirty_dust_titanium',    'unbound:titanium_dust'],
		['kubejs:dirty_dust_niobium',     'kubejs:dust_niobium'],
		['mekanism:dirty_dust_osmium',    'mekanism:dust_osmium']
	]
	WASH.forEach(function (w) {
		list.push({ in: { item: w[0] }, fluid: { tag: 'minecraft:water' }, amount: 250, out: w[1], count: 1, duration: 100 })
	})
	// ② 钛铁矿洗净（unbound_ilmenite_chain.js）
	list.push({ in: { item: 'kubejs:dirty_ilmenite_dust' }, fluid: { tag: 'minecraft:water' }, amount: 250, out: 'kubejs:ilmenite_dust', count: 1, duration: 100 })
	// ③ 污浊砷化镓粉洗净（unbound_circuit_components.js）
	list.push({ in: { item: 'kubejs:dirty_gallium_arsenide_dust' }, fluid: { tag: 'minecraft:water' }, amount: 250, out: 'kubejs:gallium_arsenide_dust', count: 1, duration: 100 })
	// ④ 酚醛电路板（树脂基板 + 酚醛树脂 250mB）
	list.push({ in: { item: 'kubejs:resin_board' }, fluid: { tag: 'c:phenolic_resin' }, amount: 250, out: 'kubejs:phenolic_circuit_board', count: 1, duration: 100 })
	// ⑤ 电木混合物（锯末×2 + 酚醛树脂 250mB）
	list.push({ in: { tag: 'c:dusts/wood' }, inCount: 2, fluid: { tag: 'c:phenolic_resin' }, amount: 250, out: 'kubejs:bakelite_mixture', count: 1, duration: 100 })

	// ---------- MBD2 配方构造 ----------
	function itemInput(obj, count) {
		if (obj.item) return { content: { item: obj.item, count: count || 1 } }
		if (obj.tag) return { content: { tag: obj.tag, count: count || 1 } }
		return { content: { item: String(obj), count: count || 1 } }
	}
	function fluidContent(f, amount) {
		if (f.tag) return { tag: f.tag, amount: amount }
		if (f.fluid) return { fluid: f.fluid, amount: amount }
		if (f.item) return { fluid: f.item, amount: amount }
		return { fluid: String(f), amount: amount }
	}

	var basicCount = 0
	var advCount = 0
	for (var i = 0; i < list.length; i++) {
		var r = list[i]
		var inputs = {
			item: [itemInput(r.in, r.inCount || 1)],
			fluid: [{ content: fluidContent(r.fluid, r.amount) }],
			forge_energy: [{ content: 1, perTick: true }]
		}
		var outputs = { item: [{ content: { item: r.out, count: r.count || 1 } }] }

		// 基础机：原样复制
		event.custom({
			type: BASIC,
			priority: 0,
			duration: r.duration,
			inputs: JSON.parse(JSON.stringify(inputs)),
			outputs: JSON.parse(JSON.stringify(outputs))
		}).id('kubejs:filling_mirror/basic_' + i)
		basicCount++

		// 高级机：工时 ×0.85 + 功率分档（输入 2 项：物品 + 流体 → 280 FE/t）
		var advInputs = JSON.parse(JSON.stringify(inputs))
		advInputs.forge_energy = [{ content: 280, perTick: true }]
		event.custom({
			type: ADVANCED,
			priority: 0,
			duration: Math.max(1, Math.round(r.duration * 0.85)),
			inputs: advInputs,
			outputs: JSON.parse(JSON.stringify(outputs))
		}).id('kubejs:filling_mirror/adv_' + i)
		advCount++
	}

	console.info('[灌装器] IE灌装配方镜像完成：基础机 ' + basicCount + ' 条 / 高级机 ' + advCount +
		' 条（污浊粉洗净17 + 钛铁矿 + 砷化镓 + 酚醛板 + 电木混合物，共 ' + list.length + ' 类）')
})
