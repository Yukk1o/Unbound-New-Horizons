// ============================================================
// 钛滚珠 · 配方（server，/reload 热更新）
//   2026-12-11 用户拍板：MEK 锯木 → 车床（基础 20 秒 / 高级 10 秒）
//     · 基础车床 new_horizoncore:basic_lathe   400t（20s） 40 FE/t
//     · 高级车床 new_horizoncore:advanced_lathe 200t（10s）280 FE/t
//       （高级系列功率标准：输入+输出 ≤2 项 = 280 FE/t 档）
//     · 产率两条一致：1 钛锭 → 2 钛滚珠
//   ⚠ 钛滚珠是 startup 注册的新物品（kubejs:titanium_ball）
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'kubejs:titanium_ball' })

	// 基础车床：1 钛锭 → 2 钛滚珠，20 秒
	event.custom({
		type: 'new_horizoncore:basic_lathe',
		priority: 0,
		duration: 400,
		inputs: {
			item: [{ content: { tag: 'c:ingots/titanium', count: 1 } }],
			forge_energy: [{ content: 40, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:titanium_ball', count: 2 } }]
		}
	}).id('kubejs:titanium_ball/basic_lathe')

	// 高级车床：1 钛锭 → 2 钛滚珠，10 秒
	event.custom({
		type: 'new_horizoncore:advanced_lathe',
		priority: 0,
		duration: 200,
		inputs: {
			item: [{ content: { tag: 'c:ingots/titanium', count: 1 } }],
			forge_energy: [{ content: 280, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:titanium_ball', count: 2 } }]
		}
	}).id('kubejs:titanium_ball/advanced_lathe')

	console.info('[钛滚珠] 车床版：1 钛锭 → 2 钛滚珠（基础 20s / 高级 10s，MEK 锯木版已删）')
})
