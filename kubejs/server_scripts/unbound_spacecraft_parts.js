// ============================================================
// 航天器部件装配链（2026-12-05 用户委托 / 同日改为基础装配机）
//
//   目标件（全部走【基础装配机】unbound:assembling，焊接统一用液态焊锡）：
//     集成手柄控制器 integrated_handheld_controller
//     SAS校准器      sas_calibrator
//     航天陀螺仪      space_gyroscope
//     航电校准器      unbound:avionics        ← 改新配方（旧配方见下方说明）
//     航天器泄压阀    pressure_relief_valve
//     航天器载人舱室标准外壳 crew_cabin_hull
//     对接口          docking_port        ← 2026-12-05 补（原先只有物品没有配方）
//
//   新增中间件 2 件（本轮唯一新增材料，均在本文件内可自产）：
//     航天控制线束 flight_control_harness —— 排针连接器 + 三芯线束
//     承压密封环   pressure_seal_ring     —— 不锈钢环 + 橡胶密封面
//
//   焊接材料：kubejs:liquid_solder（液态焊锡，走流体罐）
//     化学品焊锡 unbound:solder 由铅+银在反应釜熔炼，再经旋转冷凝器 1:1 转液态，
//     见 unbound_solder.js
//
//   机器限制：基础装配机 = 9 物品输入槽 / 1 流体罐(32000mB) / 1 输出槽
//     → 本文件每条只用 5~6 种物品（SAS 因追加陀螺仪为 6 种），余量充足
//     → MBD2 Content 用 SizedIngredient.FLAT_CODEC：
//        物品 {"item"|"tag": ..., "count": n}、流体 {"fluid": ..., "amount": n}
//        能量为裸整数 + perTick（统一 32 FE/t，与其它基础装配机配方一致）
//
//   ⚠ 航电校准器旧配方已在源头删除：
//     · unbound_basic_assembler_recipes.js 的 TABLE 里那条（基础装配机 300t）
//     · mmcr_multiblock_recipes.js 的 _foundry 那条（装配铸造厂 240t）
//     本文件按字母序（..._basic_... < ..._spacecraft_...）在其后加载，
//     基础装配机脚本里没有任何 remove({type:'unbound:assembling'})，不会被清掉。
//
//   2026-12-05 二次修订：载人舱壳的采光件由 minecraft:glass 换成
//     unbound:station_window（空间站舷窗，unbound 方块，见 ModBlocks）
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// [产物 id, 数量, [[材料, 数量]...], 焊锡 mB, duration(t)]
	const PARTS = [
		// ============ 中间件 ============

		// 航天控制线束：4 根金线 + 尼龙布绝缘包覆 + 2 颗银螺栓锁紧连接器，焊锡灌针脚
		['kubejs:flight_control_harness', 2,
			[['kubejs:gold_wire', 4], ['kubejs:nylon_cloth', 2], ['kubejs:silver_bolt', 2]],
			40, 200],

		// 承压密封环：2 只复合合金环做骨架 + 2 段尼龙 6 做橡胶密封面 + 银螺栓定位
		['kubejs:pressure_seal_ring', 4,
			[['kubejs:composite_alloy_ring', 2], ['kubejs:nylon_6', 2], ['kubejs:silver_bolt', 2]],
			30, 160],

		// ============ 成品 ============

		// 集成手柄控制器：双 t1 电路做主控 + 传感器读摇杆 + 合金棒做操纵杆 + 线束出线
		['kubejs:integrated_handheld_controller', 1,
			[['#c:circuits/lv', 2], ['kubejs:integrated_circuit', 2], ['kubejs:signal_sensor', 2],
				['kubejs:composite_alloy_rod', 2], ['kubejs:flight_control_harness', 1]],
			60, 400],

		// SAS校准器：精英电路 + 人工地平仪显示（液晶面板）+ 传感器 + 线束
		//   2026-12-05 追加：航天陀螺仪（姿态基准，SAS 必须读陀螺才能校准）
		['kubejs:sas_calibrator', 1,
			[['#c:circuits/mv', 1], ['kubejs:integrated_circuit', 2], ['kubejs:signal_sensor', 2],
				['kubejs:lcd_panel', 1], ['kubejs:flight_control_harness', 1],
				['kubejs:space_gyroscope', 1]],
			80, 400],

		// 航天陀螺仪：万向环（复合合金环 ×2）+ 角速度传感器 + 航天板底座
		['kubejs:space_gyroscope', 1,
			[['#c:circuits/mv', 1], ['kubejs:signal_sensor', 2], ['kubejs:composite_alloy_ring', 2],
				['kubejs:flight_control_harness', 1], ['unbound:hull_plate', 1]],
			120, 500],

		// 航电校准器（新配方）：核心航电，双精英电路 + 传感器阵列 + 复合板外壳
		['unbound:avionics', 1,
			[['#c:circuits/mv', 2], ['kubejs:integrated_circuit', 2], ['kubejs:signal_sensor', 2],
				['kubejs:flight_control_harness', 1], ['kubejs:composite_alloy_plate', 1]],
			120, 500],

		// 航天器泄压阀：本体阀件 + 双密封环 + 复合板阀座 + 铜管进出口
		['kubejs:pressure_relief_valve', 1,
			[['unbound:valve', 1], ['kubejs:pressure_seal_ring', 2], ['kubejs:composite_alloy_plate', 1],
				['unbound:copper_tube', 2], ['kubejs:silver_bolt', 2]],
			100, 300],

		// 航天器载人舱室标准外壳：4 张航天板主结构 + 复合内衬 + 4 只密封环 + 空间站舷窗
		['kubejs:crew_cabin_hull', 1,
			[['unbound:hull_plate', 4], ['kubejs:composite_alloy_plate', 2], ['kubejs:pressure_seal_ring', 4],
				['unbound:station_window', 2], ['kubejs:silver_bolt', 4]],
			500, 800],

		// 对接口（2026-12-05 补）：航天板法兰 + 复合合金导向环 + 双承压密封面
		//   + 电动马达驱动锁钩 + 银螺栓锁紧，焊锡灌密封环接口
		['kubejs:docking_port', 1,
			[['unbound:hull_plate', 2], ['kubejs:composite_alloy_ring', 2], ['kubejs:pressure_seal_ring', 2],
				['kubejs:basic_electric_motor', 1], ['kubejs:silver_bolt', 4]],
			120, 500]
	]

	var failed = []
	var n = 0
	PARTS.forEach(function (p) {
		// Rhino 坑：forEach 回调里不能用 const，统一 var
		var out = p[0], outN = p[1], mats = p[2], solder = p[3], time = p[4]
		try {
			var ings = []
			mats.forEach(function (m) {
				ings.push({ content: m[0].charAt(0) === '#' ? { tag: String(m[0]).substring(1), count: m[1] } : { item: m[0], count: m[1] } })
			})
			global.UB_ASSEMBLY(event, {
				type: 'unbound:assembling',
				duration: time,
				priority: 0,
				inputs: {
					item: ings,
					// 焊接：液态焊锡走流体罐
					fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: solder } }],
					forge_energy: [{ content: FE_PER_TICK, perTick: true }]
				},
				outputs: { item: [{ content: { item: out, count: outN } }] }
			}, 'unbound:assembling/spacecraft_' + out.replace(/[^a-z0-9_]/gi, '_'))
			n++
		} catch (e) {
			failed.push(out + ': ' + e)
		}
	})

	if (failed.length > 0) {
		console.error('[航天部件] 基础装配机配方失败 ' + failed.length + ' 条：' + failed.join(' | '))
	}
	console.info('[航天部件] 7 件成品 + 2 件中间件 → 基础装配机（焊锡焊接）：成功 ' + n + ' 条'
		+ '（线束10s/密封环8s/手柄20s/SAS20s/陀螺25s/航电25s/泄压阀15s/对接口25s/舱壳40s）' +
		'，舱壳采光件 = 空间站舷窗')
})
