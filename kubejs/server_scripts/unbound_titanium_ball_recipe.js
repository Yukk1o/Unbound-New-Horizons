// ============================================================
// 钛滚珠 · 配方（server，/reload 热更新）
//   2026-12-16 用户拍板：车床 → MEK 切割机（精密锯木机 mekanism:sawing）
//     目的：消除「钛锭 → 钛棒 / 钛滚珠」在车床里的同输入冲突。
//     棒留在车床，滚珠改走 MEK 锯木，设备不同 → 输入签名不再撞车。
//   产率：1 钛锭 → 2 钛滚珠
//
//   ⚠ mekanism:sawing 字段是 snake_case，输出只认 {count, id}
//     （写 tag 会报 No key id in MapLike）—— 照 unbound_insulated_slice.js 写法
//   ⚠ 精密锯木机 / 基础锯木工厂 / 各级锯木工厂共用这一条配方
//   ⚠ 钛滚珠是 startup 注册的新物品（kubejs:titanium_ball）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['mekanism'] == null) return

	event.remove({ output: 'kubejs:titanium_ball' })
	event.custom({
		type: 'mekanism:sawing',
		input: { count: 1, tag: 'c:ingots/titanium' },
		main_output: { count: 2, id: 'kubejs:titanium_ball' }
	}).id('kubejs:titanium_ball/sawing')
	console.info('[钛滚珠] MEK 锯木：1 钛锭 → 2 钛滚珠（精密锯木机 / 锯木工厂通用；车床版已删）')
})
