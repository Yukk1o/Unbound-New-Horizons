// ============================================================
// 尼龙 6 链：物品与流体注册（startup）  2026-12-02
// ============================================================
// 用户定稿：尼龙 6 六步路线 + 纤维/布下游 + T2 化学反应釜门槛
//
// 主链（全在 MMCR 化学反应釜，末步在 MEK 加压反应室）：
//   煤 →(干馏) 煤焦油 →(加氢精制) 加氢焦油 →(精馏) 苯 → 环己烷 → 环己酮 → 环己酮肟 → 己内酰胺 → 尼龙 6
//   支线：苯 + 氢 → 氨（苯蒸汽重整，肟化用）
//   下游：尼龙 6 →(HTR 拉丝) 尼龙纤维 →(装配机/装配厂) 尼龙布
//
// ⚠ 为什么中间体全是自定义流体：
//   Mekanism 10.7 化学品表（lang 全量核对）只有 氢/氧/氯/氯化氢/氟化氢/
//   硫酸/SO2/SO3/乙烯/钠/锂/碳/蒸汽 这批，**没有氨、没有苯、没有氮气**。
//   化学品注册表是 MEK 硬编码的，KubeJS 加不进去，所以只有氢、氧、硫酸
//   走 MEK 气体管网，其余全部做成 KubeJS 流体。
//
// ⚠ 流体贴图共用 reagent_still / reagent_flowing（灰度），靠 tint 区分颜色。
//   5 种试剂各画一套图没有收益，管道里玩家认的是颜色不是纹理细节。
// ============================================================

StartupEvents.registry('item', event => {
	// 己内酰胺：白色片状晶体（贝克曼重排产物）
	event.create('caprolactam')
		.texture('kubejs:item/caprolactam')

	// 尼龙 6：乳白树脂粒（聚合产物，下游一切尼龙制品的母料）
	event.create('nylon_6')
		.texture('kubejs:item/nylon_6')

	// 尼龙纤维：高温拉丝后的丝束
	event.create('nylon_fiber')
		.texture('kubejs:item/nylon_fiber')

	// 尼龙布：平纹织物
	event.create('nylon_cloth')
		.texture('kubejs:item/nylon_cloth')
})

StartupEvents.registry('fluid', event => {
	// —— 氨（ammonia）：肟化剂，煤基合成氨支线产品 ——
	//   真实锚点：煤气化 → 合成气 → 哈伯法合成氨
	event.create('ammonia')
		.tint(0x9FD8E8)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(700)
			.viscosity(200)
			.temperature(240)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// —— 煤焦油（coal_tar）：煤干馏冷凝产物，深褐近黑、极粘 ——
	//   真实锚点：煤在隔绝空气下 900~1100℃ 干馏，挥发物冷凝得到煤焦油，
	//   收率只有原煤的 3~5%，所以 4 份煤才出一份焦油是偏宽松的。
	event.create('coal_tar')
		.tint(0x2B2118)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.type(t => t
			.density(1200)
			.viscosity(6000)
			.temperature(330)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(1)
		.levelDecreasePerBlock(2)
		.tickRate(30)

	// —— 加氢焦油（hydrotreated_tar）：催化加氢脱硫脱氮后的精制焦油 ——
	//   真实锚点：煤焦油加氢精制（HDT），在 15~20MPa、380~420℃ 下把
	//   硫醇/噻吩、吡啶/喹啉这类杂原子打掉。不脱的话后面精馏会聚合结焦。
	//   颜色从近黑变棕黄，表示"干净了"。
	event.create('hydrotreated_tar')
		.tint(0x6B4A2A)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1050)
			.viscosity(2200)
			.temperature(310)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(20)

	// —— 苯（benzene）：芳环骨架，煤焦油加氢产物 ——
	event.create('benzene')
		.tint(0xD8C57A)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(876)
			.viscosity(600)
			.temperature(290)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// —— 环己烷（cyclohexane）：苯加氢产物 ——
	event.create('cyclohexane')
		.tint(0xC9DEDE)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(779)
			.viscosity(900)
			.temperature(290)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// —— 环己酮（cyclohexanone）：环己烷空气氧化产物（KA 油简化） ——
	event.create('cyclohexanone')
		.tint(0xE4B36A)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(947)
			.viscosity(1800)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(20)

	// —— 环己酮肟（cyclohexanone_oxime）：氨肟化产物 ——
	event.create('cyclohexanone_oxime')
		.tint(0xE6D9AE)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1000)
			.viscosity(2400)
			.temperature(310)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(20)

	// —— 熔融尼龙 6（molten_nylon）：2026-12-04 新增 ——
	//   己内酰胺开环聚合的直接产物是熔体，工业上经水下切粒才成为树脂粒。
	//   这里把"熔体 → 树脂粒"这一步交给流体固化机（不用模具）：
	//   反应釜出 200mB 熔体 → 固化机 200mB 出 1 个 kubejs:nylon_6。
	//   乳白偏米色，260℃ 熔融、高粘度。
	event.create('molten_nylon')
		.tint(0xF3EEDD)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1140)
			.viscosity(3200)
			.temperature(535)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(1)
		.levelDecreasePerBlock(2)
		.tickRate(25)
})

console.info('[尼龙链] 已注册：己内酰胺/尼龙6/尼龙纤维/尼龙布 + 氨/煤焦油/加氢焦油/苯/环己烷/环己酮/环己酮肟/熔融尼龙6')
