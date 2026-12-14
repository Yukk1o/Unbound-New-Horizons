// ============================================================
// IE 传送带（immersiveengineering:conveyor_basic）配方调整
//   原配方   "lll" / "iri"
//     l = c:leathers（皮革 ×3）
//     i = c:ingots/iron（铁锭 ×2，底行左右各一）
//     r = c:dusts/redstone（红石粉）
//   新配方   "lll" / "IrI"
//     I = c:ingots/construction_alloy（高强度铁合金锭 ×2）
//   骨架、皮革/红石位、产出（8 条）全部不变
//   其余传送带（垂直/分流/提取/投放/红石）是以本条为材料升级，未动
// ============================================================
ServerEvents.recipes(event => {

	event.remove({ id: 'immersiveengineering:crafting/conveyor_basic' })

	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			l: { tag: 'c:leathers' },
			I: { tag: 'c:ingots/construction_alloy' },
			r: { tag: 'c:dusts/redstone' }
		},
		pattern: ['lll', 'IrI'],
		result: { count: 8, id: 'immersiveengineering:conveyor_basic' }
	})

	console.info('[Unbound/IE传送带] 基础传送带：两个铁锭 → 高强度铁合金锭（产出 8 不变）')
})
