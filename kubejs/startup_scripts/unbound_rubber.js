// ============================================================
// 橡胶链 · 注册（startup，需完整重启生效）
// 2026-12-06 用户指令：新增材料「液态橡胶 / 橡胶片」
//
// 链路（配方见 server_scripts/unbound_rubber.js）：
//   树脂×4 + 硫磺×1 --电弧合金炉--> 硫化橡胶×4（硫磺硫化交联）
//   硫化橡胶×4 --MMCR化学反应釜--> 液态橡胶 500mB
//   液态橡胶 250mB + IE板模具 --流体固化机--> 橡胶片×1
//
// 考据：真实橡胶 = 生胶（聚异戊二烯）加硫磺加热硫化，交联后才有弹性；
//   2026-12-06 用户拍板：树脂不能直接出液态橡胶，必须先硫化走合金炉。
// ============================================================

StartupEvents.registry('item', event => {
	// 硫化橡胶：树脂 + 硫磺经电弧合金炉硫化交联的中间品（深灰黑弹性胶块）
	event.create('vulcanized_rubber')
		.texture('kubejs:item/vulcanized_rubber')
		.maxStackSize(64)

	// 橡胶片：液态橡胶经固化机板模具冷却成型的片材
	event.create('rubber_sheet')
		.texture('kubejs:item/rubber_sheet')
		.maxStackSize(64)
})

StartupEvents.registry('fluid', event => {
	event.create('liquid_rubber')
		.tint(0x35373B)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		// 物理性质：比水重、极粘稠、常压熔体温度档
		.type(t => t
			.density(1200)
			.viscosity(3500)
			.temperature(400)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(3)
		.tickRate(30)
})
