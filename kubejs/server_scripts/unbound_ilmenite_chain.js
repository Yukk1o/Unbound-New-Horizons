// ============================================================
// 钛铁矿专属矿链（server，/reload 生效）  2026-12-06
//
//   与「LTX 纯净钛链」并行，互不共用物品：
//
//   LTX 纯净钛链（原有，本文件不动）：
//     ltxi 钛矿/粗钛 → kubejs:clump_titanium（钛碎块）
//                    → kubejs:dirty_dust_titanium（污浊钛粉）
//                    → unbound:titanium_dust（钛粉）
//
//   钛铁矿链（本文件新建，入口 = 主世界钛铁矿）：
//     unbound:ilmenite_ore（钛铁矿石）/ unbound:raw_ilmenite（粗钛铁矿）
//       ─粉碎→ kubejs:ilmenite_clump（钛铁矿碎块）
//       ─再粉碎→ kubejs:dirty_ilmenite_dust（污浊钛铁矿粉）
//       ─洗净→ kubejs:ilmenite_dust（钛铁矿粉）
//       → 金红石产线（unbound_titanium_refining.js）
//
//   产出规则沿用统一矿链：1 粗矿 → 2 碎块（粉碎机 25% +1）；
//                          1 碎块 → 3 污浊粉（粉碎机 25% +1）；
//                          锤子手动 = 固定产出。
//   ⚠ 同时把 unbound:ilmenite_ore / raw_ilmenite 从 c:ores/titanium、
//     c:raw_materials/titanium 里摘出，避免被 MEK 钛链重复处理。
// ============================================================

ServerEvents.tags('item', event => {
	// —— 从钛标签摘出钛铁矿，防止两条链互相污染 ——
	event.remove('c:ores/titanium', 'unbound:ilmenite_ore')
	event.remove('c:raw_materials/titanium', 'unbound:raw_ilmenite')
	// 注：unbound:titanium_dust（钛粉）保留在 c:dusts/titanium —— 它是 LTX 纯净钛链的干净粉

	// —— 钛铁矿自己的标签 ——
	event.add('c:ores/ilmenite', 'unbound:ilmenite_ore')
	event.add('c:raw_materials/ilmenite', 'unbound:raw_ilmenite')
	event.add('c:clumps/ilmenite', 'kubejs:ilmenite_clump')
	event.add('c:dirty_dusts/ilmenite', 'kubejs:dirty_ilmenite_dust')
	event.add('c:dusts/ilmenite', 'kubejs:ilmenite_dust')
})

ServerEvents.recipes(event => {
	// 先清理可能绕过碎块/污浊粉的既有配方
	;[
		'immersiveengineering:crusher/ore_ilmenite',
		'immersiveengineering:crusher/raw_ore_ilmenite',
		'immersiveengineering:crusher/raw_block_ilmenite',
		'immersiveengineering:crafting/hammercrushing_ilmenite',
		'immersiveengineering:crafting/raw_hammercrushing_ilmenite',
		'enderio:sag_milling/ilmenite_ore',
		'enderio:sag_milling/raw_ilmenite',
		'enderio:sag_milling/ilmenite'
	].forEach(id => event.remove({ id }))

	// ---------- 矿石 / 粗矿 → 钛铁矿碎块×2（+25%） ----------
	event.custom({
		type: 'enderio:sag_milling', energy: 1200,
		input: { tag: 'c:raw_materials/ilmenite' },
		outputs: [
			{ item: { count: 2, id: 'kubejs:ilmenite_clump' } },
			{ item: { count: 1, id: 'kubejs:ilmenite_clump' }, chance: 0.25 }
		]
	}).id('kubejs:ilmenite_chain/clump_sag')

	event.custom({
		type: 'immersiveengineering:crusher', energy: 3000,
		input: { tag: 'c:raw_materials/ilmenite' },
		result: { basePredicate: { item: 'kubejs:ilmenite_clump' }, count: 2 },
		secondaries: [{ output: { item: 'kubejs:ilmenite_clump', count: 1 }, chance: 0.25 }]
	}).id('kubejs:ilmenite_chain/clump_crusher')

	event.custom({
		type: 'immersiveengineering:hammer_crushing',
		input: { tag: 'c:raw_materials/ilmenite' },
		result: { id: 'kubejs:ilmenite_clump', count: 2 }
	}).id('kubejs:ilmenite_chain/clump_hammer')

	// 矿石 → 粗矿（挖矿掉矿石块时的兜底）
	event.custom({
		type: 'enderio:sag_milling', energy: 1200,
		input: { tag: 'c:ores/ilmenite' },
		outputs: [{ item: { count: 1, tag: 'c:raw_materials/ilmenite' } }]
	}).id('kubejs:ilmenite_chain/ore_to_raw_sag')

	event.custom({
		type: 'immersiveengineering:crusher', energy: 3000,
		input: { tag: 'c:ores/ilmenite' },
		result: { basePredicate: { tag: 'c:raw_materials/ilmenite' }, count: 1 }
	}).id('kubejs:ilmenite_chain/ore_to_raw_crusher')

	// ---------- 碎块 → 污浊钛铁矿粉×3（+25%） ----------
	event.custom({
		type: 'enderio:sag_milling', energy: 1600,
		input: { item: 'kubejs:ilmenite_clump' },
		outputs: [
			{ item: { count: 3, id: 'kubejs:dirty_ilmenite_dust' } },
			{ item: { count: 1, id: 'kubejs:dirty_ilmenite_dust' }, chance: 0.25 }
		]
	}).id('kubejs:ilmenite_chain/dirty_sag')

	event.custom({
		type: 'immersiveengineering:crusher', energy: 3200,
		input: { item: 'kubejs:ilmenite_clump' },
		result: { basePredicate: { item: 'kubejs:dirty_ilmenite_dust' }, count: 3 },
		secondaries: [{ output: { item: 'kubejs:dirty_ilmenite_dust', count: 1 }, chance: 0.25 }]
	}).id('kubejs:ilmenite_chain/dirty_crusher')

	event.custom({
		type: 'immersiveengineering:hammer_crushing',
		input: { item: 'kubejs:ilmenite_clump' },
		result: { id: 'kubejs:dirty_ilmenite_dust', count: 3 }
	}).id('kubejs:ilmenite_chain/dirty_hammer')

	// ---------- 洗净：污浊粉 → 钛铁矿粉 ----------
	event.custom({
		type: 'immersiveengineering:bottling_machine',
		input: { basePredicate: { item: 'kubejs:dirty_ilmenite_dust' }, count: 1 },
		fluid: { tag: 'minecraft:water', amount: 250 },
		results: [{ basePredicate: { item: 'kubejs:ilmenite_dust' }, count: 1 }]
	}).id('kubejs:ilmenite_chain/wash_bottling')

	event.custom({
		type: 'mekanism:enriching',
		input: { count: 1, tag: 'c:dirty_dusts/ilmenite' },
		output: { count: 1, id: 'kubejs:ilmenite_dust' }
	}).id('kubejs:ilmenite_chain/wash_enriching')

	console.info('[钛铁矿链] 碎块→污浊粉→钛铁矿粉 就绪（SAG/IE碎石机/锤子 + 灌装机/富集室/炼药锅）')
})
