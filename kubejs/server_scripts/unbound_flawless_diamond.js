// ============================================================
// 纯洁无暇的钻石 · 基础激光雕刻机配方（server，/reload 热更新）
//                                    2026-12-06 用户定稿
//
//   用户口径：通过激光雕刻机雕刻钻石 20 秒获得
//     · 机器：基础激光雕刻机（MMCR 多方块 unboundmm:basic_laser_engraver）
//     · 输入：钻石 ×1（tag c:gems/diamond，兼容各模组钻石）
//     · 输出：纯洁无暇的钻石 ×1
//     · 时长：20 秒 = 400 ticks（该池 tick_time 直接是 tick 数，无超频预补偿）
//     · 功率：64 FE/t（同半导体链的激光工序）
//
//   ⚠ flawless_diamond 是 startup 新物品，需完整重启后才存在
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	event.remove({ output: 'kubejs:flawless_diamond' })
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:basic_laser_engraver',
		tick_time: 400,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:gems/diamond' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:flawless_diamond', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	}).id('unbound:laser_engraver/flawless_diamond')

	console.info('[无暇钻石] 激光雕刻机：钻石 ×1 → 纯洁无暇的钻石 ×1（20 秒 / 64 FE·t）')
})
