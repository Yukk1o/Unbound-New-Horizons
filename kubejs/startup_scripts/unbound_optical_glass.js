// ============================================================
// 光学玻璃 · 化学合成链的流体注册（2026-12-05 用户委托 · v2 全流体版）
//
//   三元系钠钙光学玻璃，配料段全流体，所以这里一次性注册三种熔体：
//     kubejs:molten_silica        熔融二氧化硅（原有，注册在 unbound_silicon.js）
//     kubejs:molten_soda          熔融泡碱 Na₂CO₃    —— 助熔剂，851℃ 熔融
//     kubejs:molten_lime          熔融石灰 CaO        —— 网络稳定剂，2572℃ 熔融
//     kubejs:molten_optical_glass 熔融光学玻璃        —— 配合料澄清后的熔体
//
//   性质按真实熔盐/熔体给：泡碱熔体密度 2.54 g/cm³、粘度低（助熔剂本该稀），
//   石灰熔体密度 3.34 g/cm³、强碱强腐蚀、温度压到 2000K；
//   光学玻璃熔体 2400 / 4500 / 1673K（1400℃ 澄清温度）。
//   贴图统一沿用试剂灰度图 + tint，不额外画图（与液态焊锡同做法）。
//
//   ⚠ 新增流体属于 startup 注册：必须完全退出客户端再启动才生效，/reload 不算。
// ============================================================
StartupEvents.registry('fluid', event => {
	// —— 熔融泡碱（碳酸钠熔体）——
	event.create('molten_soda')
		.tint(0xEAF2F6)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.type(t => t
			.density(2540)
			.viscosity(1200)
			.temperature(1124)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
			.fallDistanceModifier(0.4)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(3)
		.tickRate(20)

	// —— 熔融石灰（氧化钙熔体）——
	event.create('molten_lime')
		.tint(0xFFF0CE)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.type(t => t
			.density(3340)
			.viscosity(6000)
			.temperature(2000)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
			.fallDistanceModifier(0.4)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(3)
		.tickRate(25)

	// —— 熔融光学玻璃（配合料澄清后的熔体）——
	event.create('molten_optical_glass')
		.tint(0xDCEFE3)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.type(t => t
			.density(2400)
			.viscosity(4500)
			.temperature(1673)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
			.fallDistanceModifier(0.4)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(25)
})
