// ============================================================
// 光学玻璃 · 化学合成链（2026-12-05 用户委托 · v2 全流体版）
//
//   用户要求：光学玻璃改化学合成；不要紫水晶/黏土这类固体配料，
//   **玻璃熔体这一步的进料全部是流体**，而且化学上要站得住。
//
//   真实钠钙光学玻璃是三元系：SiO₂ 主体 + Na₂O 助熔降粘 + CaO 稳定网络。
//   这里把三种组分都做成熔体，配料段零固体：
//
//     ① 熔沙（已有，unbound_silicon.js）
//          任意沙 ×1 → 熔融二氧化硅 250mB            [MMCR 化学反应釜]
//     ② 助熔剂 / 稳定剂（本文件）
//          泡碱 natron（碳酸钠）×1 → 熔融泡碱 200mB     [化学反应釜 · 851℃ 熔融]
//          方解石 calcite（CaCO₃）×1 → 熔融石灰 200mB   [化学反应釜 · 煅烧分解]
//     ③ 配合料熔制（本文件）
//          熔融二氧化硅 500mB + 熔融泡碱 75mB + 熔融石灰 50mB
//            → 熔融光学玻璃 500mB                    [化学反应釜 · 1400℃ 澄清]
//        配比 500:75:50 ≈ 80:12:8（质量比），正落在钠钙玻璃 73:13:9 的窗口内。
//     ④ 冷却成型（jar 侧流体固化机，配方在 FluidSolidifierBlockEntity.RECIPES）
//          熔融光学玻璃 250mB → 光学玻璃 ×1
//
//   单批产出：500mB 熔体 = 2 块光学玻璃；
//   耗料换算：2 沙 + 0.375 泡碱 + 0.25 方解石（按 200mB/个折算）。
//
//   —— 本轮删除的配方 ——
//     · unbound:glass_blend（玻璃配料）本身及其为输入的一切配方
//     · EIO 合金炉：glass_blend + 石英粉 → 光学玻璃
//     · MMCR 电弧合金炉：同配方 1:1 镜像
//     · 撞击玻璃 impact_glass 研磨 → 光学玻璃 ×2（unbound:crushing /
//       create:crushing / create:milling 三条，2026-12-05 追加删除）
// ============================================================
ServerEvents.recipes(event => {
	// ---------- 删除：玻璃配料本体的配方 ----------
	event.remove({ id: 'unbound:glass_blend' })
	event.remove({ output: 'unbound:glass_blend' })

	// ---------- 删除：以玻璃配料为输入的合金炉配方（双重兜底） ----------
	event.remove({ type: 'enderio:alloy_smelting', output: 'unbound:optical_glass' })
	event.remove({ id: 'kubejs:mmcr_arc/optical_glass' })

	// ---------- 删除：熔炉/高炉烧炼（沿用 recipes.js 旧决议） ----------
	event.remove({ id: 'unbound:optical_glass_from_glass_blend' })
	event.remove({ id: 'unbound:optical_glass_from_glass_blend_from_blasting' })
	event.remove({ id: 'unbound:optical_glass_from_tektite' })
	event.remove({ id: 'unbound:optical_glass_from_tektite_from_blasting' })

	// ---------- 删除：撞击玻璃研磨 → 光学玻璃（三条同源配方） ----------
	// unbound 自带破碎机 / Create 破碎 / Create 研磨，都是 impact_glass → 2 玻璃
	event.remove({ id: 'unbound:crushing/optical_glass_from_impact_glass' })
	event.remove({ id: 'unbound:compat/create/crushing/optical_glass_from_impact_glass' })
	event.remove({ id: 'unbound:compat/create/milling/optical_glass_from_impact_glass' })
	// 兜底：任何以撞击玻璃为输入、产出光学玻璃的破碎/研磨配方一并清掉
	event.remove({ type: 'unbound:crushing', output: 'unbound:optical_glass' })
	event.remove({ type: 'create:crushing', output: 'unbound:optical_glass' })
	event.remove({ type: 'create:milling', output: 'unbound:optical_glass' })
	// EIO SAG Mill：源表 recipes.js 的 _CRUSH_MIGRATE 已删该行，这里再按类型兜底一次
	event.remove({ type: 'enderio:sag_milling', output: 'unbound:optical_glass' })

	// ---------- ② a 助熔剂：泡碱熔融（Na₂CO₃ → 熔体，851℃） ----------
	global.UB_CHEM_REACTOR(event, 160, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:natron_dust' }, count: 1 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:molten_soda', amount: 200 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		]).id('unbound:mmcr/chem_reactor/molten_soda')

	// ---------- ② b 稳定剂：方解石煅烧（CaCO₃ → CaO 熔体 + CO₂ 逸出） ----------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'minecraft:calcite' }, count: 1 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:molten_lime', amount: 200 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		]).id('unbound:mmcr/chem_reactor/molten_lime')

	// ---------- ③ 配合料熔制：三种熔体 → 熔融光学玻璃（进料全流体） ----------
	global.UB_CHEM_REACTOR(event, 400, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:molten_silica' }, amount: 500 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:molten_soda' }, amount: 75 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:molten_lime' }, amount: 50 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:molten_optical_glass', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		]).id('unbound:mmcr/chem_reactor/molten_optical_glass')

	console.info('[光学玻璃] 全流体三元系：硅石熔体500 + 泡碱熔体75 + 石灰熔体50 →(反应釜)→ 玻璃熔体500 →(固化机 250)→ 玻璃×1；玻璃配料/合金炉配方已删')
})
