// ============================================================
// 现代化多层复合合金材料 · 配方链（server，/reload 热更新）
// 2026-11-25 用户定稿：
//
//   ① 两种锭 → 粉：所有粉碎机都能磨（SAG / IE 碎石机 / MEK 粉碎机 / ltxi 研磨机）
//         enderio_evolution:construction_alloy_ingot 高强度铁合金锭 → kubejs:hs_iron_alloy_dust
//         enderio_evolution:vivid_alloy_ingot        生动合金锭     → kubejs:vivid_alloy_dust
//      康铜粉用 IE 自带 immersiveengineering:dust_constantan（整合包未退役）
//      ★ MEK 粉碎机（基础粉碎工厂）出 ×2，其余三台 ×1 —— 工厂专属产能优势
//
//   ② 三粉 →(工作台·无序) 现代化多层复合合金材料坯 ×1
//         高强度铁合金粉 + 康铜粉 + 生动合金粉
//
//   ③ 材料坯 →(IE 电弧炉) 现代化多层复合合金材料 ×3（51200 FE / 200t）
//      2026-11-25 二次调价：2 → 3，配合 ① MEK 粉碎 ×2，把复合材料单价压到原来的 ~45%
//
//   ④ 旧路线（3 锭辊压 / 3 高强度铁合金锭冲压）已从 unbound_plate_roller.js 移除，
//      复合合金材料只走「粉 → 坯 → 电弧炉」一条链
//
//   ⚠ 材料坯禁止进普通熔炉/高炉（兜底 remove，防联动模组按标签补配方）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['enderio_evolution'] == null || Platform.mods['immersiveengineering'] == null) {
		console.warn('[现代化复合合金] 缺 EVO 或 IE，配方链跳过')
		return
	}

	// --------------------------------------------------------
	// ① 锭 → 粉（四台粉碎机）
	// --------------------------------------------------------
	const DUSTS = [
		{ ingot: 'enderio_evolution:construction_alloy_ingot', dust: 'kubejs:hs_iron_alloy_dust', name: '高强度铁合金粉' },
		{ ingot: 'enderio_evolution:vivid_alloy_ingot',        dust: 'kubejs:vivid_alloy_dust',     name: '生动合金粉' }
	]

	DUSTS.forEach(d => {
		// T1 EIO 半自磨机
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { item: d.ingot },
			outputs: [{ item: { count: 1, id: d.dust } }]
		}).id(`kubejs:composite_alloy/${d.dust.split(':')[1]}_sag`)

		// T2 IE 碎石机
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:crusher',
			energy: 3000,
			input: { item: d.ingot },
			result: { basePredicate: { item: d.dust }, count: 1 }
		}).id(`kubejs:composite_alloy/${d.dust.split(':')[1]}_crusher`)

		// MEK 粉碎机（基础粉碎工厂专属优势，2026-11-25 用户定稿：锭 → 粉 ×2）
		//   其余三台（SAG / IE 碎石机 / ltxi 研磨机）仍是 ×1
		global.poolApi.regPoolRecipe(event, {
			type: 'mekanism:crushing',
			input: { count: 1, item: d.ingot },
			output: { count: 2, id: d.dust }
		}).id(`kubejs:composite_alloy/${d.dust.split(':')[1]}_mek`)

		// T3 ltxi 研磨机
		global.poolApi.regPoolRecipe(event, {
			type: 'ltxi:grinding',
			ingredients: [{ count: 1, item: d.ingot }],
			item_results: [{ count: 1, id: d.dust }]
		}).id(`kubejs:composite_alloy/${d.dust.split(':')[1]}_ltxi`)

		console.info(`[现代化复合合金] 锭→粉 ${d.name}：SAG / IE / ltxi 各 ×1，MEK 粉碎工厂 ×2`)
	})

	// --------------------------------------------------------
	// ② 三粉 → 材料坯（工作台·无序）
	// --------------------------------------------------------
	event.shapeless('kubejs:composite_alloy_billet', [
		'kubejs:hs_iron_alloy_dust',
		'immersiveengineering:dust_constantan',
		'kubejs:vivid_alloy_dust'
	]).id('kubejs:composite_alloy/billet_craft')

	// 兜底：清掉可能存在的旧工作台直出材料配方
	event.remove({ type: 'minecraft:crafting_shaped', output: 'kubejs:composite_alloy_ingot' })
	event.remove({ type: 'minecraft:crafting_shapeless', output: 'kubejs:composite_alloy_ingot' })

	// --------------------------------------------------------
	// ③ 材料坯 → 电弧炉 → 材料 ×3（2026-11-25 二次定稿：2 → 3）
	//    results 必须用 basePredicate 包裹，否则 IE 的 TagOutput 会把 count 丢掉
	// --------------------------------------------------------
	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:arc_furnace',
		additives: [],
		energy: 51200,
		time: 200,
		input: { item: 'kubejs:composite_alloy_billet' },
		results: [{ basePredicate: { item: 'kubejs:composite_alloy_ingot' }, count: 3 }]
	}).id('kubejs:composite_alloy/billet_arc')

	// --------------------------------------------------------
	// ④ 材料坯禁止普通熔炉/高炉（电弧炉专属）
	// --------------------------------------------------------
	event.remove({ type: 'minecraft:smelting', input: 'kubejs:composite_alloy_billet' })
	event.remove({ type: 'minecraft:blasting', input: 'kubejs:composite_alloy_billet' })

	// 兜底：两种新粉禁止回熔成锭（MEK 粉碎 ×2 若能被烧回锭就是无限增殖）
	DUSTS.forEach(d => {
		event.remove({ type: 'minecraft:smelting', input: d.dust })
		event.remove({ type: 'minecraft:blasting', input: d.dust })
	})

	// --------------------------------------------------------
	// ⑤ 材料板 composite_alloy_plate（2026-11-25 用户定稿）
	//    偏蓝深灰薄板，只允许机器产线：
	//      IE 金属冲压 2 材料 + 板模具 → 1 板（写在本文件不行，见下方说明）
	//      MMCR 辊压 1 材料 + 板模具（净零）→ 2 板（最省）
	//    ★ 硬规则（2026-11-25 用户定稿）：凡名字含「复合」的材料，一律不给工作台锤压配方
	//      （3 材料 + 锤手搓太便宜，会把机器产线架空）→ 下方兜底 remove 按输出清 shapeless
	//    ⚠ IE 冲压那条必须写在 unbound_plate_roller.js（那里有 remove({type:metal_press})）
	// --------------------------------------------------------
	const PLATE = 'kubejs:composite_alloy_plate'
	const INGOT = 'kubejs:composite_alloy_ingot'

	// 兜底：任何脚本/模组给材料板补的工作台无序配方（含锤压）一并清掉
	event.remove({ type: 'minecraft:crafting_shapeless', output: PLATE })
	event.remove({ type: 'minecraft:crafting_shaped', output: PLATE })

	// 辊压机：1 材料 + 板模具（不消耗）→ 2 板
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:plate_roller',
		tick_time: 160,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: INGOT }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_plate' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: PLATE, count: 2 } },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_plate', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// --------------------------------------------------------
	// ⑥ 4 材料板 + 2 电木片 + 2 劣质能量导管 →(工作台 无序) 1 现代化机器外壳
	//    2026-12-03 用户定稿：外壳补 2 片电木（绝缘衬板），配方从 2×2 改成无序
	//    2026-12-06 用户追加：再加 2 根劣质能量导管（enderio:conduit 带
	//      enderio_evolution:crude_energy_conduit 组件；输入侧带组件必须用
	//      neoforge:components + strict，直接写 { item, components } 不识别）
	// --------------------------------------------------------
	global.poolApi.regPoolRecipe(event, {
		type: 'minecraft:crafting_shapeless',
		category: 'misc',
		ingredients: [
			{ item: PLATE }, { item: PLATE }, { item: PLATE }, { item: PLATE },
			{ item: 'kubejs:bakelite_sheet' }, { item: 'kubejs:bakelite_sheet' },
			{ type: 'neoforge:components', items: 'enderio:conduit',
			  components: { 'enderio:conduit': 'enderio_evolution:crude_energy_conduit' }, strict: true, count: 2 }
		],
		result: { count: 1, id: 'kubejs:modern_machine_casing' }
	}).id('kubejs:composite_alloy/modern_casing')

	// --------------------------------------------------------
	// ⑦ 环模具 ring_mold（2026-11-25）
	//    与 cube_mold / bolt_mold 完全同规格：装配台 · 模具蓝图
	//    钢板 ×3 + 剪线钳 → 1（模具属工具，不消耗于冲压）
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:ring_mold' })
	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 3 },
			{ tag: 'immersiveengineering:tools/wirecutters' }
		],
		result: { id: 'kubejs:ring_mold', count: 1 }
	})
	console.info('[现代化复合合金] 环模具：装配台模具蓝图（钢板×3 + 剪线钳 → 1）')

	// --------------------------------------------------------
	// ⑧ 条模具 rod_mold（2026-12-04）
	//    与上文环模具完全同规格的模具蓝图，只把腔型换成长条腔
	//    唯一的用途：流体固化机里把四氟乙烯固化成四氟乙烯条
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:rod_mold' })
	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 3 },
			{ tag: 'immersiveengineering:tools/wirecutters' }
		],
		result: { id: 'kubejs:rod_mold', count: 1 }
	})
	console.info('[现代化复合合金] 条模具：装配台模具蓝图（钢板×3 + 剪线钳 → 1）')

	console.info('[现代化复合合金] 三粉 →(工作台) 坯 →(电弧炉 51200FE/200t) 材料 ×3；' +
		'材料 →(冲压/辊压) 板/棒/环；4 板 + 2 电木片 → 1 现代化机器外壳')
})

// ------------------------------------------------------------
// 标签：新粉 / 新材料板各挂 c: 标签，后续配方可统一引用
// ------------------------------------------------------------
ServerEvents.tags('item', event => {
	event.add('c:dusts/construction_alloy', 'kubejs:hs_iron_alloy_dust')
	event.add('c:dusts/vivid_alloy', 'kubejs:vivid_alloy_dust')
	event.add('c:plates/composite_alloy', 'kubejs:composite_alloy_plate')
})
