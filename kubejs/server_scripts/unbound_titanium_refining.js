// ============================================================
// 钛 · 金红石产线配方（server，/reload 生效）  2026-12-06
//
//   原料入口：kubejs:ilmenite_dust（钛铁矿粉，钛铁矿专属矿链洗净产物）
//   唯一出口：ltxi:titanium_ingot（钛锭，HTR 熔海绵钛）
//
//   ① 氯化      MMCR 反应釜     钛粉×2 + 碳×3 + 氯1200 → 四氯化钛800 + 氯化铁渣
//   ② 除杂      LTX 电解离心机   四氯化钛800 → 四氯化钛600 + 杂质渣（VOCl3/SiCl4）
//   ③ 氧化      MMCR 反应釜     四氯化钛600 + 氧600 → 金红石×2 + 回收氯900
//   ④ 还原      LTX 电解离心机   金红石×2 + 液态钠2000 → 海绵钛×2 + 氧化钠渣
//   ⑤ 钠回收    LTX 电解离心机   氧化钠渣 → 液态钠1600
//   ⑥ 熔炼      HTR             海绵钛×2 → 钛锭×1（600t / 1024FE，2026-12-06 普通档上调）
//   ⑦ 铁渣回收  LTX 电解离心机   氯化铁渣×2 → 铁粒 + 杂质渣
//   ⑧ 杂渣回收  LTX 电解离心机   杂质渣×3 → 钛粉×1（未反应料回炉）
//
//   ⚠ 氯/氧走 mekanism 化学品（MMCR 化学端口直接吃）；钠还原用液态钠，
//     玩家需用 MEK 旋转冷凝器把钠化学品转成液态钠后进离心机。
//   ⚠ MMCR 的 fluid 输出只认 minecraft:fluid 注册表，氯回收写成 mekanism:chlorine。
// ============================================================

ServerEvents.recipes(event => {
	const REACTOR = 'unboundmm:chem_reactor'
	// HTR 常量已随迁移删除（海绵钛熔炼 → new_horizoncore:htr，见 unbound_htr_mbd2.js）
	const ENERGY = fe => ({ type: 'neoforge:energy', io: 'input', fe_per_tick: fe })

	// ---------- ① 氯化：TiO2 + 2C + 2Cl2 → TiCl4 + 2CO ----------
	global.UB_CHEM_REACTOR(event, 300, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:ilmenite_dust' }, count: 2 },
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/coal' }, count: 3 },
		{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:chlorine', amount: 1200 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:titanium_tetrachloride', amount: 800 } },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:iron_chloride_slag', count: 1 } },
		ENERGY(32)
	], 'kubejs:titanium/chlorination')

	// ---------- ② 除杂：离心甩出 VOCl3 / SiCl4 ----------
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 200,
		fluid_ingredients: [
			{ amount: 800, fluid: 'kubejs:titanium_tetrachloride' }
		],
		fluid_results: [
			{ amount: 600, id: 'kubejs:titanium_tetrachloride' }
		],
		item_results: [
			{ count: 1, id: 'kubejs:impurity_slag' }
		]
	}).id('kubejs:titanium/purification')

	// ---------- ③ 氧化：TiCl4 + O2 → TiO2 + 2Cl2 ----------
	global.UB_CHEM_REACTOR(event, 320, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:titanium_tetrachloride' }, amount: 600 },
		{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 600 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:rutile', count: 2 } },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'mekanism:chlorine', amount: 900 } },
		ENERGY(32)
	], 'kubejs:titanium/oxidation')

	// ---------- ④ 钠热还原：TiO2 + 4Na → Ti + 2Na2O ----------
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 400,
		ingredients: [
			{ count: 2, item: 'kubejs:rutile' }
		],
		fluid_ingredients: [
			{ amount: 2000, fluid: 'mekanism:sodium' }
		],
		item_results: [
			{ count: 2, id: 'kubejs:sponge_titanium' },
			{ count: 1, id: 'kubejs:sodium_oxide_slag' }
		]
	}).id('kubejs:titanium/reduction')

	// ---------- ⑤ 钠回收：Na2O 电解 ----------
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 300,
		ingredients: [
			{ count: 1, item: 'kubejs:sodium_oxide_slag' }
		],
		fluid_results: [
			{ amount: 1600, id: 'mekanism:sodium' }
		]
	}).id('kubejs:titanium/sodium_recovery')

	// ---------- ⑥ 熔炼：海绵钛 → 钛锭 —— 已迁移 MBD2 版 HTR
	//   （unbound_htr_mbd2.js，海绵钛×2 → 钛锭，600t / 1024 FE/t 原值保留） ----------

	// ---------- ⑦ 氯化铁渣回收 ----------
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 240,
		ingredients: [
			{ count: 2, item: 'kubejs:iron_chloride_slag' }
		],
		item_results: [
			{ count: 2, id: 'minecraft:iron_nugget' },
			{ count: 1, id: 'kubejs:impurity_slag' }
		]
	}).id('kubejs:titanium/iron_slag_recovery')

	// ---------- ⑧ 杂质渣回收残余钛 ----------
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 300,
		ingredients: [
			{ count: 3, item: 'kubejs:impurity_slag' }
		],
		item_results: [
			{ count: 1, id: 'kubejs:ilmenite_dust' }
		]
	}).id('kubejs:titanium/impurity_recovery')

	console.info('[钛产线] 8 条配方已注册：氯化/除杂/氧化/还原/钠回收/熔炼/铁渣/杂渣')
})
