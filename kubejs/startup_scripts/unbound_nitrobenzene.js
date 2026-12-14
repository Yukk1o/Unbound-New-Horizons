// ============================================================
// 硝基苯流体（startup，2026-12-10 用户定稿：新增燃料）
//
//   来源链：焦化机（煤 → 焦炭 + 杂酚油 + 煤焦油）
//          → 加氢焦油（已有）
//          → 苯（已有，精馏）
//          → 硝基苯（苯 + 硝酸 → 硝基苯，化学反应釜，本文件产物）
//
//   硝基苯 C6H5NO2：淡黄色油状液体，密度 1.199，杏仁味，
//   工业上是苯胺前体，本包作后续燃料/化工原料。
//   ⚠ startup 流体，新增需完整重启客户端/服务端。
// ============================================================
StartupEvents.registry('fluid', event => {
	event.create('nitrobenzene')
		.tint(0xE8DCA0)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1199)
			.viscosity(2000)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	console.info('[硝基苯] 注册流体 nitrobenzene（苯+硝酸→硝基苯，完整重启生效）')
})
