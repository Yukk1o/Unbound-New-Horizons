// ============================================================
// EIO 合成器（enderio:crafter）配方调整
//   原配方   SSS / ICI / GTG
//     S = c:silicon（硅，3 个）
//     I = c:ingots/iron（铁锭 ×2）      → 改为 c:ingots/steel（钢锭 ×2）
//     C = enderio:void_chassis（虚空框架）→ 改为 kubejs:plate_roller_casing（基础机身外壳）
//     G = c:gears/iron（铁齿轮 ×2）
//     T = minecraft:crafting_table（工作台）
//   骨架、数量、产出全部不动，只换 C / I 两个键
// ============================================================
ServerEvents.recipes(event => {

	event.remove({ id: 'enderio:crafter' })

	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			S: { tag: 'c:silicon' },
			I: { tag: 'c:ingots/steel' },
			C: { item: 'kubejs:plate_roller_casing' },
			G: { tag: 'c:gears/iron' },
			T: { item: 'minecraft:crafting_table' }
		},
		pattern: ['SSS', 'ICI', 'GTG'],
		result: { count: 1, id: 'enderio:crafter' }
	})

	console.info('[Unbound/EIO合成器] 虚空框架 → 基础机身外壳；中间两侧铁锭 → 钢锭（骨架 SSS/ICI/GTG 不变）')
})
