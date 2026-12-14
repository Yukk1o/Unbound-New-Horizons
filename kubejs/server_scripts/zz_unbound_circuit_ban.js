// ============================================================
// Unbound 电路封禁（server，文件名 zz_ 前缀 → 最后加载）
// 2026-11-24 用户要求：
//   · IE 电路底板 circuit_board、逻辑电路板 logic_circuit —— 配方全删
//   · Mek 全部控制电路（基础/进阶/精英/终极）—— 配方全删
//   · 后续再统一换成自己的电路体系，现在只做"清空产出配方"
// 说明：只删“产出”配方，不动物品本体、不动已有存档中的物品、不动消耗方配方。
// ============================================================

const UNBOUND_BANNED_CIRCUITS = {
	'immersiveengineering:circuit_board': 'IE 电路底板 (Circuit Backplane)',
	'immersiveengineering:logic_circuit': 'IE 逻辑电路板 (Logic Circuit)',
	'mekanism:basic_control_circuit': 'Mek 基础控制电路',
	'mekanism:advanced_control_circuit': 'Mek 进阶控制电路',
	'mekanism:elite_control_circuit': 'Mek 精英控制电路',
	'mekanism:ultimate_control_circuit': 'Mek 终极控制电路',
}

// 已知的原版配方 id（自定义序列化器按 id 删最稳）
const UNBOUND_BANNED_CIRCUIT_IDS = [
	'immersiveengineering:blueprint/circuit_board',
	'mekanism:control_circuit/basic',
	'mekanism:control_circuit/advanced',
	'mekanism:control_circuit/elite',
	'mekanism:control_circuit/ultimate',
	'mekanism:control_circuit/infused_advanced',
	'mekanism:control_circuit/infused_elite',
	'mekanism:control_circuit/infused_ultimate',
]

ServerEvents.recipes(event => {
	// 1) 精确按配方 id 删除
	UNBOUND_BANNED_CIRCUIT_IDS.forEach(id => {
		event.remove({ id: id })
	})

	// 2) 再按产出兜底：把任何模组/脚本产出的这批电路全部清掉
	Object.keys(UNBOUND_BANNED_CIRCUITS).forEach(output => {
		event.remove({ output: output })
	})

	console.info('[Unbound/电路] 已删除产出配方：' + Object.values(UNBOUND_BANNED_CIRCUITS).join('、'))
})
