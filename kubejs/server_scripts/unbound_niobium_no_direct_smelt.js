// ============================================================
// 铌：封死「粗铌 / 铌矿 / 矿粒 一步烧成锭」的捷径（2026-12-10 二轮）
//
//   设计（ROADMAP S4）：
//     铌矿粉 →(酸浸)→ 铌酸液 →(萃取)→ Nb₂O₅ →(铝热)→ 铌铁 →(电子束)→ 高纯铌
//   唯一出口 = ltxi:niobium_ingot（电子束熔炼炉）。
//
//   现实问题：LTX 自带 5 条熔炉/高炉配方直接出炉/高炉配方直接出铌锭（粗铌/铌矿/矿粒），
//   玩家在 JEI 里只会看到「粗铌 → 铌锭」，整条湿法线等于不存在。
//   本脚本只删这些「一步出锭」的捷径，产线上游（粉碎/洗净/矿粒）一律不动。
//
//   ⚠ 与 unbound_titanium_no_direct_smelt.js 同口径：按类型 + 产物删一遍，
//     再按 id 精确兜底一遍，防止加载顺序差异漏删。
// ============================================================
ServerEvents.recipes(event => {
	var HEAT_TYPES = ['minecraft:smelting', 'minecraft:blasting']

	// 1) 凡产出铌锭的烧炼配方，一律删除（含其它模组可能追加的同类）
	HEAT_TYPES.forEach(type => event.remove({ type: type, output: 'ltxi:niobium_ingot' }))

	// 2) 按 id 精确兜底（LTX 1.21.1-0.30.1 实测存在的 5 条）
	;[
		'ltxi:smelting/smelt_raw_niobium',
		'ltxi:smelting/smelt_niobium_ore',
		'ltxi:smelting/smelt_niobium_ore_pebbles',
		'ltxi:blasting/smelt_raw_niobium',
		'ltxi:blasting/smelt_niobium_ore',
		'ltxi:blasting/blast_niobium_ore_pebbles'
	].forEach(id => event.remove({ id: id }))

	// 3) 锭 ↔ 粒 的换算链保持原样（9 粒 → 1 锭 属于正常换算，不是「跳过产线」），
	//    这里只做显式记录：本脚本只封烧炼，不动任何换算/压缩配方。

	console.info('[铌线封禁] 已删除所有「粗铌/铌矿/矿粒 → 铌锭」的熔炉与高炉配方（唯一出口 = 电子束熔炼）')
})
