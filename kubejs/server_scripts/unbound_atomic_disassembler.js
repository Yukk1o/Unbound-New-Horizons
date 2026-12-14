// ============================================================
// 原子分解机 · 配方调整（2026-11-26 用户指定）
//
//   只改一条：mekanism:atomic_disassembler
//   原版（mek_data）：
//       A E A      A = #mekanism:alloys/infused（灌注合金）
//       A # A      E = mekanism:energy_tablet（能量板）
//        I         # = #mekanism:alloys/atomic（原子合金，中心）
//                  I = #c:ingots/refined_obsidian（精炼黑曜石锭）
//   → 最上方那两个灌注合金换成 kubejs:signal_emitter（发射器，信号组件之一）
//   → 左下角（原空位）加 1 个 kubejs:basic_electric_motor（电动马达）
//
//   其余 6 格（能量板 / 中间两灌注合金 / 原子合金 / 精炼黑曜石锭）原样不动。
//   ⚠ 只覆盖这一条，不碰 MEK 其它配方
// ============================================================
// ============================================================
// 2026-12-13 用户拍板：原子分解机本体配方全部删除，不再保留任何来源。
// 原脚本曾在此 remove 后重新 add 一条 kubejs:mek/atomic_disassembler，
// 会让「删除」失效——故整段停用。统一删除见
// zz_ban_machine_body_recipes_20261213.js。
// 下方保留原配方内容仅作历史存档，不执行。
// ============================================================
/*
ServerEvents.recipes(event => {
	event.remove({ output: 'mekanism:atomic_disassembler' })

	event.shaped('mekanism:atomic_disassembler', [
		'SES',
		'A#A',
		'M I'
	], {
		S: 'kubejs:signal_emitter',              // 发射器 ×2（原：灌注合金）
		E: 'mekanism:energy_tablet',             // 能量板
		A: '#mekanism:alloys/infused',           // 灌注合金（中间两格，保留）
		'#': '#mekanism:alloys/atomic',          // 原子合金（中心）
		M: 'kubejs:basic_electric_motor',        // 电动马达（左下角）
		I: '#c:ingots/refined_obsidian'          // 精炼黑曜石锭
	}).id('kubejs:mek/atomic_disassembler')
})
*/
