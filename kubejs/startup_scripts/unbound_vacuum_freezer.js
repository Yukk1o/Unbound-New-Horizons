// ============================================================
// 真空冷冻机（KubeJS startup，注册新方块/机器需重启）
//   · T3 机器，卡在第一次超频（MK3）之前
//   · 职责一：冷冻烫锭 → 正式锭（烫托林/烫钽/烫深渊）
//   · 职责二：生产工业冷却液（本体冷却液为原料，普通档合成，无超频）
//   · 结构 3×3×3 封闭盒（同化学反应釜），控制器嵌后墙中排中央，
//     内部中央 1 格空腔；接口位置任意（JEI 搜「接口」）
//   · 注意：不删本体任何机器用途；原 EIO 托林配方/装配机深渊配方保留
// ============================================================

StartupEvents.registry('block', event => {
	event.create('freezer_casing')
		.texture('unboundmm:block/freezer_casing')
		.hardness(5).resistance(8)
})

MMCREvents.startup(event => {
	event.createMachine('unboundmm:vacuum_freezer')
		.displayNameKey('machine.unboundmm.vacuum_freezer')
		.recipePool('unboundmm:vacuum_freezer')
		.appearance('kubejs:freezer_casing')
		.controllerBaseTexture('unboundmm:block/freezer_casing')
		.controllerFrontTexture('unboundmm:block/freezer_front')
		.controllerActiveOverlayTexture('unboundmm:block/freezer_front_active')
		.controllerTooltip(
			'真空冷冻机：烫锭的唯一合法处理途径 + 工业冷却液生产',
			'结构 3×3×3 封闭盒，控制器嵌后墙中排中央，内部中央 1 格空腔',
			'接口：物品输入×1 + 物品输出×1 + 流体输入×1 + 能量输入×1~4（位置任意）',
			'冷冻配方（消耗工业冷却液）：',
			'  烫托林合金 + 50mB → 托林合金锭',
			'  烫钽锭 + 75mB → 钽锭',
			'  烫深渊之锭 + 100mB → 深渊之锭',
			'工业冷却液（低造价高产出，无需超频）：',
			'  本体冷却液 500mB + 冰×2 → 工业冷却液 2000mB',
			'  冷却液桶 + 冰×4 → 工业冷却液 2000mB（退桶）',
			'烫锭徒手拿会烧伤——先建本机再开超频'
		)
		.register()
})
