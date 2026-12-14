// ============================================================
// 高级化学氧化机 · 配方表（server，/reload 生效）  2026-12-12
//
//   配方类型：new_horizoncore:advanced_chemical_oxidizer
//   机器：new_horizoncore:advanced_chemical_oxidizer（COREMOD，设备页）
//   格式同 MEK 化学氧化机：1 物品进 → 1 化学品出
//   统一功率：352 FE/t（高级档）
//   工时：高级机默认 ×0.85（MEK 原生 100t → 85t）
//
//   收录范围：MEK 化学氧化机全部配方
//     ① Mekanism 本体 22 条
//     ② MekanismElements 甲烷 1 条
//     ③ MekanismExtras 9 条
//     ④ KubeJS 氟气 1 条（unbound:mek/oxidizing/fluorine）
//   ============================================================
//   注：MEK 有 3 条 compound 复合配料（charcoal / coal / mushrooms），
//       MBD2 只吃简单 item/tag，故按子节点拆成等价的多条独立配方，
//       输入集合与产出完全一致（JEI 里每条候选输入各自显示）。
// ============================================================
ServerEvents.recipes(event => {
	var TYPE = 'new_horizoncore:advanced_chemical_oxidizer'
	var PREFIX = 'kubejs:advanced_chemical_oxidizer/'
	var ENERGY = [{ content: 352, perTick: true }]
	var DURATION = 85   // MEK 默认 100t × 0.85

	function item(id, count) { return { content: { item: id, count: count } } }
	function itemTag(tag, count) { return { content: { tag: tag, count: count } } }
	function chemOut(id, amount) { return { content: { chemical: id, amount: amount } } }

	function reg(id, inputs, outputs) {
		var recipe = {
			type: TYPE,
			priority: 0,
			duration: DURATION,
			inputs: Object.assign({ forge_energy: ENERGY }, inputs),
			outputs: outputs
		}
		event.custom(recipe).id(PREFIX + id)
	}

	// ─────────────── ① Mekanism 本体 ───────────────
	reg('bio_from_bio_fuel',
		{ item: [itemTag('c:fuels/bio', 1)] },
		{ mek_chemical: [chemOut('mekanism:bio', 5)] })
	reg('bio_from_bio_fuel_block',
		{ item: [itemTag('c:fuels/block/bio', 1)] },
		{ mek_chemical: [chemOut('mekanism:bio', 45)] })
	reg('brine',
		{ item: [itemTag('c:dusts/salt', 1)] },
		{ mek_chemical: [chemOut('mekanism:brine', 15)] })

	// 煤粉 / 木炭：原 compound = tag + item 两个子节点，拆两条等价配方
	reg('carbon_from_charcoal_dust',
		{ item: [itemTag('c:dusts/charcoal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 20)] })
	reg('carbon_from_charcoal',
		{ item: [item('minecraft:charcoal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 20)] })
	reg('carbon_from_charcoal_block',
		{ item: [itemTag('c:storage_blocks/charcoal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 180)] })
	reg('carbon_from_coal_dust',
		{ item: [itemTag('c:dusts/coal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 10)] })
	reg('carbon_from_coal',
		{ item: [item('minecraft:coal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 10)] })
	reg('carbon_from_coal_block',
		{ item: [itemTag('c:storage_blocks/coal', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 90)] })
	reg('carbon_from_enriched',
		{ item: [itemTag('mekanism:enriched/carbon', 1)] },
		{ mek_chemical: [chemOut('mekanism:carbon', 80)] })

	reg('diamond_from_dust',
		{ item: [itemTag('c:dusts/diamond', 1)] },
		{ mek_chemical: [chemOut('mekanism:diamond', 10)] })
	reg('diamond_from_enriched',
		{ item: [itemTag('mekanism:enriched/diamond', 1)] },
		{ mek_chemical: [chemOut('mekanism:diamond', 80)] })

	// 蘑菇：原 compound = tag + 两个fungus item，拆三条等价配方
	reg('fungi_from_mushrooms',
		{ item: [itemTag('c:mushrooms', 1)] },
		{ mek_chemical: [chemOut('mekanism:fungi', 10)] })
	reg('fungi_from_warped_fungus',
		{ item: [item('minecraft:warped_fungus', 1)] },
		{ mek_chemical: [chemOut('mekanism:fungi', 10)] })
	reg('fungi_from_crimson_fungus',
		{ item: [item('minecraft:crimson_fungus', 1)] },
		{ mek_chemical: [chemOut('mekanism:fungi', 10)] })

	reg('gold_from_dust',
		{ item: [itemTag('c:dusts/gold', 1)] },
		{ mek_chemical: [chemOut('mekanism:gold', 10)] })
	reg('gold_from_enriched',
		{ item: [itemTag('mekanism:enriched/gold', 1)] },
		{ mek_chemical: [chemOut('mekanism:gold', 80)] })

	reg('lithium',
		{ item: [itemTag('c:dusts/lithium', 1)] },
		{ mek_chemical: [chemOut('mekanism:lithium', 100)] })

	reg('redstone_from_block',
		{ item: [itemTag('c:storage_blocks/redstone', 1)] },
		{ mek_chemical: [chemOut('mekanism:redstone', 90)] })
	reg('redstone_from_dust',
		{ item: [itemTag('c:dusts/redstone', 1)] },
		{ mek_chemical: [chemOut('mekanism:redstone', 10)] })
	reg('redstone_from_enriched',
		{ item: [itemTag('mekanism:enriched/redstone', 1)] },
		{ mek_chemical: [chemOut('mekanism:redstone', 80)] })

	reg('refined_obsidian_from_dust',
		{ item: [itemTag('c:dusts/refined_obsidian', 1)] },
		{ mek_chemical: [chemOut('mekanism:refined_obsidian', 10)] })
	reg('refined_obsidian_from_enriched',
		{ item: [itemTag('mekanism:enriched/obsidian', 1)] },
		{ mek_chemical: [chemOut('mekanism:refined_obsidian', 80)] })

	reg('sulfur_dioxide',
		{ item: [itemTag('c:dusts/sulfur', 1)] },
		{ mek_chemical: [chemOut('mekanism:sulfur_dioxide', 100)] })

	reg('tin_from_dust',
		{ item: [itemTag('c:dusts/tin', 1)] },
		{ mek_chemical: [chemOut('mekanism:tin', 10)] })
	reg('tin_from_enriched',
		{ item: [itemTag('mekanism:enriched/tin', 1)] },
		{ mek_chemical: [chemOut('mekanism:tin', 80)] })

	// ─────────────── ② MekanismElements ───────────────
	reg('methane',
		{ item: [item('mekanism:substrate', 1)] },
		{ mek_chemical: [chemOut('mekanismelements:methane', 100)] })

	// ─────────────── ③ MekanismExtras ───────────────
	reg('lead_from_dust',
		{ item: [itemTag('c:dusts/lead', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:lead', 10)] })
	reg('lead_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/lead', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:lead', 80)] })
	reg('osmium_from_dust',
		{ item: [itemTag('c:dusts/osmium', 1)] },
		{ mek_chemical: [chemOut('mekanism:osmium', 200)] })
	reg('osmium_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/osmium', 1)] },
		{ mek_chemical: [chemOut('mekanism:osmium', 1600)] })
	reg('radiance_from_dust',
		{ item: [itemTag('c:dusts/radiance', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:radiance', 10)] })
	reg('radiance_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/radiance', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:radiance', 80)] })
	reg('shining_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/shining', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:shining', 40)] })
	reg('spectrum_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/spectrum', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:spectrum', 50)] })
	reg('thermonuclear_from_enriched',
		{ item: [itemTag('mekanism_extras:enriched/thermonuclear', 1)] },
		{ mek_chemical: [chemOut('mekanism_extras:thermonuclear', 40)] })

	// ─────────────── ④ KubeJS 氟气 ───────────────
	reg('fluorine',
		{ item: [itemTag('c:dusts/fluorite', 1)] },
		{ mek_chemical: [chemOut('unbound:fluorine', 100)] })

	console.info('[高级化学氧化机] 配方已注册：MEK 全部氧化配方（复合配料按子节点拆分），85t / 352 FE/t')
})
