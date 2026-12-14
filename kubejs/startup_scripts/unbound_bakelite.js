// ============================================================
// 电木 / 聚乙烯（2026-12-06 重构）
//
//   电木片      bakelite_sheet        深琥珀棕硬质板 —— IE 阶段结构/绝缘材料
//   聚乙烯片    polyethylene_sheet    乳白半透薄膜   —— 绝缘/封装材料
//
//   链路（全部走 MMCR 化学反应釜 + unbound 流体固化机，模具用 IE 板模具）：
//     锯末×2 + 酚醛树脂250mB --反应釜--> 液态电木500mB --固化机(板模具)--> 电木片×2
//     乙烯1000             --反应釜--> 液态聚乙烯1000mB --固化机(板模具)--> 聚乙烯片×2
//
//   2026-12-06 用户拍板：
//     · 删除 kubejs 自造的电木模具（改用 immersiveengineering:mold_plate）
//     · 删除电木坯（唯一出口是电木模具冲压，模具退了它就没下游，一并退场）
//
//   ⚠ 物品/流体注册属 startup 阶段：改这里必须完全退出客户端重进，/reload 无效
//   ⚠ 固化机配方是 jar 内硬编码表（FluidSolidifierBlockEntity.RECIPES），
//     新增条目走 F:/Unbound/jarpatch/rebuild.py 的 patch_solidifier()
//   ⚠ 贴图生成脚本：F:/Unbound/tmp_bakelite/gen.py、F:/Unbound/tmp_ethylene/gen_polyethylene.py
// ============================================================
StartupEvents.registry('item', event => {
	event.create('bakelite_sheet')
		.texture('kubejs:item/bakelite_sheet')
		.maxStackSize(64)

	event.create('polyethylene_sheet')
		.texture('kubejs:item/polyethylene_sheet')
		.maxStackSize(64)

	// 电木混合物（2026-12-06 15:20 用户定稿）：酚醛树脂浸锯末的未固化湿料，
	//   IE 阶段中间产物。IE 灌装机（锯末+树脂）→ 电木混合物 → IE 冲压机+板模具 → 电木片。
	event.create('bakelite_mixture')
		.texture('kubejs:item/bakelite_mixture')
		.maxStackSize(64)

	console.info('[塑料] 注册 电木片 / 聚乙烯片 / 电木混合物')
})

StartupEvents.registry('fluid', event => {
	// —— 液态电木：酚醛树脂 + 木粉填料的未固化熔体，深琥珀棕、极粘 ——
	//   真实电木在 150~180℃ 加压固化，这里把"固化成型"交给流体固化机 + 板模具
	event.create('molten_bakelite')
		.tint(0x8A4A1E)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1250)
			.viscosity(6000)
			.temperature(453)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(1)
		.levelDecreasePerBlock(2)
		.tickRate(30)

	// —— 液态聚乙烯：乙烯聚合后的熔体，乳白、半透、高粘 ——
	//   工业上经水下切粒成树脂粒，再熔融挤出成膜；这里一步到"熔体 → 板模具成型"
	event.create('molten_polyethylene')
		.tint(0xE8F0EE)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(920)
			.viscosity(4800)
			.temperature(463)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(1)
		.levelDecreasePerBlock(2)
		.tickRate(30)

	console.info('[塑料] 注册 液态电木 / 液态聚乙烯')
})
