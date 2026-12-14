// ============================================================
// 氧气立场发生器 · 运行配方（server，/reload 生效）  2026-12-13
//
//   配方类型：new_horizoncore:oxygen_field
//   1 周期 = 1200 tick（1 分钟），耗 1000 mB 氧（1B），860 FE/t。
//   配方在跑 = 立场生成（OxygenFieldLogic 写 AirZones.Room 30×30×60）；
//   缺氧 / 断电 → MBD2 停机 → 立即失压。
//
//   氧气两种形态（二选一）：
//     ① 流体版：inputs.fluid = [c:oxygen 1000mB]  （LTX ltxi:oxygen / MEK 氧流体都在 tag 内）
//     ② 化学品版：inputs.mek_chemical = [mekanism:oxygen 1000]
//   两版 priority / duration / 耗电完全相同，按玩家接的口自动择优。
// ============================================================

ServerEvents.recipes(event => {
	var TYPE = 'new_horizoncore:oxygen_field'
	var OXYGEN = 1000          // mB / 周期（1B）
	var DURATION = 1200        // tick = 1 分钟
	var FE = 860               // FE/t

	// ① 流体氧（c:oxygen tag）
	event.custom({
		type: TYPE,
		priority: 0,
		duration: DURATION,
		isXEIHidden: false,
		inputs: {
			fluid: [{ content: { tag: 'c:oxygen', amount: OXYGEN } }],
			forge_energy: [{ content: FE, perTick: true }]
		},
		outputs: {}
	}).id('kubejs:oxygen_field/fluid')

	// ② MEK 化学品氧（气管）
	event.custom({
		type: TYPE,
		priority: 0,
		duration: DURATION,
		isXEIHidden: false,
		inputs: {
			mek_chemical: [{ content: { chemical: 'mekanism:oxygen', amount: OXYGEN } }],
			forge_energy: [{ content: FE, perTick: true }]
		},
		outputs: {}
	}).id('kubejs:oxygen_field/chemical')

	console.info('[氧气立场] 2 条运行配方已注册：流体 c:oxygen / MEK 化学品氧，1200t·1000mB·860FE/t')
})
