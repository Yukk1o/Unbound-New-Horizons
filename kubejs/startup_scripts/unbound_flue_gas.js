// ============================================================
// 烟气（Flue Gas）—— 真空燃烧器的燃烧主产物（2026-12-10 二轮）
//
//   依据 ROADMAP S2-6：真空燃烧器 = 独立热源模块，
//     输入 燃料（流体）+ 纯氧；
//     输出 热 + 烟气（可回收 CO₂ / 水）。
//   结构里 S 口是「冷凝水出口」——冷凝水是烟气在积灰室冷下来的那一份，
//   所以配方同时给「烟气 + 冷凝水」两路，而不是只有水。
//
//   现实里烟气是 N₂/CO₂/H₂O 的混合气；本包没有 CO₂ 气体（Mek/元素模组都没有
//   carbon_dioxide 这个化学 id），所以把它做成一种自建流体，后续做「烟气洗涤 /
//   碳捕集」时直接吃它即可，不用再改燃烧器配方。
//
//   ⚠ 流体属 startup 注册：完整重启生效
// ============================================================
StartupEvents.registry('fluid', event => {
	event.create('flue_gas')
		.stillTexture('kubejs:fluid/flue_gas_still')
		.flowingTexture('kubejs:fluid/flue_gas_flowing')
		.type(t => t
			.density(-300)          // 比空气轻（热烟气上浮）
			.viscosity(300)
			.temperature(420)       // 出燃烧室就是热的
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(false)
			.canSwim(false)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(3)
		.tickRate(20)
		.noBucket()          // 高温烟气不装桶，避免多一个无贴图桶

	console.info('[烟气] 注册流体 kubejs:flue_gas（真空燃烧器主产物）')
})
