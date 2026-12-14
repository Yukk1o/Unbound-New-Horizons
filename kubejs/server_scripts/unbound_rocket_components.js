// ============================================================
// UNBOUND 火箭四组件 → 基础装配机（2026-12-05 用户委托）
//
//   目标：unbound:nozzle / unbound:combustion_chamber / unbound:valve / unbound:turbopump
//   全部改成【基础装配机 unbound:assembling】+ 液态焊锡焊接，并升级难度。
//
//   ⚠ 硬性约束：新配方里不出现钛（titanium_* / ferrotitanium_*）与铜
//     （copper_ingot / copper_tube / copper_sheet / copper_gear / c:dusts/copper 等）。
//     替代用的是包内已有的高档材料：
//       · ltxi:slatesteel_ingot / slatesteel_gear  板岩钢（铁+碳+深板岩粉+氧气熔合，地球可得）
//       · kubejs:aerospace_composite_ingot        航天级复合合金锭（聚爆压缩机，最贵的通用锭）
//       · kubejs:composite_alloy_plate/rod/ring   现代化多层复合合金
//       · kubejs:pressure_seal_ring / silver_bolt / flight_control_harness
//       · unbound:hull_plate / unbound:heat_tile
//     ✘ 特意不用 ltxi:niobium_ingot：铌只在月球产出，而这四件是造登月火箭的前置，
//       用铌会形成「要先上月球才能造登月火箭」的死锁。
//
//   难度对比（旧 → 新）：
//     阀门   铜管+铜齿轮+拉杆                 → 板岩钢×2 + 密封环 + 传感器 + 银螺栓 + 焊锡
//     喷管   隔热瓦+4 航天板                  → 2 隔热瓦 + 3 板 + 航天合金锭 + 合金环 + 焊锡
//     燃烧室 4 板+2 铜管+打火石              → 4 板 + 2 航天合金锭 + 复合板 + 隔热瓦 + 法兰螺栓
//     涡轮泵 钛齿轮+配线+铜管+T1电路         → 2 板岩钢齿轮 + 2 航天合金锭 + 马达 + 线束 + 焊锡
//
//   隔热瓦 unbound:heat_tile：改为【仅 MMCR 电弧合金炉】产出
//     · 保留 unbound_arc_alloy_full.js 的 arc_alloy_furnace 配方
//       （黑曜石粉×1 + 铁粉×2 + 煤粉×1 → 2 块，3200FE / 20FE·t⁻¹ = 160t）
//     · 删工作台 3 条（含 basalt_scute / crawler_plate 两个怪物变体）
//     · 删 EIO 单体合金炉那条（recipes.js 源头已删）
//     · 兜底按 crafting_shaped / crafting_shapeless / smelting / blasting 类型清产出
//
//   机器限制：9 物品输入槽 / 1 流体罐(32000mB) / 1 输出槽；本文件每条 ≤5 种物品
//   能量统一 32 FE/t，与航天部件链、登月结构件链一致
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// ---------- ① 删除四组件的全部旧产出途径（工作台） ----------
	const CRAFT_IDS = [
		'unbound:nozzle',
		'unbound:combustion_chamber',
		'unbound:valve',
		'unbound:turbopump'
	]
	CRAFT_IDS.forEach(function (id) {
		event.remove({ id: id })
		// 兜底：任何工作台配方产出这四件的一律清掉（含未来可能加的变体）
		event.remove({ type: 'minecraft:crafting_shaped', output: id })
		event.remove({ type: 'minecraft:crafting_shapeless', output: id })
	})
	// 涡轮泵原来还有 LTX 装配机 / 装配铸造厂 / 基础装配机三条镜像，
	// 已从各自脚本源码里删除（同一次 reload 里 event.custom 出来的配方 remove 删不到）

	// ---------- ② 隔热瓦：只留 MMCR 电弧合金炉 ----------
	const HEAT_IDS = [
		'unbound:heat_tile',
		'unbound:heat_tile_from_basalt_scute',
		'unbound:heat_tile_from_crawler_plate'
	]
	HEAT_IDS.forEach(function (id) { event.remove({ id: id }) })
	;['minecraft:crafting_shaped', 'minecraft:crafting_shapeless',
		'minecraft:smelting', 'minecraft:blasting', 'enderio:alloy_smelting'
	].forEach(function (t) {
		event.remove({ type: t, output: 'unbound:heat_tile' })
	})

	// ---------- ③ 四组件的新装配机配方 ----------
	// [产物 id, 数量, [[材料, 数量]...], 焊锡 mB, duration(t)]
	const PARTS = [
		// 阀门：板岩钢阀体 + 双层密封（复合环 + 承压环）+ 阀位传感器 + 银螺栓锁法兰
		['unbound:valve', 1,
			[['ltxi:slatesteel_ingot', 2], ['kubejs:composite_alloy_ring', 2],
				['kubejs:pressure_seal_ring', 1], ['kubejs:signal_sensor', 1],
				['kubejs:silver_bolt', 2]],
			100, 300],

		// 喷管：隔热瓦做喉衬内衬 + 3 张航天板做扩散段 + 航天合金锭做喉部锻件
		//   + 2 只合金环盘再生冷却管束 + 银螺栓固定法兰
		['unbound:nozzle', 1,
			[['unbound:heat_tile', 2], ['unbound:hull_plate', 3],
				['kubejs:aerospace_composite_ingot', 1], ['kubejs:composite_alloy_ring', 2],
				['kubejs:silver_bolt', 2]],
			200, 450],

		// 燃烧室：4 张航天板外壳 + 2 锭航天合金做高压内壁 + 2 张复合板喷注面
		//   + 2 块隔热瓦隔绝热回传 + 4 颗银螺栓锁法兰
		['unbound:combustion_chamber', 1,
			[['unbound:hull_plate', 4], ['kubejs:aerospace_composite_ingot', 2],
				['kubejs:composite_alloy_plate', 2], ['unbound:heat_tile', 2],
				['kubejs:silver_bolt', 4]],
			250, 600],

		// 涡轮泵：2 只板岩钢齿轮做传动 + 2 锭航天合金做泵壳/叶轮
		//   + 基础电动马达驱动 + 2 只合金环做轴承密封 + 控制线束接转速传感
		['unbound:turbopump', 1,
			[['ltxi:slatesteel_gear', 2], ['kubejs:aerospace_composite_ingot', 2],
				['kubejs:basic_electric_motor', 1], ['kubejs:composite_alloy_ring', 2],
				['kubejs:flight_control_harness', 1]],
			300, 700]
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
			}, 'unbound:assembling/rocket_component_' + out.replace(/^unbound:/, ''))
			ok++
		} catch (e) {
			failed.push(out + ': ' + e)
		}
	})

	if (failed.length > 0) {
		console.error('[火箭四组件] 装配机配方失败 ' + failed.length + ' 条：' + failed.join(' | '))
	}
	console.info('[火箭四组件] 基础装配机 + 液态焊锡：成功 ' + ok + ' 条'
		+ '（阀门15s/喷管22.5s/燃烧室30s/涡轮泵35s，无钛无铜）'
		+ '；隔热瓦已收窄为 MMCR 电弧合金炉唯一来源')
})
