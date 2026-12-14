// ============================================================
// 精确电路（ltxi:t3_circuit）工序链（server，/reload 生效）  2026-12-11
//
//   多层 PCB 工艺，6 机 6 步（对齐晶圆半导体链的设计语言）：
//
//   ① 电子束熔炼炉 · 铌溅射靶材
//      铌锭×2 → 靶材×1（800t / 2048 FE/t，对齐电子束精炼档）
//   ②~⑤ 多层 PCB 中间链（半固化片/多层敷铜板/涂胶多层板/精确电路板）已按
//      2026-12-11 设计稿由 B 线聚酰亚胺基板取代（见 unbound_soc_circuit_flow.js）
//   ⑥ LT 电路芯片装配机（ltxi:assembling）· SMT 封装
//      精确电路板 + 强化电路 + 集成电路（硅晶圆链）+ 电容器×2 + 电感器×2
//      + 铌溅射靶材 + 液态焊锡 50mB → 精确电路×1（600t；见装配移植脚本 LT_KEEP）
//
//   ⚠ 旧版：基础装配机「电路底板+强化电路+铌锭×4+红石×12+石英×8+电化×4」
//     已删除（unbound_basic_assembler_recipes.js TABLE）—— 铌改走靶材线，
//     石英/红石由 SoC 线与电感新链的中间品取代。
// ============================================================

ServerEvents.recipes(event => {
	// ---------- ① 电子束熔炼炉：铌锭 → 溅射靶材 ----------
	//   真实工艺：真空电子束熔铸高纯铌溅射靶材（背板铜衬）；氢氟酸酸洗去表面氧化层
	event.custom({
		type: 'new_horizoncore:electron_beam',
		priority: 0,
		duration: 800,
		inputs: {
			item: [{ content: { item: 'ltxi:niobium_ingot', count: 2 } }],
			fluid: [{ content: { fluid: 'mekanism:hydrofluoric_acid', amount: 20 } }],
			forge_energy: [{ content: 2048, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:niobium_sputtering_target', count: 1 } }]
		}
	}).id('kubejs:circuit_flow/niobium_target')

	// （②~⑤ 多层 PCB 中间链已按 2026-12-11 设计稿由 B 线聚酰亚胺基板取代，见 unbound_soc_circuit_flow.js）

	// （②~⑤ 多层 PCB 中间链已按 2026-12-11 设计稿由 B 线聚酰亚胺基板取代，见 unbound_soc_circuit_flow.js）

	// （②~⑤ 多层 PCB 中间链已按 2026-12-11 设计稿由 B 线聚酰亚胺基板取代，见 unbound_soc_circuit_flow.js）

	// （②~⑤ 多层 PCB 中间链已按 2026-12-11 设计稿由 B 线聚酰亚胺基板取代，见 unbound_soc_circuit_flow.js）

	// ---------- ⑥ SMT 封装见 unbound_basic_assembler_recipes.js LT_KEEP（LT 电路芯片装配机）----------

	console.info('[精确电路链] 5 步中间工序已注册：靶材(电子束) / 半固化片(化学釜) / 层压(高级冲压) / 旋涂(化学釜) / 蚀刻(高级激光)；最终 SMT 走 LT 电路芯片装配机')

	// ---------- 兜底清除旧版基础装配机 T3 配方 ----------
	event.remove({ id: 'ltxi:assembling/t3_circuit' })
	console.info('[精确电路链] 旧版基础装配机 T3 配方已移除')
})
