// ============================================================
// 高级机械部件 ×8 · 基础装配机配方（server，/reload 热更新）
//                       2026-12-06 用户二次修正：全部改用「高级材料」
//
//   用户口径（11:31）：
//     · 「高级就应该用高级材料」—— 复合材料板/棒/环 全部换成
//        钛板 titanium_plate / 钛棒 titanium_rod / 钛环 titanium_ring
//     · 「电动马达用高级热导线」—— basic_thermodynamic_conductor
//        → advanced_thermodynamic_conductor
//     · 高压线圈（IE wirecoil_steel）→ 超高压线圈 uhv_coil（琥珀金）
//       ⚠ 高级发射器 2026-12-12 最终：线束×2 → 超高压线圈×4（原高压线圈方案已作废）
//     · 电路芯片（t1）→ 高级电路芯片（t2）
//     · 下级部件也用高级版（活塞/泵/机械臂吃【高级】马达，机械臂吃【高级】活塞）
//     · 传送带 皮革 ×3 → 尼龙布 nylon_cloth ×3（沿用）
//     · 传感器 / 发射器 / 力场发生器 宝石 = 纯洁无暇的钻石（2026-12-06 13:31 用户改）
//     · 全部 基础装配机 unbound:assembling + 液态焊锡 10mB，32 FE/t
//
//   ⚠ 8 件都是 startup 新物品（kubejs:advanced_*），
//     必须【完整重启】后物品才存在，本脚本届时 /reload 生效。
//   ⚠ Rhino：forEach 回调里不能用 const（redeclaration of var），统一 var
//   ⚠ 装配机物品输入 ≤ 9 槽（原配方最多 6 种），本表最多 5 种，安全
//   ⚠ 力场发生器基础版没有配方（signal_parts 只注册了物品），
//     第 8 条 2026-12-06 13:31 用户定稿：
//       钛板4 / 超高压线圈4 / 高级电路芯片1 / 无瑕钻石1（删线束，线圈 2→4）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var FE_PER_TICK = 32
	var SOLDER = 10

	// ---- 高级材料 ----
	var PLATE = 'kubejs:titanium_plate'                        // 钛板（MMCR 冲压机）
	var ROD = 'kubejs:titanium_rod'                            // 钛棒（MMCR 冲压机）
	var RING = 'kubejs:titanium_ring'                          // 钛环（MMCR 冲压机）
	var BALL = 'kubejs:titanium_ball'                          // 钛滚珠（MEK 锯木 1 锭→2）
	var UHV = 'kubejs:uhv_coil'                                // 超高压线圈（装配机）
	var HCABLE = 'mekanism:advanced_thermodynamic_conductor'   // 高级热导线
	var CIRCUIT = '#c:circuits/mv'                            // 高级电路芯片
	var NYLON = 'kubejs:nylon_cloth'
	var DIAMOND = 'kubejs:flawless_diamond'   // 纯洁无暇的钻石（激光雕刻机 20s）

	// ---- 高级部件（下级部件用高级版）----
	var MOTOR = 'kubejs:advanced_electric_motor'
	var PISTON = 'kubejs:advanced_electric_piston'

	// [产出, 数量, [[输入, 数量]...], 时长t]
	var TABLE = [
		// ① 高级电动马达 = 超高压线圈×2 + 钛棒×1 + 高级热导线×2 + 钛滚珠×2
		['kubejs:advanced_electric_motor', 1,
			[[UHV, 2], [ROD, 1], [HCABLE, 2], [BALL, 2]], 120],

		// ② 高级电动活塞 = 高级马达×2 + 钛板×1 + 钛棒×1 + 超高压线圈×1
		['kubejs:advanced_electric_piston', 1,
			[[MOTOR, 2], [PLATE, 1], [ROD, 1], [UHV, 1]], 120],

		// ③ 高级电动泵 = 钛环×2 + 高级马达×1 + 钛板×2 + 钛棒×1
		['kubejs:advanced_electric_pump', 1,
			[[RING, 2], [MOTOR, 1], [PLATE, 2], [ROD, 1]], 120],

		// ④ 高级传送带 = 高级马达×2 + 尼龙布×3
		['kubejs:advanced_conveyor_belt', 1,
			[[MOTOR, 2], [NYLON, 3]], 120],

		// ⑤ 高级机械臂 = 高级马达×1 + 高级活塞×2 + 钛板×3 + 钛棒×1 + 高级电路芯片×1
		['kubejs:advanced_mechanical_arm', 1,
			[[MOTOR, 1], [PISTON, 2], [PLATE, 3], [ROD, 1], [CIRCUIT, 1]], 180],

		// ⑥ 高级传感器 = 钛板×3 + 钛棒×2 + 无瑕钻石×1
		['kubejs:advanced_sensor', 1,
			[[PLATE, 3], [ROD, 2], [DIAMOND, 1]], 140],

		// ⑦ 高级发射器 = 超高压线圈×4 + 钛棒×4 + 高级电路芯片×2 + 无瑕钻石×1
		//    2026-12-12 用户最终定稿：原线束×2 → 超高压线圈 kubejs:uhv_coil ×4
		['kubejs:advanced_emitter', 1,
			[[UHV, 4], [ROD, 4], [CIRCUIT, 2], [DIAMOND, 1]], 160],

		// ⑧ 高级力场发生器 = 钛板×4 + 超高压线圈×4 + 高级电路芯片×1 + 无瑕钻石×1
		//    2026-12-06 13:31 用户定稿：删掉线束×2，线束位换成超高压线圈（2→4），电路板再 +1
		['kubejs:advanced_force_field_generator', 1,
			[[PLATE, 4], [UHV, 4], [CIRCUIT, 1], [DIAMOND, 1]], 240]
	]

	var failed = []
	var done = 0
	TABLE.forEach(function (row) {
		var outId = row[0], outN = row[1], items = row[2], time = row[3]
		try {
			event.remove({ output: outId })
			global.UB_ASSEMBLY(event, {
				type: 'unbound:assembling',
				duration: time,
				priority: 0,
				inputs: {
					item: items.map(function (it) {
						return { content: it[0].charAt(0) === '#' ? { tag: String(it[0]).substring(1), count: it[1] } : { item: it[0], count: it[1] } }
					}),
					fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: SOLDER } }],
					forge_energy: [{ content: FE_PER_TICK, perTick: true }]
				},
				outputs: {
					item: [{ content: { item: outId, count: outN } }]
				}
			}, 'unbound:assembling/' + String(outId).replace('kubejs:', ''))
			done++
		} catch (e) {
			failed.push(outId + ' :: ' + e)
		}
	})
	console.info('[高级部件] 装配机配方注册 ' + done + '/' + TABLE.length +
		'（高级材料：钛板/钛棒/钛环/钛滚珠/超高压线圈/高级热导线/高级电路芯片 + 焊锡 ' + SOLDER + 'mB）')
	if (failed.length) console.error('[高级部件] 失败：' + failed.join(' | '))
})
