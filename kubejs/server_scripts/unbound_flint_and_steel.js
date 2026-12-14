// ============================================================
// 打火石（minecraft:flint_and_steel）配方改造 — 2026-12-14
//   原版：工作台无序合成 铁锭 + 燧石
//   新版：IE 工程师装配台（immersiveengineering:blueprint，category=components）
//         燧石 + 铁板（c:plates/iron = immersiveengineering:plate_iron）
//   双删：按 id + 按 output，确保原工作台配方彻底移除、不留复活路径。
// ============================================================
ServerEvents.recipes(event => {
	// 1) 删除原版工作台配方（按 id + output 双保险）
	event.remove({ id: 'minecraft:flint_and_steel' })
	event.remove({ output: 'minecraft:flint_and_steel', type: 'minecraft:crafting_shapeless' })
	event.remove({ output: 'minecraft:flint_and_steel', type: 'minecraft:crafting_shaped' })

	// 2) IE 工程师装配台配方：燧石 + 铁板 → 打火石
	//    category=components：用 IE「零件蓝图」在装配台解锁（通用零件类）
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'components',
		inputs: [
			{ item: 'minecraft:flint' },
			{ tag: 'c:plates/iron' }
		],
		result: { id: 'minecraft:flint_and_steel', count: 1 }
	}).id('kubejs:blueprint/flint_and_steel')

	console.info('[打火石] 原工作台配方已删；新增 IE 装配台配方：燧石 + 铁板(c:plates/iron)')
})
