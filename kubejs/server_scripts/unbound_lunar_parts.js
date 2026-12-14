// ============================================================
// 登月火箭「独立零件组」配套脚本（2026-12-02）
//
// 结构（14 格，从地面往上）：
//   y0  lunar_nozzle        喷口
//   y1  lunar_chamber       燃烧室
//   y2-5 lunar_tank_a ×4    一级燃料箱
//   y6  lunar_engine_b      二级引擎
//   y7-9 lunar_tank_b ×3    二级燃料箱
//   y10 lunar_service       仪器舱
//   y11 核心（unbound:lunar_rocket = 驾驶舱本体，模型隐形）
//   y12 lunar_tower_support 逃逸塔支撑架
//   y13 lunar_tower_cone    逃逸塔锥
//
// 8 个零件（原「舱段（装饰）」已删，它本就不在结构里）。这里只做一件事：
//   镐类标签（方块属性 requiresCorrectToolForDrops，缺标签挖了不掉落）
//
// ⚠ 2026-12-05：8 件已全部走基础装配机正式配方，1:1 转换旁路全部移除
//   （引擎/箱/塔见 unbound_lunar_rocket_parts.js，仪器舱见 unbound_lunar_service.js）
// ============================================================

ServerEvents.tags('block', event => {
  const parts = [
    'lunar_nozzle', 'lunar_chamber', 'lunar_tank_a', 'lunar_engine_b',
    'lunar_tank_b', 'lunar_service',
    'lunar_tower_support', 'lunar_tower_cone'
  ]
  parts.forEach(id => event.add('minecraft:mineable/pickaxe', 'unbound:' + id))
})

ServerEvents.recipes(event => {
	// 原版零件 → 登月专属零件（单向，不产生循环刷取）
	//
	// ⚠ 2026-12-05：8 件已全部改为基础装配机正式配方
	//   （见 unbound_lunar_rocket_parts.js 与 unbound_lunar_service.js），
	//   这里的 1:1 转换会绕过装配机，已全部移除，清单留空。
	const swaps = []
	swaps.forEach(([to, from]) => {
		event.shapeless('unbound:' + to, ['unbound:' + from])
			.id('unbound:' + to + '_from_' + from)
	})

	console.info('[登月零件] 镐类标签 8 件；转换配方已全部移除，8 件全走基础装配机')
})
