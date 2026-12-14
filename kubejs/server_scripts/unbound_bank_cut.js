// ============================================================================
// Unbound | 电容库/蓄电池退役 + 充能合金收敛 + 能量立方机壳替换
//                                             （2026-12-06 用户指令批次）
//
// 【用户指令】
//   1) EIO 充能合金锭 EIO 合金炉配方全部删除，只允许 MMCR 电弧合金炉烧炼
//      （MMCR 版 add('conductive_ingot',...) 在 unbound_arc_alloy_full.js，保留）
//   2) EIO 所有电容库配方删除
//   3) IE 中压(mv)/高压(hv)蓄电池配方删除（低压 lv 保留）
//   4) MEK 基础能量立方：钢质机壳 → 现代化机器外壳（kubejs:modern_machine_casing）
//      MEK 高级能量立方：基础立方 → 高级现代化机器外壳（kubejs:elite_machine_casing），
//      且灌注合金（alloys/infused）→ 强化合金（alloys/reinforced）
//
// 【已实证（jar 反查，非猜）】
//   · EIO 充能合金锭「烧炼」配方只有 1 条：enderio:alloy_smelting/conductive_alloy_ingot
//     （铁锭+铜锭 → ×2，3200 FE）。
//     ⚠ 用户指令中的「导电合金锭烧出充能合金锭」配方不存在：全量扫描 enderio 与
//       enderio_evolution 两 jar 的 140+ 配方文件，无任何配方以 redstone_alloy_ingot
//       为输入或产出充能合金锭（EVO 版配方已全部走 MMCR 电弧炉桥）。
//   · EIO 电容库配方 8 条（含 upgrade 与 erase 擦除）；basic/double_layer/octadic
//     是「电容」物品非电容库方块，未删。
//   · IE 蓄电池配方 id：immersiveengineering:crafting/capacitor_mv / capacitor_hv。
//   · MEK 能量立方配方（mek_data）：basic P=steel_casing；advanced P=basic_energy_cube、
//     A=tag mekanism:alloys/infused（→ 换 mekanism:alloys/reinforced，即强化合金，
//     其 tag 实值 = #c:alloys/elite）。
//
// 【生效】server 脚本，/reload 即可。
// ============================================================================
ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// 1) 充能合金锭（energetic_alloy_ingot，EIO中文=充能合金锭）：
	//    删 EIO 合金炉烧炼配方（红石+导电合金锭+金锭→×2，4800µI）
	//    （2026-12-06 20:48 截图实证：此前误删的是导电合金锭 conductive_alloy_ingot
	//     的铁+铜配方；用户所指「充能合金锭」实为 energetic_alloy_ingot）
	//    MMCR 电弧炉版 add('energetic_ingot',...) 保留
	// --------------------------------------------------------
	event.remove({ id: 'enderio:alloy_smelting/energetic_alloy_ingot' })
	event.remove({ type: 'enderio:alloy_smelting', output: 'enderio:energetic_alloy_ingot' })

	// 导电合金锭（conductive_alloy_ingot，铁+铜→×2）：2026-12-06 用户拍板恢复原配方
	// （此前按误判删除，现不再删除；MMCR 电弧炉版并存）

	// 诊断：删除后遍历 EIO 合金炉类型全部配方，若还有产充能合金锭的会打印真实 id
	// （KubeJS 7 的 KubeRecipe 没有 outputItems 属性，用原始 json 字符串检测最稳）
	var leak = 0
	event.forEachRecipe({ type: 'enderio:alloy_smelting' }, r => {
		if (String(r.json).indexOf('energetic_alloy_ingot') >= 0) {
			leak++
			console.warn('[Unbound/诊断] 充能合金锭配方未被删掉！真实id = ' + r.id)
		}
	})
	console.info('[Unbound/诊断] EIO 合金炉类型共 ' + leak + ' 条充能合金锭配方残留（0=已删干净）')

	// --------------------------------------------------------
	// 2) EIO 电容库：配方全删
	// --------------------------------------------------------
	event.remove({ id: 'enderio:basic_capacitor_bank' })
	event.remove({ id: 'enderio:advanced_capacitor_bank' })
	event.remove({ id: 'enderio:advanced_capacitor_bank_upgrade' })
	event.remove({ id: 'enderio:vibrant_capacitor_bank' })
	event.remove({ id: 'enderio:vibrant_capacitor_bank_upgrade' })
	// 擦除（清空充电）配方同属电容库，一并删
	event.remove({ id: 'enderio:erase_basic_capacitor_bank' })
	event.remove({ id: 'enderio:erase_advanced_capacitor_bank' })
	event.remove({ id: 'enderio:erase_vibrant_capacitor_bank' })

	// --------------------------------------------------------
	// 3) IE 蓄电池：中压/高压删，低压保留
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/capacitor_mv' })
	event.remove({ id: 'immersiveengineering:crafting/capacitor_hv' })

	// --------------------------------------------------------
	// 4) MEK 能量立方：机壳替换 + 高级版合金替换
	//    原配方：AEA / IPI / AEA（A=合金×4角，E=能量板，I=锭，P=机壳/上一档立方）
	// --------------------------------------------------------
	// 基础能量立方：P 钢质机壳 → 现代化机器外壳
	event.remove({ id: 'mekanism:energy_cube/basic' })
	event.remove({ output: 'mekanism:basic_energy_cube' })
	event.custom({
		type: 'mekanism:mek_data',
		category: 'misc',
		pattern: ['AEA', 'IPI', 'AEA'],
		key: {
			A: { tag: 'mekanism:alloys/basic' },
			E: { item: 'mekanism:energy_tablet' },
			I: { tag: 'c:ingots/iron' },
			P: { item: 'kubejs:modern_machine_casing' }
		},
		result: { count: 1, id: 'mekanism:basic_energy_cube' }
	}).id('kubejs:energy_cube/basic')

	// 高级能量立方：P 基础立方 → 高级现代化机器外壳；A 灌注合金 → 强化合金
	event.remove({ id: 'mekanism:energy_cube/advanced' })
	event.remove({ output: 'mekanism:advanced_energy_cube' })
	event.custom({
		type: 'mekanism:mek_data',
		category: 'misc',
		pattern: ['AEA', 'IPI', 'AEA'],
		key: {
			A: { tag: 'mekanism:alloys/reinforced' },
			E: { item: 'mekanism:energy_tablet' },
			I: { tag: 'c:ingots/osmium' },
			P: { item: 'kubejs:elite_machine_casing' }
		},
		result: { count: 1, id: 'mekanism:advanced_energy_cube' }
	}).id('kubejs:energy_cube/advanced')

	console.info('[Unbound/电容与立方] EIO充能合金烧炼已删(只留MMCR电弧炉)；EIO电容库×8配方删除；' +
		'IE中压/高压蓄电池配方删除(lv保留)；MEK基础立方→现代化机壳、高级立方→高级现代化机壳+强化合金')
})
