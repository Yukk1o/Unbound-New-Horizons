// ============================================================
// 搅拌机（LTX）本体合成配方重制（2026-12-12 用户指定）
//
//   原配方（jar 内 data/ltxi/recipe/shaped_recipes/mixer.json）：
//     t c t      t = 钛锭       ltxi:titanium_ingot ×2
//     s a s      s = 钛玻璃     ltxi:titanium_glass ×2
//     g c g      g = 钛齿轮     ltxi:titanium_gear  ×2
//                c = 强化电路   ltxi:t2_circuit     ×2
//                a = 炼药锅     minecraft:cauldron
//
//   本次改动（用户指定）：
//     炼药锅        → 高级现代化机器外壳 kubejs:elite_machine_casing
//     钛齿轮 ×2      → 高级电动泵         kubejs:advanced_electric_pump ×2
//     钛锭 ×2        → 高级电动马达       kubejs:advanced_electric_motor ×2
//     钛玻璃×2、强化电路×2 保持原样。
//
//   ⚠ 原配方注册 ID 是 ltxi:shaped_recipes/mixer（= jar 内路径去掉 data/<ns>/recipe/ 前缀），
//     不是 ltxi:mixer。只按短 ID 删会删不掉，旧配方会残留。
//
//   server 脚本，/reload 生效。新配方沿用原配方 ID 重注册，
//   并额外按产出物清一遍，确保旧配方在任何 ID 下都不会残留。
// ============================================================
ServerEvents.recipes(event => {
	// ① 按原配方真实 ID 精确删除
	event.remove({ id: 'ltxi:shaped_recipes/mixer' })
	// ② 双保险：凡是产出这台机器的配方一律清掉
	event.remove({ output: 'ltxi:mixer' })

	// ③ 以原 ID 重新注册（保持配方书/JEI 条目唯一）
	event.shaped('ltxi:mixer', [
		'MCM',
		'SAS',
		'PCP'
	], {
		M: 'kubejs:advanced_electric_motor',
		C: 'ltxi:t2_circuit',
		S: 'ltxi:titanium_glass',
		A: 'kubejs:elite_machine_casing',
		P: 'kubejs:advanced_electric_pump'
	}).id('ltxi:shaped_recipes/mixer')

	console.info('[搅拌机] 旧配方已删除(ltxi:shaped_recipes/mixer)；新配方：高级电动马达×2+高级电路×2+钛玻璃×2+高级现代化机器外壳+高级电动泵×2')
})
