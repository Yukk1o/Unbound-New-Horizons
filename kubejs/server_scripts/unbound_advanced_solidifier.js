// ============================================================
// 高级流体固化机 · 配方镜像（server，/reload 生效）  2026-12-11
//
//   输入/产出/功耗（120 FE/t）与基础流体固化机一致，模具 chance=0 不消耗。
//   2026-12-13 用户定稿：高级固化机【全部配方工时 ×0.85】（向上取整），
//     并补 3 条剪线钳握把（电木/橡胶/PTFE；木把走工作台不加）。
//
//   ⚠ 同步纪律：unbound jar 侧 RECIPES 若增删，这里必须同步（硬编码镜像，
//     与 zz_unbound_chem_infuser_to_mmcr.js 的 MIRROR 表同规矩）。
//   ⚠ MBD2 Content：物品 {"item"|"tag", count}；流体 {"fluid", amount}；
//     化学品 {"chemical", amount}；能量裸整数 + perTick；模具条目 chance=0。
// ============================================================
ServerEvents.recipes(event => {

	var solidify = function (id, kind, source, mold, output, count, amount, ticks, energy) {
		var inputs = {}
		if (mold) {
			inputs.item = [{ content: { item: mold, count: 1 }, chance: 0.0 }]
		}
		if (kind === 'chemical') {
			inputs.mek_chemical = [{ content: { chemical: source, amount: amount } }]
		} else {
			inputs.fluid = [{ content: { fluid: source, amount: amount } }]
		}
		inputs.forge_energy = [{ content: energy, perTick: true }]
		// 高级固化机工时统一 ×0.85（2026-12-13 用户定稿），至少 1 tick
		var advTicks = Math.max(1, Math.round(ticks * 0.85))
		event.custom({
			type: 'new_horizoncore:advanced_fluid_solidifying',
			priority: 0,
			duration: advTicks,
			inputs: inputs,
			outputs: { item: [{ content: { item: output, count: count } }] }
		}).id('kubejs:advanced_solidifier/' + id)
	}

	// ① 四氟乙烯条：化学品 TFE 100 + 条模具 → ×1（100t / 120 FE/t）
	solidify('tfe_rod', 'chemical', 'unbound:tetrafluoroethylene', 'kubejs:rod_mold',
		'kubejs:tetrafluoroethylene_rod', 1, 100, 100, 120)
	// ①b 聚四氟乙烯片（2026-12-12 用户定案）：化学品 TFE 200（=条2倍）+ IE板模具 → ×1（200t / 120 FE/t）
	//     模具走 immersiveengineering:mold_plate，chance=0 不消耗
	solidify('tfe_sheet', 'chemical', 'unbound:tetrafluoroethylene', 'immersiveengineering:mold_plate',
		'kubejs:tetrafluoroethylene_sheet', 1, 200, 200, 120)
	// ② 尼龙 6：熔融尼龙 200（无模具）→ ×1（120t）
	solidify('nylon_6', 'fluid', 'kubejs:molten_nylon', '',
		'kubejs:nylon_6', 1, 200, 120, 120)
	// ③ 光学玻璃：熔融光学玻璃 250（无模具）→ ×1（160t）
	solidify('optical_glass', 'fluid', 'kubejs:molten_optical_glass', '',
		'unbound:optical_glass', 1, 250, 160, 120)
	// ④ 电木板：熔融电木 250 + 板模具 → ×1（120t）
	solidify('bakelite_sheet', 'fluid', 'kubejs:molten_bakelite', 'immersiveengineering:mold_plate',
		'kubejs:bakelite_sheet', 1, 250, 120, 120)
	// ⑤ 聚乙烯板：熔融聚乙烯 500 + 板模具 → ×1（120t）
	solidify('polyethylene_sheet', 'fluid', 'kubejs:molten_polyethylene', 'immersiveengineering:mold_plate',
		'kubejs:polyethylene_sheet', 1, 500, 120, 120)
	// ⑥ 橡胶板：液态橡胶 250 + 板模具 → ×1（120t）
	solidify('rubber_sheet', 'fluid', 'kubejs:liquid_rubber', 'immersiveengineering:mold_plate',
		'kubejs:rubber_sheet', 1, 250, 120, 120)

	// ── 剪线钳握把（2026-12-13 用户定稿）：熔体/化学品 + 专用握把模具 → 握把 ──
	//   与基础固化机 Java 侧 RECIPES 的 3 条握把配方对应；木把走工作台（无熔体）不加。
	//   工时已由 solidify() 统一 ×0.85：电木/橡胶把 120→102t，PTFE 把 100→85t。
	solidify('grip_bakelite', 'fluid', 'kubejs:molten_bakelite', 'kubejs:cutter_grip_mold',
		'new_horizoncore:grip_bakelite', 1, 250, 120, 120)
	solidify('grip_rubber', 'fluid', 'kubejs:liquid_rubber', 'kubejs:cutter_grip_mold',
		'new_horizoncore:grip_rubber', 1, 250, 120, 120)
	solidify('grip_ptfe', 'chemical', 'unbound:tetrafluoroethylene', 'kubejs:cutter_grip_mold',
		'new_horizoncore:grip_ptfe', 1, 100, 100, 120)

	// ⑦ 瓶装焊锡（2026-12-12 用户定案）：玻璃瓶×1(真实消耗) + 液态焊锡40mB → ×8（1瓶=10mB）
	//   ⚠ 玻璃瓶必须消耗，所以不能走 solidify() 的 mold 参数（那是 chance=0 不返还）。
	//     这里单独 custom：item 走普通 content（无 chance），流体 40mB，120 FE/t；工时 ×0.85 → 102t。
	event.custom({
		type: 'new_horizoncore:advanced_fluid_solidifying',
		priority: 0,
		duration: 102,
		inputs: {
			item: [{ content: { item: 'minecraft:glass_bottle', count: 1 } }],
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 40 } }],
			forge_energy: [{ content: 120, perTick: true }]
		},
		outputs: { item: [{ content: { item: 'kubejs:solder_bottle', count: 8 } }] }
	}).id('kubejs:advanced_solidifier/solder_bottle')

	// 熔融末影珍珠 → 末影珍珠 ×3（2026-12-13：原液态末影配方迁移至 modernfoundry:molten_ender；无模具）
	//   1000mB → 3 颗，120t × 0.85 = 102t；同步 jar 侧 RECIPES
	solidify('molten_ender_pearl', 'fluid', 'modernfoundry:molten_ender', '',
		'minecraft:ender_pearl', 3, 1000, 120, 120)

	console.info('[高级流体固化机] 全部配方工时×0.85：镜像 6 条 + 剪线钳握把 3 条（电木/橡胶/PTFE）+ 瓶装焊锡 1 条 + 熔融末影珍珠→末影珍珠 1 条')
})
