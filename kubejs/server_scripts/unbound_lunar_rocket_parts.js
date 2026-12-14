// ============================================================
// 登月火箭结构件配方（2026-12-05 用户委托）
//
//   目标件（全部走【基础装配机】unbound:assembling，焊接统一用液态焊锡）：
//     登月火箭一级燃料箱  unbound:lunar_tank_a
//     登月火箭二级燃料箱  unbound:lunar_tank_b
//     逃逸塔锥            unbound:lunar_tower_cone
//     逃逸塔支撑架        unbound:lunar_tower_support
//     登月火箭喷口        unbound:lunar_nozzle
//     登月火箭燃烧室      unbound:lunar_chamber
//     登月火箭二级引擎    unbound:lunar_engine_b
//
//   ── 引擎三件的构成从原版 unbound:rocket_engine 提取 ──
//   原配方（jar: data/unbound/recipe/rocket_engine.json）：
//       pattern [" U ","VCV"," N "]
//       U = turbopump ×1 / V = valve ×2 / C = combustion_chamber ×1 / N = nozzle ×1
//   这三个登月引擎件正好把原引擎的四个子件完整吃掉，一件不重复：
//       喷口   ← nozzle ×1
//       燃烧室 ← combustion_chamber ×1 + valve ×2
//       二级引擎 ← turbopump ×1
//   剩下的差异靠新增的航天级材料拉开（用户要求「要能区分」）：
//       喷口     = 复合合金环盘绕的再生冷却管束（热负荷最高）
//       燃烧室   = 航天级复合合金锭锻造的高压段 + 银螺栓密封（压力最高）
//       二级引擎 = 航天级合金齿轮 + 控制线束（唯一带涡轮泵与电控的总成）
//
//   ── 燃料箱/逃逸塔的构成从原版 fuel_tank / nose_cone 提取 ──
//   fuel_tank  = 8 hull_plate + 1 valve → 2 个（一对）
//   nose_cone  = 1 heat_tile + 5 hull_plate
//   登月箱是整节结构（一级占 4 格、二级占 3 格），所以按「一箱一件」重算，
//   一级加厚承力与外部绝热，二级减重但补增压阀——两者材料不同，不能互转。
//
//   机器限制：9 物品输入槽 / 1 流体罐(32000mB) / 1 输出槽；本文件每条 ≤5 种物品
//   能量统一 32 FE/t，与原航天部件链一致
//
//   ⚠ 同步删除：
//     · 原版 rocket_engine 配方（用户要求，构成已拆进上面三件）
//     · unbound_lunar_parts.js 里这 7 件的 1:1 无损转换（原先是从原版零件换过来
//       的临时通道，现在有真配方了，留着就是绕过装配机的旁路）
//     · 仪器舱 lunar_service 的转换配方（2026-12-05 晚补做正式配方，
//       见 unbound_lunar_service.js，转换旁路同样已移除）
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// ---------- 删原版火箭引擎配方 ----------
	event.remove({ id: 'unbound:rocket_engine' })
	event.remove({ output: 'unbound:rocket_engine' })

	// ---------- 删旧的 1:1 转换旁路 ----------
	const SUPERSEDED = [
		'lunar_nozzle', 'lunar_chamber', 'lunar_engine_b',
		'lunar_tank_a', 'lunar_tank_b',
		'lunar_tower_support', 'lunar_tower_cone'
	]
	SUPERSEDED.forEach(function (id) {
		event.remove({ id: 'unbound:' + id + '_from_rocket_engine' })
		event.remove({ id: 'unbound:' + id + '_from_fuel_tank' })
		event.remove({ id: 'unbound:' + id + '_from_nose_cone' })
		event.remove({ id: 'unbound:' + id + '_from_rocket_hull' })
	})

	// [产物 id, 数量, [[材料, 数量]...], 焊锡 mB, duration(t)]
	const PARTS = [
		// ============ 燃料箱 ============

		// 一级燃料箱：大直径承力箱。4 张航天板做筒段 + 2 张复合板内衬
		//   + 2 块隔热瓦做外部绝热（低温推进剂防结霜）+ 2 只承压密封环封箱底
		['unbound:lunar_tank_a', 1,
			[['unbound:hull_plate', 4], ['kubejs:composite_alloy_plate', 2], ['unbound:heat_tile', 2],
				['kubejs:pressure_seal_ring', 2], ['kubejs:silver_bolt', 4]],
			500, 700],

		// 二级燃料箱：轻量化高压箱。筒段减到 3 张板、内衬 1 张
		//   + 1 只增压阀（二级在真空里靠增压挤压推进剂，不做外部绝热）
		['unbound:lunar_tank_b', 1,
			[['unbound:hull_plate', 3], ['kubejs:composite_alloy_plate', 1], ['unbound:valve', 1],
				['kubejs:pressure_seal_ring', 2], ['kubejs:silver_bolt', 2]],
			300, 500],

		// ============ 逃逸塔 ============

		// 逃逸塔锥：气动整流罩 + 逃逸发动机安装面，迎风面铺 3 块隔热瓦
		['unbound:lunar_tower_cone', 1,
			[['unbound:hull_plate', 2], ['unbound:heat_tile', 3], ['kubejs:composite_alloy_plate', 1],
				['kubejs:silver_bolt', 2]],
			200, 400],

		// 逃逸塔支撑架：桁架。4 根复合合金棒做斜撑 + 2 张板做上下连接环
		//   + 2 根铜管走逃逸发动机的推进剂
		['unbound:lunar_tower_support', 1,
			[['unbound:hull_plate', 2], ['kubejs:composite_alloy_rod', 4], ['unbound:copper_tube', 2],
				['kubejs:silver_bolt', 4]],
			250, 400],

		// ============ 发动机（构成来自原版 rocket_engine）============

		// 喷口：原引擎的 nozzle 本体 + 4 块隔热瓦做喉部/扩散段内衬
		//   + 2 张航天板做承力外套 + 2 只复合合金环盘成再生冷却管束
		['unbound:lunar_nozzle', 1,
			[['unbound:nozzle', 1], ['unbound:heat_tile', 4], ['unbound:hull_plate', 2],
				['kubejs:composite_alloy_ring', 2]],
			400, 600],

		// 燃烧室：原引擎的 combustion_chamber + 2 只喷注阀（氧化剂/燃料双路）
		//   + 2 锭航天级复合合金锻造高压段 + 4 颗银螺栓锁法兰
		['unbound:lunar_chamber', 1,
			[['unbound:combustion_chamber', 1], ['unbound:valve', 2], ['unbound:hull_plate', 2],
				['kubejs:aerospace_composite_ingot', 2], ['kubejs:silver_bolt', 4]],
			400, 700],

		// 二级引擎：原引擎的 turbopump 总成 + 2 只航天级合金齿轮（泵叶轮/传动）
		//   + 3 张航天板做机架 + 1 锭航天合金 + 1 根控制线束接航电
		['unbound:lunar_engine_b', 1,
			[['unbound:turbopump', 1], ['unbound:copper_gear', 2], ['unbound:hull_plate', 3],
				['kubejs:aerospace_composite_ingot', 1], ['kubejs:flight_control_harness', 1]],
			500, 900]
	]

	var failed = []
	var ok = 0

	PARTS.forEach(function (p) {
		// Rhino 坑：回调里不用 const
		var out = p[0], outN = p[1], mats = p[2], solder = p[3], time = p[4]
		try {
			var ings = []
			mats.forEach(function (m) {
				ings.push({ content: { item: m[0], count: m[1] } })
			})
			global.UB_ASSEMBLY(event, {
				type: 'unbound:assembling',
				duration: time,
				priority: 0,
				inputs: {
					item: ings,
					fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: solder } }],
					forge_energy: [{ content: FE_PER_TICK, perTick: true }]
				},
				outputs: { item: [{ content: { item: out, count: outN } }] }
			}, 'unbound:assembling/lunar_part_' + out.replace(/^unbound:/, ''))
			ok++
		} catch (e) {
			failed.push(out + ': ' + e)
		}
	})

	if (failed.length > 0) {
		console.error('[登月结构件] 装配机配方失败 ' + failed.length + ' 条：' + failed.join(' | '))
	}
	console.info('[登月结构件] 基础装配机 + 液态焊锡：成功 ' + ok + ' 条'
		+ '（箱A 35s/箱B 25s/锥 20s/架 20s/喷口 30s/燃烧室 35s/二级引擎 45s）'
		+ '；原版 rocket_engine 配方已删，其子件已拆进喷口/燃烧室/二级引擎')
})
