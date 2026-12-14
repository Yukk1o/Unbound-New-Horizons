// ============================================================
// HV 精英高端部件 ×8 · 高级装配机配方（server，/reload 热更新）
//                       2026-12-14 用户定稿
//
//   按「钛一件套」(unbound_advanced_parts.js) 的 8 件结构 1:1 照搬，
//   整体升一档：
//     ① 主体材料：钛板/棒/环/滚珠 → 718 合金板/棒/环/滚珠
//     ② 线圈：超高压线圈 kubejs:uhv_coil → 极高压线圈 new_horizoncore:extreme_hv_coil
//     ③ 导线：高级热导线 → 精英热导 mekanism:elite_thermodynamic_conductor
//     ④ 芯片：高级电路芯片(#c:circuits/mv) → 精英电路芯片 ltxi:t3_circuit
//     ⑤ 液态焊锡：钛一套 10mB × 1.5 = 15mB
//     ⑥ 时长：每条在钛一套基础上 +200 tick（+10 秒，20tps）
//     ⑦ 四氟乙烯按件加码：马达 40 / 活塞 60 / 泵 30 / 传送带 30 / 机械臂 1000 / 传感器 40 / 发射器 20 / 力场 1000mB(1B)
//        ⚠ 四氟乙烯是【MEK 化学品】unbound:tetrafluoroethylene，走 inputs.mek_chemical，
//          不是流体 kubejs:tetrafluoroethylene（那要转盘转换，写进 fluid 槽配方不成立）。
//     ⑧ 聚合物条 ltxi:polymer_ingot 加入马达/活塞/泵/传送带/传感器/发射器/力场
//
//   ⚠ 只能走高级装配机 unbound:advanced_assembling —— 直接 event.custom 注册，
//     【不经过】global.UB_ASSEMBLY 装配桥（那会额外派生基础机版本）。
//     功率 320 FE/t（高级装配机标准，与 zz_ae2_advanced_assembling.js 一致）。
//   ⚠ 下级部件套系内递进：精英活塞吃精英马达，精英机械臂吃精英马达+精英活塞。
//   ⚠ 8 件产出 + 极高压线圈均为 COREMOD(new_horizoncore) 已注册物品，
//     jar 内 class/lang/贴图/model 齐全，无需重编译；server 脚本 /reload 生效。
//   ⚠ Rhino：forEach 回调里不能用 const，统一 var。
//   ⚠ 装配机物品输入 ≤ 9 槽，力场发生器 8 种为最多，安全。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var MACHINE = 'unbound:advanced_assembling'
	var FE = 320
	var SOLDER = 15   // 钛一套 10mB × 1.5

	// ---- 718 合金四件套（替换钛件）----
	var PLATE = 'kubejs:alloy_718_plate'
	var ROD = 'kubejs:alloy_718_rod'
	var RING = 'kubejs:alloy_718_ring'
	var BALL = 'kubejs:alloy_718_ball'
	// ---- 高端线路 ----
	var UHV = 'new_horizoncore:extreme_hv_coil'                  // 极高压线圈
	var HCABLE = 'mekanism:elite_thermodynamic_conductor'        // 精英热导
	var CIRCUIT = 'ltxi:t3_circuit'                              // 精英电路芯片
	// ---- 通用辅料 ----
	var POLY = 'ltxi:polymer_ingot'                              // 聚合物条
	var NYLON = 'kubejs:nylon_cloth'
	var DIAMOND = 'kubejs:flawless_diamond'
	var TEFLON = 'unbound:tetrafluoroethylene'                   // 四氟乙烯（MEK 化学品，走 mek_chemical）
	var NBTARGET = 'kubejs:niobium_sputtering_target'            // 铌溅射靶材

	// ---- 精英高端下级部件（套系内递进）----
	var MOTOR = 'new_horizoncore:elite_motor'
	var PISTON = 'new_horizoncore:elite_piston'

	// [产出, [[输入, 数量]...], 时长t, 四氟乙烯mB(0=不加)]
	// 时长 = 钛一套对应条目 + 200；四氟乙烯与焊锡并列两条流体输入
	var TABLE = [
		// ① 精英马达 = 极高压线圈×4 + 718棒×1 + 精英热导×2 + 718滚珠×2
		//            + 718板×4 + 聚合物条×4 + 四氟乙烯40mB                 (120→320)
		['new_horizoncore:elite_motor',
			[[UHV, 4], [ROD, 1], [HCABLE, 2], [BALL, 2], [PLATE, 4], [POLY, 4]], 320, 40],

		// ② 精英活塞 = 精英马达×2 + 718板×6 + 718棒×1 + 极高压线圈×6
		//            + 聚合物条×8 + 四氟乙烯60mB                            (120→320)
		['new_horizoncore:elite_piston',
			[[MOTOR, 2], [PLATE, 6], [ROD, 1], [UHV, 6], [POLY, 8]], 320, 60],

		// ③ 精英泵 = 718环×2 + 精英马达×3 + 718板×6 + 718棒×1
		//          + 极高压线圈×2 + 聚合物条×4 + 四氟乙烯30mB                (120→320)
		['new_horizoncore:elite_pump',
			[[RING, 2], [MOTOR, 3], [PLATE, 6], [ROD, 1], [UHV, 2], [POLY, 4]], 320, 30],

		// ④ 精英传送带 = 精英马达×4 + 尼龙布×6 + 聚合物条×4 + 四氟乙烯30mB   (120→320)
		['new_horizoncore:elite_conveyor',
			[[MOTOR, 4], [NYLON, 6], [POLY, 4]], 320, 30],

		// ⑤ 精英机械臂 = 精英马达×4 + 精英活塞×2 + 718板×10 + 718棒×1
		//              + 精英电路芯片×3 + 极高压线圈×8 + 四氟乙烯1000mB(1B)  (180→380)
		['new_horizoncore:elite_robot_arm',
			[[MOTOR, 4], [PISTON, 2], [PLATE, 10], [ROD, 1], [CIRCUIT, 3], [UHV, 8]], 380, 1000],

		// ⑥ 精英传感器 = 718板×4 + 718棒×2 + 无瑕钻石×1 + 精英电路芯片×2
		//              + 极高压线圈×4 + 聚合物条×4 + 四氟乙烯40mB                (140→340)
		['new_horizoncore:elite_sensor',
			[[PLATE, 4], [ROD, 2], [DIAMOND, 1], [CIRCUIT, 2], [UHV, 4], [POLY, 4]], 340, 40],

		// ⑦ 精英发射器 = 极高压线圈×4 + 718棒×4 + 精英电路芯片×4 + 无瑕钻石×1
		//              + 718板×4 + 聚合物条×2 + 四氟乙烯20mB                     (160→360)
		['new_horizoncore:elite_emitter',
			[[UHV, 4], [ROD, 4], [CIRCUIT, 4], [DIAMOND, 1], [PLATE, 4], [POLY, 2]], 360, 20],

		// ⑧ 精英力场发生器 = 718板×4 + 极高压线圈×4 + 精英电路芯片×6 + 无瑕钻石×1
		//                  + 铌溅射靶材×2 + 精英热导线×8 + 精英马达×2 + 聚合物条×6 + 四氟乙烯1000mB(1B) (240→440)
		['new_horizoncore:elite_field_generator',
			[[PLATE, 4], [UHV, 4], [CIRCUIT, 6], [DIAMOND, 1], [NBTARGET, 2], [HCABLE, 8], [MOTOR, 2], [POLY, 6]], 440, 1000]
	]

	var failed = []
	var done = 0
	TABLE.forEach(function (row) {
		var outId = row[0], items = row[1], time = row[2], teflonMb = row[3]
		try {
			event.remove({ output: outId })
			// 焊锡是流体 → fluid 槽；四氟乙烯是 MEK 化学品 → mek_chemical 槽（两者独立，不能混写）
			var inputs = {
				item: items.map(function (it) {
					return { content: { item: it[0], count: it[1] } }
				}),
				fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: SOLDER } }],
				forge_energy: [{ content: FE, perTick: true }]
			}
			if (teflonMb > 0) inputs.mek_chemical = [{ content: { chemical: TEFLON, amount: teflonMb } }]
			event.custom({
				type: MACHINE,
				priority: 0,
				duration: time,
				inputs: inputs,
				outputs: {
					item: [{ content: { item: outId, count: 1 } }]
				}
			}).id(MACHINE + '/elite_' + String(outId).replace('new_horizoncore:', ''))
			done++
		} catch (e) {
			failed.push(outId + ' :: ' + e)
		}
	})
	console.info('[精英高端部件] 高级装配机配方注册 ' + done + '/' + TABLE.length +
		'（718板/棒/环/滚珠 + 极高压线圈 + 精英热导 + 精英电路芯片 + 聚合物条；焊锡 ' + SOLDER +
		'mB；四氟乙烯 马达40/活塞60/泵30/传送带30/机械臂1000/传感器40/发射器20/力场1000mB；力场另吃铌溅射靶材×2+精英热导线×8；时长钛一套+10秒，仅高级机 320FE/t）')
	if (failed.length) console.error('[精英高端部件] 失败：' + failed.join(' | '))
})
