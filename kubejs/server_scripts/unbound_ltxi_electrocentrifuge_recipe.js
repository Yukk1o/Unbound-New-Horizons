// ============================================================
// 电解离心机（LTX）本体合成配方重制（2026-12-06 用户指定）
//
//   原配方（jar 内 data/ltxi/recipe/shaped_recipes/electrocentrifuge.json）：
//     g c g      g = 钛齿轮     ltxi:titanium_gear  ×2
//     s a s      s = 钛玻璃     ltxi:titanium_glass ×2
//     t c t      t = 钛锭       ltxi:titanium_ingot ×2
//                c = 强化电路   ltxi:t2_circuit     ×2
//                a = 炼药锅     minecraft:cauldron
//     ⚠ 原配方的注册 ID 是 ltxi:shaped_recipes/electrocentrifuge（= jar 内路径去掉 data/<ns>/recipe/ 前缀），
//        不是 ltxi:electrocentrifuge。只按短 ID 删会删不掉，旧配方会残留。
//
//   本次改动（用户指定）：
//     两个钛锭   → 两个基础传送带  kubejs:basic_conveyor_belt ×2（下排两侧）
//     两个钛齿轮 → 一台基础电动泵 + 一台基础电动马达（上排两侧，左泵右马达）
//     两个钛玻璃 → 两个遮光玻璃    minecraft:tinted_glass ×2（中排两侧）
//     强化电路×2 保持原样；炼药锅 → 现代化机器外壳 kubejs:modern_machine_casing（2026-12-12 用户定稿）。
//
//   server 脚本，/reload 生效。新配方沿用原配方 ID 重注册，
//   并额外按产出物清一遍，确保旧配方在任何 ID 下都不会残留。
// ============================================================
ServerEvents.recipes(event => {
	// ① 按原配方真实 ID 精确删除
	event.remove({ id: 'ltxi:shaped_recipes/electrocentrifuge' })
	// ② 双保险：凡是产出这台机器的配方一律清掉
	event.remove({ output: 'ltxi:electrocentrifuge' })

	// ③ 以原 ID 重新注册（保持配方书/JEI 条目唯一）
	event.shaped('ltxi:electrocentrifuge', [
		'PCM',
		'SAS',
		'BCB'
	], {
		P: 'kubejs:basic_electric_pump',
		M: 'kubejs:basic_electric_motor',
		C: '#c:circuits/mv',
		S: 'minecraft:tinted_glass',
		A: 'kubejs:modern_machine_casing',
		B: 'kubejs:basic_conveyor_belt'
	}).id('ltxi:shaped_recipes/electrocentrifuge')

	console.info('[电解离心机] 旧配方已删除(ltxi:shaped_recipes/electrocentrifuge)；新配方：电动泵+电动马达+强化电路×2+遮光玻璃×2+现代化机器外壳+传送带×2')
})
