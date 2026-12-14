// ============================================================
// 工业炸药链：物品与流体注册（startup）  2026-12-03
// ============================================================
// 用户定稿：LV 阶段补一条「固体炸药 → 工业 TNT」的化工支线，
// 原料全部落在既有 MEK 化工链上（氨 / 氧 / 硫酸），不新增矿种。
//
// 主链（全在 MMCR 化学反应釜）：
//   煤+氢 → 甲苯 →(混酸硝化) 固体炸药 →(3×3) 工业 TNT
//   氨+氧 → 硝酸（奥斯特瓦尔德法一锅）
//   硫酸走 MEK 既有路线：硫 → SO2 → SO3 →(水吸收) 硫酸，本链只作为消耗品买入
//
// ⚠ 为什么硝酸、甲苯是自定义流体而不是 MEK 化学品：
//   MEK 10.7 化学品表只有 氢/氧/氯/氯化氢/氟化氢/硫酸/SO2/SO3/乙烯/钠/锂/碳/蒸汽，
//   **没有硝酸、没有氨、没有甲苯**，注册表硬编码，KubeJS 加不进去。
//   所以只有 氧/氢/硫酸 走 MEK 管网，其余一律 KubeJS 流体（与尼龙链同规矩）。
//
// ⚠ 贴图共用 reagent_still / reagent_flowing（灰度），靠 tint 区分颜色。
// ============================================================

StartupEvents.registry('item', event => {
	// 固体炸药：淡黄色结晶（工业 TNT 的粗制品，含少量二硝基甲苯同系物）
	event.create('solid_explosive')
		.texture('kubejs:item/solid_explosive')
})

StartupEvents.registry('fluid', event => {
	// —— 甲苯（toluene）：硝化底物，煤焦油芳烃 ——
	//   真实锚点：煤焦油分馏 / 催化重整，苯与甲苯同源（苯约 70%、甲苯约 15%）
	event.create('toluene')
		.tint(0xC9B79A)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(867)
			.viscosity(590)
			.temperature(290)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// —— 硝酸（nitric acid）：硝化剂，氨氧化法产物 ——
	//   真实锚点：4NH3 + 5O2 → 4NO + 6H2O；2NO + O2 → 2NO2；3NO2 + H2O → 2HNO3 + NO
	//   净式 NH3 + 2O2 → HNO3 + H2O，所以配方里氧:氨 = 2:1
	//   工业品因溶有 NO2 呈淡黄，这里 tint 取淡稻草色
	event.create('nitric_acid')
		.tint(0xF2E4B4)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1510)
			.viscosity(180)
			.temperature(280)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)
})
