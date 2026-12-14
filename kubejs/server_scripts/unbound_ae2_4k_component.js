// ============================================================
// 覆盖 AE2 4K ME 存储组件配方（jar 原生 ae2:...cell_4k_part）
// 2026-12-06 用户指令：
//   ① 运算处理器(ae2:calculation_processor) → 高级电路芯片(ltxi:t2_circuit)
//   ② 配方里 3 个 1k存储组件(ae2:cell_component_1k)，其中 2 个 → 晶体管(kubejs:transistor)
//      三个组件完全相同、功能等价；这里换左右对称的一对、保留底部那个 1k 组件。
// 原配方从 AE2 jar data/ae2/recipe/network/cells/item_storage_components_cell_4k_part.json
// 逐字提取：pattern aba/cdc/aca；a=红石粉 b=运算处理器 c=1k组件 d=石英玻璃。
// 只替换指定材料，先 remove 旧 ID 再同 ID 重注册。/reload 生效，不改 jar。
// ============================================================

ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/cells/item_storage_components_cell_4k_part' })

	// 原 aba/cdc/aca → b 换高级电路芯片；左右两个 c 换晶体管，底部 c 保留 1k 组件
	event.shaped('ae2:cell_component_4k', [
		'aba',
		'TdT',
		'aca'
	], {
		a: '#c:dusts/redstone',
		b: '#c:circuits/mv',
		T: 'kubejs:transistor',
		d: 'ae2:quartz_glass',
		c: 'ae2:cell_component_1k'
	})
	console.info('[AE2] 4k存储组件：运算处理器→高级电路芯片，左右两个1k组件→晶体管（底部保留1k）')
})
