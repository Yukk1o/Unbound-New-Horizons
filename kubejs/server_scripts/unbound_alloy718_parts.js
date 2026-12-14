// ============================================================
// 沉淀硬化型镍基高温合金(718) · 棒 / 滚珠 / 环（2026-12-14 用户定稿）
//
//   原料：kubejs:alloy_718（718 合金锭，S3 锰线 HTR tier3 毕业材料）
//   新物品（startup 脚本注册）：
//     kubejs:alloy_718_rod   718 合金棒
//     kubejs:alloy_718_ball  718 合金滚珠
//     kubejs:alloy_718_ring  718 合金环
//
//   机器分工（用户指定）：
//     棒 / 滚珠 → 高级车床  new_horizoncore:advanced_lathe
//     环        → 高级冲压机 new_horizoncore:advanced_pressing + 环模具(不消耗)
//   参数（用户定稿）：1 锭 → 2 件；工时 400t = 20 秒（比常规 10 秒慢 10 秒）；
//                    耗能 400 FE/t（高于高级档常规 280/320 FE/t）。
//   ⚠ 物品注册在 startup，改那边必须完整重启；本配方 /reload 即可。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['new_horizoncore'] == null) return

	var INGOT = 'kubejs:alloy_718'
	var DUR = 400            // 20 秒（常规 10 秒 + 慢 10 秒）
	var FE = 400             // 比高级档常规 280/320 更高
	var N = 2                // 1 锭 → 2 件

	// ---- ① 718 合金棒：高级车床 ----
	event.custom({
		type: 'new_horizoncore:advanced_lathe',
		priority: 0,
		duration: DUR,
		inputs: {
			item: [{ content: { item: INGOT, count: 1 } }],
			forge_energy: [{ content: FE, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:alloy_718_rod', count: N } }]
		}
	}).id('kubejs:alloy_718/rod_advanced_lathe')

	// ---- ② 718 合金滚珠：高级车床 ----
	event.custom({
		type: 'new_horizoncore:advanced_lathe',
		priority: 0,
		duration: DUR,
		inputs: {
			item: [{ content: { item: INGOT, count: 1 } }],
			forge_energy: [{ content: FE, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:alloy_718_ball', count: N } }]
		}
	}).id('kubejs:alloy_718/ball_advanced_lathe')

	// ---- ③ 718 合金环：高级冲压机 + 环模具（不消耗） ----
	// 槽位 Spec 同 718 板：2 物品入(锭 + 模具) / 1 物品出；模具 chance:0.0 不消耗。
	// ⚠ 环模具用包内自制的 kubejs:ring_mold（钛环同款，不是 IE 的 mold_plate）。
	event.custom({
		type: 'new_horizoncore:advanced_pressing',
		priority: 0,
		duration: DUR,
		inputs: {
			item: [
				{ content: { item: INGOT, count: 1 } },
				{ content: { item: 'kubejs:ring_mold', count: 1 }, chance: 0.0 }
			],
			forge_energy: [{ content: FE, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:alloy_718_ring', count: N } }]
		}
	}).id('kubejs:alloy_718/ring_advanced_press')

	console.info('[718部件] 棒/滚珠(高级车床) + 环(高级冲压)：1锭→2件，400t/400FE/t')
})
