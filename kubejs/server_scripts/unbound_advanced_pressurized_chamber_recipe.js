// ============================================================
// 高级化学加压室 · 配方表（server，/reload 生效）  2026-12-12
//
//   配方类型：new_horizoncore:advanced_pressurized_chamber
//   机器：new_horizoncore:advanced_pressurized_chamber（COREMOD，设备页）
//   格式同 MEK 加压反应室（mekanism:reaction）：
//     1 物品 + 1 流体 + 1 化学品 → 1 物品（可选）+ 1 化学品（可选）
//   统一功率：352 FE/t（高级档）
//   工时：高级机默认 ×0.85（Math.floor(原始 tick × 0.85)）
//
//   收录范围（原始 21 条，compound 拆分后 26 条）：
//     ① Mekanism 本体 14 条
//     ② MekanismElements 2 条
//     ③ MekanismExtras 3 条
//     ④ KubeJS 动态 2 条（silicon / photoresist）
//   注：5 条 compound 复合配料（煤块/煤粉/木板/木 slab/木 stairs）
//       MBD2 只吃简单 item/tag，按子节点拆成等价独立配方。
//   ⚠ 必须带 priority:0 —— MBD2 配方 schema 强制字段。
// ============================================================
ServerEvents.recipes(event => {
	var TYPE = 'new_horizoncore:advanced_pressurized_chamber'
	var PREFIX = 'kubejs:advanced_pressurized_chamber/'
	var ENERGY = [{ content: 352, perTick: true }]

	function dur(raw) { return Math.floor(raw * 0.85) }
	function item(id, count) { return { content: { item: id, count: count } } }
	function itemTag(tag, count) { return { content: { tag: tag, count: count } } }
	function fluid(id, amount) { return { content: { fluid: id, amount: amount } } }
	function fluidTag(tag, amount) { return { content: { tag: tag, amount: amount } } }
	function chem(id, amount) { return { content: { chemical: id, amount: amount } } }
	function itemOut(id, count) { return { content: { item: id, count: count } } }
	function chemOut(id, amount) { return { content: { chemical: id, amount: amount } } }

	function reg(id, rawDur, inputs, outputs) {
		inputs.forge_energy = ENERGY
		event.custom({
			type: TYPE,
			priority: 0,
			duration: dur(rawDur),
			inputs: inputs,
			outputs: outputs
		}).id(PREFIX + id)
	}

	// ─────────────── ① Mekanism 本体 ───────────────
	// 钚芯粒：氟化钙粉 + 水 + 钚 → 钚芯粒 + 乏核废料
	reg('mek_plutonium_pellet', 100,
		{ item: [itemTag('c:dusts/fluorite', 1)],
		  fluid: [fluidTag('minecraft:water', 1000)],
		  mek_chemical: [chem('mekanism:plutonium', 1000)] },
		{ item: [itemOut('mekanism:pellet_plutonium', 1)],
		  mek_chemical: [chemOut('mekanism:spent_nuclear_waste', 1000)] })

	// 钋芯粒
	reg('mek_polonium_pellet', 100,
		{ item: [itemTag('c:dusts/fluorite', 1)],
		  fluid: [fluidTag('minecraft:water', 1000)],
		  mek_chemical: [chem('mekanism:polonium', 1000)] },
		{ item: [itemOut('mekanism:pellet_polonium', 1)],
		  mek_chemical: [chemOut('mekanism:spent_nuclear_waste', 1000)] })

	// 煤气化：煤块（compound = 煤矿石块 / 木炭块）
	reg('mek_coal_gasification_blocks_coal', 900,
		{ item: [itemTag('c:storage_blocks/coal', 1)],
		  fluid: [fluidTag('minecraft:water', 1000)],
		  mek_chemical: [chem('mekanism:oxygen', 1000)] },
		{ item: [itemOut('mekanism:dust_sulfur', 9)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 1000)] })
	reg('mek_coal_gasification_blocks_charcoal', 900,
		{ item: [itemTag('c:storage_blocks/charcoal', 1)],
		  fluid: [fluidTag('minecraft:water', 1000)],
		  mek_chemical: [chem('mekanism:oxygen', 1000)] },
		{ item: [itemOut('mekanism:dust_sulfur', 9)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 1000)] })

	// 煤气化：煤（tag）
	reg('mek_coal_gasification_coals', 100,
		{ item: [itemTag('minecraft:coals', 1)],
		  fluid: [fluidTag('minecraft:water', 100)],
		  mek_chemical: [chem('mekanism:oxygen', 100)] },
		{ item: [itemOut('mekanism:dust_sulfur', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 100)] })

	// 煤气化：煤粉（compound = 煤粉 / 木炭粉）
	reg('mek_coal_gasification_dust_coal', 100,
		{ item: [itemTag('c:dusts/coal', 1)],
		  fluid: [fluidTag('minecraft:water', 100)],
		  mek_chemical: [chem('mekanism:oxygen', 100)] },
		{ item: [itemOut('mekanism:dust_sulfur', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 100)] })
	reg('mek_coal_gasification_dust_charcoal', 100,
		{ item: [itemTag('c:dusts/charcoal', 1)],
		  fluid: [fluidTag('minecraft:water', 100)],
		  mek_chemical: [chem('mekanism:oxygen', 100)] },
		{ item: [itemOut('mekanism:dust_sulfur', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 100)] })

	// 基材 + 乙烯 + 氧 → HDPE 颗粒（无化学品输出）
	reg('mek_substrate_ethene_oxygen', 60,
		{ item: [item('mekanism:substrate', 1)],
		  fluid: [fluidTag('c:ethene', 50)],
		  mek_chemical: [chem('mekanism:oxygen', 10)] },
		{ item: [itemOut('mekanism:hdpe_pellet', 1)] })

	// 水 + 乙烯 + 基材 → 基材×8 + 氧
	reg('mek_substrate_water_ethene', 400,
		{ item: [item('mekanism:substrate', 1)],
		  fluid: [fluidTag('minecraft:water', 200)],
		  mek_chemical: [chem('mekanism:ethene', 100)] },
		{ item: [itemOut('mekanism:substrate', 8)],
		  mek_chemical: [chemOut('mekanism:oxygen', 10)] })

	// 水 + 氢 + 生物燃料 → 基材 + 乙烯
	reg('mek_substrate_water_hydrogen', 100,
		{ item: [itemTag('c:fuels/bio', 2)],
		  fluid: [fluidTag('minecraft:water', 10)],
		  mek_chemical: [chem('mekanism:hydrogen', 100)] },
		{ item: [itemOut('mekanism:substrate', 1)],
		  mek_chemical: [chemOut('mekanism:ethene', 100)] })

	// 木材气化：木粉（只有化学品输出）
	reg('mek_wood_gasification_dusts_wood', 37,
		{ item: [itemTag('c:dusts/wood', 8)],
		  fluid: [fluidTag('minecraft:water', 25)],
		  mek_chemical: [chem('mekanism:oxygen', 25)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 25)] })

	// 木材气化：原木
	reg('mek_wood_gasification_logs', 600,
		{ item: [itemTag('minecraft:logs', 4)],
		  fluid: [fluidTag('minecraft:water', 400)],
		  mek_chemical: [chem('mekanism:oxygen', 400)] },
		{ item: [itemOut('mekanism:dust_charcoal', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 400)] })

	// 木材气化：木板（compound = 木板 tag / 竹马赛克）
	reg('mek_wood_gasification_planks', 600,
		{ item: [itemTag('minecraft:planks', 20)],
		  fluid: [fluidTag('minecraft:water', 400)],
		  mek_chemical: [chem('mekanism:oxygen', 400)] },
		{ item: [itemOut('mekanism:dust_charcoal', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 400)] })
	reg('mek_wood_gasification_bamboo_mosaic', 600,
		{ item: [item('minecraft:bamboo_mosaic', 20)],
		  fluid: [fluidTag('minecraft:water', 400)],
		  mek_chemical: [chem('mekanism:oxygen', 400)] },
		{ item: [itemOut('mekanism:dust_charcoal', 1)],
		  mek_chemical: [chemOut('mekanism:hydrogen', 400)] })

	// 木材气化：木杆（只有化学品输出）
	reg('mek_wood_gasification_rods', 15,
		{ item: [itemTag('c:rods/wooden', 3)],
		  fluid: [fluidTag('minecraft:water', 10)],
		  mek_chemical: [chem('mekanism:oxygen', 10)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 10)] })

	// 木材气化：木台阶（compound = 木台阶 tag / 竹马赛克台阶）
	reg('mek_wood_gasification_slabs', 15,
		{ item: [itemTag('minecraft:wooden_slabs', 1)],
		  fluid: [fluidTag('minecraft:water', 10)],
		  mek_chemical: [chem('mekanism:oxygen', 10)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 10)] })
	reg('mek_wood_gasification_bamboo_slabs', 15,
		{ item: [item('minecraft:bamboo_mosaic_slab', 1)],
		  fluid: [fluidTag('minecraft:water', 10)],
		  mek_chemical: [chem('mekanism:oxygen', 10)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 10)] })

	// 木材气化：木楼梯（compound = 木楼梯 tag / 竹马赛克楼梯）
	reg('mek_wood_gasification_stairs', 22,
		{ item: [itemTag('minecraft:wooden_stairs', 1)],
		  fluid: [fluidTag('minecraft:water', 15)],
		  mek_chemical: [chem('mekanism:oxygen', 15)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 15)] })
	reg('mek_wood_gasification_bamboo_stairs', 22,
		{ item: [item('minecraft:bamboo_mosaic_stairs', 1)],
		  fluid: [fluidTag('minecraft:water', 15)],
		  mek_chemical: [chem('mekanism:oxygen', 15)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 15)] })

	// ─────────────── ② MekanismElements ───────────────
	// 中子源芯粒：钢粉 + 液态铍 + 镅
	reg('mek_pellet_neutron_source', 25,
		{ item: [itemTag('c:dusts/steel', 1)],
		  fluid: [fluid('mekanismelements:beryllium', 1000)],
		  mek_chemical: [chem('mekanismelements:americium', 100)] },
		{ item: [itemOut('mekanismelements:pellet_neutron_source', 1)] })

	// 钇：氟化物粉 + 重水 + 锶 → 氧化钙粉 + 钇化学品
	reg('mek_yttrium', 100,
		{ item: [itemTag('c:dusts/fluorite', 1)],
		  fluid: [fluidTag('c:heavy_water', 10)],
		  mek_chemical: [chem('mekanismelements:strontium', 100)] },
		{ item: [itemOut('mekanismelements:dust_calcium_oxide', 1)],
		  mek_chemical: [chemOut('mekanismelements:yttrium', 100)] })

	// ─────────────── ③ MekanismExtras ───────────────
	// 富集热核燃料：富集辐光 + 岩浆 + 熔融热核化学品
	reg('mek_enriched_thermonuclear', 60,
		{ item: [itemTag('mekanism_extras:enriched/radiance', 1)],
		  fluid: [fluidTag('minecraft:lava', 120)],
		  mek_chemical: [chem('mekanism_extras:molten_thermonuclear', 120)] },
		{ item: [itemOut('mekanism_extras:enriched_thermonuclear', 1)] })

	// 熔融热核：netherite 锭 + 岩浆 + 过热钠 → 熔融热核化学品
	reg('mek_molten_thermonuclear', 900,
		{ item: [itemTag('c:ingots/netherite', 1)],
		  fluid: [fluidTag('minecraft:lava', 500)],
		  mek_chemical: [chem('mekanism:superheated_sodium', 500)] },
		{ mek_chemical: [chemOut('mekanism_extras:molten_thermonuclear', 240)] })

	// 锕系铀燃料：锇粉 + 氟化锕系铀燃料 + 锇化学品 → 锇碎片 + 产物化学品
	reg('mek_naquadah_uranium_fuel', 60,
		{ item: [itemTag('c:dusts/osmium', 1)],
		  fluid: [fluid('mekanism_extras:fluorinated_naquadah_uranium_fuel', 200)],
		  mek_chemical: [chem('mekanism:osmium', 200)] },
		{ item: [itemOut('mekanism:shard_osmium', 1)],
		  mek_chemical: [chemOut('mekanism_extras:naquadah_uranium_fuel', 200)] })

	// ─────────────── ④ KubeJS 动态 ───────────────
	// 硅粉：砂 + 熔融二氧化硅 + 氢 → 硅粉 + 水蒸汽
	reg('kubejs_silicon_from_molten_silica', 200,
		{ item: [itemTag('minecraft:sand', 1)],
		  fluid: [fluid('kubejs:molten_silica', 250)],
		  mek_chemical: [chem('mekanism:hydrogen', 200)] },
		{ item: [itemOut('kubejs:silicon_dust', 1)],
		  mek_chemical: [chemOut('mekanism:water_vapor', 200)] })

	// 光刻胶：红石粉 + 环氧树脂 + 乙烯 → 光刻胶×2
	reg('kubejs_photoresist', 200,
		{ item: [itemTag('c:dusts/redstone', 1)],
		  fluid: [fluid('kubejs:epoxy_resin', 125)],
		  mek_chemical: [chem('mekanism:ethene', 100)] },
		{ item: [itemOut('kubejs:photoresist', 2)] })
})
