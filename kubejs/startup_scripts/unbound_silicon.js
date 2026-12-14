// ============================================================
// 硅链物品与流体注册（startup）  2026-11-26
//   · kubejs:silicon_dust    硅粉     —— MEK 加压反应室(PRC) 产品
//   · kubejs:molten_silica   熔融二氧化硅（流体）—— MMCR 化学反应釜 熔沙产物
//   流向：任意沙 →化学反应釜→ 熔融二氧化硅 →加压反应室(+氢)→ 硅粉 + 水蒸汽
//   ⚠ 电解分离器输出只能是化学品（ChemicalStack），出不了硅粉，
//     故第②步走 PRC；氢气由电解分离器电解水提供，水蒸汽冷凝回水闭环
// ============================================================

StartupEvents.registry('item', event => {
	event.create('silicon_dust')
		.texture('kubejs:item/silicon_dust')
})

StartupEvents.registry('fluid', event => {
	event.create('molten_silica')
		.stillTexture('kubejs:fluid/molten_silica_still')
		.flowingTexture('kubejs:fluid/molten_silica_flowing')
		// 熔融石英：高温、高密度、极粘（流动慢）
		.type(t => t
			.density(2300)
			.viscosity(6000)
			.temperature(1700)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
			.fallDistanceModifier(0.5)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(20)
})
