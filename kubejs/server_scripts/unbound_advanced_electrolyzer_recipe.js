// ============================================================
// 高级电解分离器 · 配方表（server，/reload 生效）  2026-12-12
//
//   配方类型：new_horizoncore:advanced_electrolyzer
//   统一功率：352 FE/t（高级档）
//   工时：2026-12-12 起统一缩短 15%（原时长 × 0.85，向下取整到 tick）
//
//   收录范围（共 13 条，泥巴拆分 / 染料提取不要）：
//     ① MEK 电解分离器 4 条
//        - brine / water（Mekanism 主包）
//        - potassium_chloride（MekanismElements）
//        - heavy_water（MekanismGenerators，原 energy_multiplier=2 → 工时加倍）
//     ② LTX 电解离心机原包 8 条中保留 3 条
//        - water_electrolyzing / chorus_fruit_extraction / gloom_shroom_extraction
//        - 排除 split_mud + electric_chartreuse/ltx_lime/neuro_blue/viridic_green 四条染料
//     ③ KubeJS 动态加入的 LTX 电解 6 条
//        - 钛线 5 条（除杂 / 钠还原 / 钠回收 / 铁渣回收 / 杂渣回收）
//        - 锰线 1 条（净化锰液 → 电解锰片）
//   注：水冰直电解三条是显式撤除记录，不属于有效配方，不复制。
// ============================================================
ServerEvents.recipes(event => {
	var TYPE = 'new_horizoncore:advanced_electrolyzer'
	var PREFIX = 'kubejs:advanced_electrolyzer/'
	var ENERGY = [{ content: 352, perTick: true }]

	function item(id, count) { return { content: { item: id, count: count } } }
	function itemTag(tag, count) { return { content: { tag: tag, count: count } } }
	function fluid(id, amount) { return { content: { fluid: id, amount: amount } } }
	function fluidTag(tag, amount) { return { content: { tag: tag, amount: amount } } }
	function chem(id, amount) { return { content: { chemical: id, amount: amount } } }

	function itemOut(id, count, chance) {
		var o = { content: { item: id, count: count } }
		if (chance != null) o.chance = chance
		return o
	}
	function fluidOut(id, amount) { return { content: { fluid: id, amount: amount } } }
	function chemOut(id, amount) { return { content: { chemical: id, amount: amount } } }

	// 第 5 参 priority 可选（2026-12-16）：MBD2 按 priority 升序取首个匹配，数字越小越优先。
	function reg(id, duration, inputs, outputs, priority) {
		inputs.forge_energy = ENERGY
		event.custom({
			type: TYPE,
			priority: priority == null ? 0 : priority,
			duration: duration,
			inputs: inputs,
			outputs: outputs
		}).id(PREFIX + id)
	}

	// ── ① MEK 电解分离器 ────────────────────────────────────────────────
	// 盐水 → 钠 + 氯
	reg('mek_brine', 102,
		{ fluid: [fluidTag('c:brine', 10)] },
		{ mek_chemical: [chemOut('mekanism:sodium', 1), chemOut('mekanism:chlorine', 1)] })

	// 水 → 氢 + 氧
	reg('mek_water', 102,
		{ fluid: [fluidTag('minecraft:water', 2)] },
		{ mek_chemical: [chemOut('mekanism:hydrogen', 2), chemOut('mekanism:oxygen', 1)] })

	// 氯化钾溶液 → 氢氧化钾 + 氯（MekanismElements）
	reg('mek_potassium_chloride', 102,
		{ fluid: [fluid('mekanismelements:potassium_chloride', 2)] },
		{ mek_chemical: [chemOut('mekanismelements:potassium_hydroxide', 2), chemOut('mekanism:chlorine', 1)] })

	// 重水 → 氘 + 氧（Generators，原 2 倍能耗 → 工时 204t）
	reg('mek_heavy_water', 204,
		{ fluid: [fluidTag('c:heavy_water', 2)] },
		{ mek_chemical: [chemOut('mekanismgenerators:deuterium', 2), chemOut('mekanism:oxygen', 1)] })

	// ── ② LTX 原包电解离心（仅非泥巴 / 非染料）───────────────────────────
	// 水电解：LTX 氢氧流体版本
	//   2026-12-16 防串方（CL #25）：与 MEK「水2→化学品」部分重叠。
	//   LTX 需水 1000（用量更高、产流体氢氧），给 priority=-1 优先命中：
	//     投 ≥1000 水 → LTX 流体版；投少量水 → MEK 化学品版。
	reg('ltx_water_electrolyzing', 255,
		{ fluid: [fluid('minecraft:water', 1000)] },
		{ fluid: [fluidOut('ltxi:hydrogen', 1000), fluidOut('ltxi:oxygen', 500)] }, -1)

	//  chorus 果提取
	reg('ltx_chorus_fruit_extraction', 255,
		{ item: [item('minecraft:chorus_fruit', 2)], fluid: [fluid('ltxi:viridic_acid', 250)] },
		{ item: [itemOut('ltxi:chorus_chemical', 1)] })

	// 幽光菌提取（5% 副产 neuro_chemical）
	reg('ltx_gloom_shroom_extraction', 340,
		{ item: [item('ltxi:gloom_shroom', 1)], fluid: [fluid('ltxi:viridic_acid', 2000)] },
		{ item: [itemOut('ltxi:sculk_chemical', 1), itemOut('ltxi:neuro_chemical', 1, 0.05)] })

	// ── ③ KubeJS 动态加入的 LTX 电解（钛线 5 + 锰线 1）──────────────────
	// 钛线② 除杂：TiCl4 800 → TiCl4 600 + 杂质渣
	reg('ti_purification', 170,
		{ fluid: [fluid('kubejs:titanium_tetrachloride', 800)] },
		{ fluid: [fluidOut('kubejs:titanium_tetrachloride', 600)],
		  item: [itemOut('kubejs:impurity_slag', 1)] })

	// 钛线④ 钠热还原：金红石×2 + 液态钠 2000 → 海绵钛×2 + 氧化钠渣
	reg('ti_reduction', 340,
		{ item: [item('kubejs:rutile', 2)], fluid: [fluid('mekanism:sodium', 2000)] },
		{ item: [itemOut('kubejs:sponge_titanium', 2), itemOut('kubejs:sodium_oxide_slag', 1)] })

	// 钛线⑤ 钠回收：氧化钠渣 → 液态钠 1600
	reg('ti_sodium_recovery', 255,
		{ item: [item('kubejs:sodium_oxide_slag', 1)] },
		{ fluid: [fluidOut('mekanism:sodium', 1600)] })

	// 钛线⑦ 氯化铁渣回收：氯化铁渣×2 → 铁粒×2 + 杂质渣
	reg('ti_iron_slag_recovery', 204,
		{ item: [item('kubejs:iron_chloride_slag', 2)] },
		{ item: [itemOut('minecraft:iron_nugget', 2), itemOut('kubejs:impurity_slag', 1)] })

	// 钛线⑧ 杂质渣回收：杂质渣×3 → 钛铁矿粉
	reg('ti_impurity_recovery', 255,
		{ item: [item('kubejs:impurity_slag', 3)] },
		{ item: [itemOut('kubejs:ilmenite_dust', 1)] })

	// 锰线⑤ 电解：净化锰液 1000 → 电解锰片
	reg('mn_electrolysis', 340,
		{ fluid: [fluid('kubejs:purified_manganese_solution', 1000)] },
		{ item: [itemOut('kubejs:manganese_flake', 1)] })

	console.info('[高级电解分离器] 13 条配方已注册：MEK 4 + LTX原包 3 + KubeJS 6（352 FE/t）')
})
