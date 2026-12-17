// ============================================================
// T1 变电站 · 零件配方（2026-12-10）
//
//   本脚本只做两块「结构件」：电池 / 能源接口。
//   变电站主控（new_horizoncore:t1_substation）本体 + 2~4 个接口的能量搬运
//   属于 Java 侧工作，机器注册完成后再补主控配方（避免产出不存在方块的死配方）。
//
//   电池   2 个 = 钛板×4 + 铅板×2 + 超高压线圈×2 + 高级电路×1
//   接口   2 个 = 钛板×2 + 端子排×1 + 超高压线圈×2 + 高级电路×1
//     2026-12-16：入口/出口此前同料会互抢配方（CL #20），
//       入口加「高级传感器」、出口加「高级发射器」做方向区分。
// ============================================================
ServerEvents.recipes(event => {
	var PLATE = 'kubejs:titanium_plate'
	var UHV = 'kubejs:uhv_coil'
	var CIRC = '#c:circuits/mv'
	var LEAD = 'immersiveengineering:plate_lead'
	var TERM = 'kubejs:port_terminal_strip'
	var SOLDER = 'kubejs:liquid_solder'
	var SENSOR = 'kubejs:advanced_sensor'   // 入口方向区分件
	var EMIT = 'kubejs:advanced_emitter'    // 出口方向区分件

	var TABLE = [
		['t1_substation_battery', 'new_horizoncore:t1_substation_battery', 2, 200, 40,
			[[PLATE, 4], [LEAD, 2], [UHV, 2], [CIRC, 1]]],

		['t1_substation_energy_in', 'new_horizoncore:t1_substation_energy_in', 2, 180, 30,
			[[PLATE, 2], [TERM, 1], [UHV, 2], [CIRC, 1], [SENSOR, 1]]],

		['t1_substation_energy_out', 'new_horizoncore:t1_substation_energy_out', 2, 180, 30,
			[[PLATE, 2], [TERM, 1], [UHV, 2], [CIRC, 1], [EMIT, 1]]],

		// 主控（多方块）：钛板 + 通用钛机壳 + 电池 + 端子排 + 超高压线圈 + 高级电路
		['t1_substation', 'new_horizoncore:t1_substation', 1, 420, 100,
			[[PLATE, 4], ['new_horizoncore:common_titanium_casing', 2],
				['new_horizoncore:t1_substation_battery', 2], [TERM, 1], [UHV, 2], [CIRC, 1]]]
	]

	TABLE.forEach(function (row) {
		var rid = row[0], out = row[1], n = row[2], time = row[3], fe = row[4], items = row[5]
		event.remove({ type: 'unbound:advanced_assembling', output: out })
		event.custom({
			type: 'unbound:advanced_assembling',
			duration: time,
			priority: 0,
			inputs: {
				item: items.map(function (it) {
					return { content: it[0].charAt(0) === '#' ? { tag: String(it[0]).substring(1), count: it[1] } : { item: it[0], count: it[1] } }
				}),
				fluid: [{ content: { fluid: SOLDER, amount: 60 } }],
				forge_energy: [{ content: fe, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: out, count: n } }]
			}
		}).id('unbound:advanced_assembling/' + rid)
	})

	console.info('[T1 变电站] 零件配方 ' + TABLE.length + ' 条（电池 / 能源入口 / 能源出口）')
})
