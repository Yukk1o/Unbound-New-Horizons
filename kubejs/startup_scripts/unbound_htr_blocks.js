// ============================================================
// 高温加工反应炉 · 结构方块与材料物品注册（KubeJS startup，需重启）
//   2026-12-11 HTR 迁移 MBD2 后从旧 unbound_high_temp_reactor.js 抽出：
//   机器本体/线圈/判档/轰鸣已由 new_horizoncore:HtrMachine 接管，本文件只保留
//   ① 结构方块（casing/core/vent，多方块 pattern 直接引用）与
//   ② 耐热材料物品（耐热合金/隔热棉/隔热钳/烫锭危险品）。
//   ⚠ 旧线圈 kubejs:coil_mkN / coil_mkN_lit 已删除（新线圈 =
//      new_horizoncore:htr_coil_mk1..5，MBD2 部件，冷/热 MachineState 自动切换）。
// ============================================================

StartupEvents.registry('item', event => {
	// —— 耐热材料体系 ——
	event.create('heat_resist_alloy').texture('kubejs:item/heat_resist_alloy').maxStackSize(64)
	event.create('insulation_cotton').texture('kubejs:item/insulation_cotton').maxStackSize(64)
	event.create('tongs').texture('kubejs:item/tongs').maxStackSize(1)

	// —— 烫锭（危险品：火焰抗性，仅真空冷冻机可处理）——
	event.create('hot_tholin_alloy').texture('kubejs:item/hot_tholin_alloy').maxStackSize(64).fireResistant()
	event.create('hot_tantalum_ingot').texture('kubejs:item/hot_tantalum_ingot').maxStackSize(64).fireResistant()
	event.create('hot_abyss_ingot').texture('kubejs:item/hot_abyss_ingot').maxStackSize(64).fireResistant()
})

StartupEvents.registry('block', event => {
	// —— 结构方块 ——
	event.create('htr_casing')
		.texture('unboundmm:block/htr_casing')
		.hardness(5).resistance(8)
	event.create('htr_core')
		.texture('unboundmm:block/htr_core')
		.hardness(5).resistance(8)
		.lightLevel(1)   // KubeJS lightLevel 是 0.0~1.0 浮点，内部 ×15；填 15 会算出 225 导致光照失效
	event.create('htr_vent')
		.texture('unboundmm:block/htr_vent')
		.hardness(5).resistance(8)
})
