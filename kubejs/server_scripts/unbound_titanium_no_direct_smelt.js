// ============================================================
// 钛：封死一切「直烧 / 直炼一步出锭」（2026-12-05 用户拍板）
//   原则：钛铁矿 = 不纯净钛、钛矿 = 纯净钛，两者都只能走金红石产线
//        （钛铁矿粉 → 四氯化钛 → 金红石 → 海绵钛 → HTR 烧成钛锭）
//   本脚本只删「输入 → 钛锭」的一步捷径，不改任何产线输入
//   覆盖范围：
//     ltxi  : 钛矿 / 深板岩钛矿 / 原钛 / 钛矿粒 × 熔炉·高炉 = 8 条
//     unbound: 钛铁矿原矿 / 钛粉 × 熔炉·高炉 = 4 条
//     unbound: 钛铁矿电解一步出锭 = 1 条
//   保留：矿粒→矿粒打包、锭↔块↔粒、研磨产矿粒、粉碎产钛粉（产线上游）
// ============================================================
ServerEvents.recipes(event => {
	const TI_INGOTS = ['ltxi:titanium_ingot', 'unbound:titanium_ingot']
	const HEAT_TYPES = ['minecraft:smelting', 'minecraft:blasting']

	// 1) 熔炉 / 高炉：凡产出钛锭的，不论原料一律删除（含其他模组可能追加的同类）
	TI_INGOTS.forEach(out => HEAT_TYPES.forEach(type =>
		event.remove({ type: type, output: out })
	))

	// 2) unbound 电解：钛铁矿原矿 → 钛锭（不是"烧"，但同样一步跳过整条产线）
	event.remove({ id: 'unbound:electrolysis/ilmenite' })

	// 3) 按 id 精确兜底（即使 output 过滤在某个加载顺序下失配也保证删干净）
	;[
		'ltxi:smelting/smelt_raw_titanium',
		'ltxi:smelting/smelt_stone_titanium',
		'ltxi:smelting/smelt_deepslate_titanium',
		'ltxi:smelting/smelt_titanium_ore_pebbles',
		'ltxi:blasting/smelt_raw_titanium',
		'ltxi:blasting/smelt_stone_titanium',
		'ltxi:blasting/smelt_deepslate_titanium',
		'ltxi:blasting/blast_titanium_ore_pebbles',
		'unbound:titanium_ingot_from_raw_ilmenite',
		'unbound:titanium_ingot_from_raw_ilmenite_from_blasting',
		'unbound:titanium_ingot_from_titanium_dust',
		'unbound:titanium_ingot_from_titanium_dust_from_blasting'
	].forEach(id => event.remove({ id: id }))
})
