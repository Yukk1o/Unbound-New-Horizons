// ============================================================
// 机器 / 工具「本体合成配方」总封禁（2026-12-13 用户指定）
//
//   范围（只删本体配方，绝不碰机器的工作/加工配方）：
//     · AE2   ME量子环            ae2:quantum_ring
//     · MEK   原子分解机          mekanism:atomic_disassembler
//     · Unbound 15 族 × MK1~4（共 60 条）：
//         太阳能板 solar_panel        生物反应器 bioreactor
//         电解器   electrolyzer       电炉       electric_furnace
//         火焰分离器 flame_separator  燃煤发电机 coal_generator
//         送风机   oxygen_vent        氧气穹顶   oxygen_dome
//         能量转换器 converter        燃料库     fuel_depot
//         粉碎机   crusher            感应发射器 inductor
//         传送信标 jump_pad           量子货运节点 cargo_node
//         珍珠液化器 pearl_liquefier
//
//   实现：按 output 精确删除（覆盖 jar 内 crafting_shaped / crafting_transmute /
//         mekanism:mek_data 以及其它脚本注入的同类配方）+ 按 id 兜底。
//   机器工作配方（type 为各机器自身、output 为产物）不受影响——它们的产物不是这些机器方块。
//   注：「电击器」为笔误，实为电解器；「电路」已确认为电炉 electric_furnace（2026-12-13 补入）。
//
//   自证：删前/删后逐一清点每个产物的配方条数，/reload 看日志即可核对。
// ============================================================
ServerEvents.recipes(event => {
	var FAMILIES = [
		'solar_panel', 'bioreactor', 'electrolyzer', 'electric_furnace',
		'flame_separator', 'coal_generator', 'oxygen_vent', 'oxygen_dome',
		'converter', 'fuel_depot', 'crusher', 'inductor', 'jump_pad',
		'cargo_node', 'pearl_liquefier'
	]

	var BAN = []
	FAMILIES.forEach(function (f) {
		for (var mk = 1; mk <= 4; mk++) BAN.push('unbound:' + f + '_mk' + mk)
	})
	BAN.push('ae2:quantum_ring')
	BAN.push('mekanism:atomic_disassembler')

	function countOutput(id) {
		var n = 0
		try { event.forEachRecipe({ output: id }, function () { n++ }) } catch (e) { }
		return n
	}

	// ① 删前清点
	var before = {}
	BAN.forEach(function (id) { before[id] = countOutput(id) })

	// ② 按产物删（覆盖所有类型 + 其它脚本注入）
	BAN.forEach(function (id) { event.remove({ output: id }) })

	// ③ 按 id 兜底（jar 原生配方 id 与物品 id 同名者）
	BAN.forEach(function (id) { event.remove({ id: id }) })
	event.remove({ id: 'ae2:network/blocks/quantum_ring' })
	event.remove({ id: 'kubejs:mek/atomic_disassembler' })

	// ④ 删后清点 + 自证日志
	var totalBefore = 0
	var totalAfter = 0
	var left = []
	BAN.forEach(function (id) {
		var after = countOutput(id)
		totalBefore += before[id]
		totalAfter += after
		if (after > 0) left.push(id + '(' + before[id] + '→' + after + ')')
	})
	if (left.length === 0) {
		console.info('[本体封禁] 核对通过：' + BAN.length + ' 种机器/工具，本体配方 ' +
			totalBefore + '→' + totalAfter + ' 条，0 残留（工作配方未动）')
	} else {
		console.warn('[本体封禁] ⚠ 仍残留：' + left.join(' ; ') +
			'（合计 ' + totalBefore + '→' + totalAfter + '）')
	}
})
