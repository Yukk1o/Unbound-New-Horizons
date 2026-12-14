// ============================================================
// Unbound 流体注册（startup）
// 当前：工业冷却液 industrial_coolant
//   · 用途定位（2026-11-23 定案）：工业合成——高温加工反应炉超频档 / 真空冷冻机
//   · 区别于本体 unbound:coolant（冷却液，下潜钟/地渊舰等载具燃料）
//   · 合成方向（配方待敲定）：以本体冷却液为原料之一加工成工业冷却液
// ============================================================

StartupEvents.registry('fluid', event => {
	event.create('industrial_coolant')
		.tint(0x53C7E8)
		.stillTexture('kubejs:fluid/industrial_coolant_still')
		.flowingTexture('kubejs:fluid/industrial_coolant_flowing')
		.translucent()
		// 物理性质：比水重、偏粘、低温（不结冰源、不灭火毒化逻辑走配方侧）
		.type(t => t
			.density(1200)
			.viscosity(2200)
			.temperature(250)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
			.fallDistanceModifier(0.5)
		)
		// 流动扩散参数：略慢于水，显得粘稠
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// —— 后续新增流体照此模板复制（贴图放 assets/kubejs/textures/fluid/）——

	// 环氧树脂 epoxy_resin（2026-11-28，方案A FR-4 链）：双酚A型环氧树脂
	//   规划用途：浸渍玻璃纤维布 → 环氧玻璃纤维电路基板（FR-4）
	//   ⚠ 配方未定稿——等用户确认多机器复杂流程后再写
	event.create('epoxy_resin')
		.tint(0xC4802C)
		.stillTexture('kubejs:fluid/epoxy_resin_still')
		.flowingTexture('kubejs:fluid/epoxy_resin_flowing')
		.translucent()
		// 物理性质：粘稠（高粘度高密度）、常温液态
		.type(t => t
			.density(1150)
			.viscosity(3000)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(20)

	// —— 液态氟 liquid_fluorine（2026-12-04 用户要求）——
	//   给 jar 侧化学品 unbound:fluorine（氟气）配套的 Forge 流体形态：
	//   可装桶、可走流体管道/IE 管，也能进 MEK 旋转冷凝器与化学品互转。
	//   真实性质：淡黄绿色、强氧化性、沸点 -188℃，所以温度档压到 85K，
	//   不灭火（canExtinguish=false）、可淹没窒息（canDrown=true）。
	//   贴图复用试剂的灰度图，靠 tint 上色，与化学品同色 0xE4F2A8。
	event.create('liquid_fluorine')
		.tint(0xE4F2A8)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1500)
			.viscosity(180)
			.temperature(85)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(1)
		.tickRate(10)

	// —— 四氟乙烯 tetrafluoroethylene（2026-12-04 用户要求）——
	//   给 jar 侧化学品 unbound:tetrafluoroethylene（TFE 气体）配套的 Forge 流体形态：
	//   可装桶、可走流体管道，也能进 MEK 旋转冷凝器与化学品双向互转。
	//   真实性质：无色气体，沸点 -75.6℃，液态密度约 1.52 g/cm³、几乎不溶于水；
	//   温度档取 198K（≈ -75℃）。贴图复用试剂灰度图，tint 与化学品同色 0x8FE0D2。
	event.create('tetrafluoroethylene')
		.tint(0x8FE0D2)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(1520)
			.viscosity(160)
			.temperature(198)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(1)
		.tickRate(10)

	// —— 润滑剂 lubricant（2026-12-11 用户要求）——
	//   SoC 裸片切割冷却/润滑介质：IE 杂酚油 + IE 植物油 化学釜皂化调和。
	//   真实性质：琥珀色油液，密度略小于水、粘稠、常温；可淹没不可灭火。
	//   贴图复用试剂灰度图，tint 琥珀 0xC8A050。
	event.create('lubricant')
		.tint(0xC8A050)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.translucent()
		.type(t => t
			.density(950)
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

	// —— 三氯硅烷 trichlorosilane（2026-12-11 外延硅晶圆线：西门子法原料）——
	event.create('trichlorosilane')
		.tint(0x9fd8e8)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.displayName('三氯硅烷')

	// —— 液态焊锡 liquid_solder（2026-12-05 用户要求）——
	//   给 jar 侧化学品 unbound:solder（焊锡）配套的 Forge 流体形态：
	//   可装桶、可走流体管道，也能进 MEK 旋转冷凝器与化学品双向互转（1:1）。
	//   真实性质：银铅焊料，密度约 8.4 g/cm³、熔融后粘度高、工作温度 250℃ 上下，
	//   所以密度压到 8400、粘度 4000、温度 523K；不灭火、不可游泳（熔融金属）。
	//   贴图沿用试剂灰度图，tint 与化学品同色 0xC9D2DA（银灰）。
	event.create('liquid_solder')
		.tint(0xC9D2DA)
		.stillTexture('kubejs:fluid/reagent_still')
		.flowingTexture('kubejs:fluid/reagent_flowing')
		.type(t => t
			.density(8400)
			.viscosity(4000)
			.temperature(523)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(false)
			.fallDistanceModifier(0.3)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(3)
		.tickRate(30)

	// —— 生物质 fluid biomass（2026-12-12 电浆果杂交链）——
	//   MEK 生物质是化学品 mekanism:bio，此流体是它的 Forge 流体形态：
	//   高级旋转冷凝机 化学品→流体 得到，供园艺机杂交/培育电浆果用。
	//   贴图复用 MEK 生物质 infuse 材质（暗褐有机纹理），tint 用其平均色 #7A6A45。
	//   2026-12-12 09:14 修复中文名不显示：lang 文件键格式本就正确，但 /reload
	//   不重载语言资源。这里加 displayName()，KubeJS 会把名字直接写进流体/方块/
	//   桶的注册对象（FluidBuilder.displayName 同时给 block 和 bucket 设名），
	//   彻底摆脱对 lang 文件手动 F3+T 的依赖。⚠ 此项是 startup 改动，需重启游戏。
	event.create('biomass')
		.displayName('生物质液')
		.tint(0x7A6A45)
		.stillTexture('kubejs:fluid/biomass_still')
		.flowingTexture('kubejs:fluid/biomass_flowing')
		.translucent()
		.type(t => t
			.density(1050)
			.viscosity(1600)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(2)
		.levelDecreasePerBlock(2)
		.tickRate(18)
})
