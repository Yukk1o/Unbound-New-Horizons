// ============================================================
// 高强度导热合金（2026-12-10 用户要求）
//
//   kubejs:hs_thermal_alloy_ingot   高强度导热合金锭
//
//   定位：铜基高导热结构材料 —— 与「高强度吸热合金」成对：
//     吸热合金（银基，银白）负责【吸热面】
//     导热合金（铜基，铜金）负责【把热导走 / 均温板 / 加热体外壳】
//   用途：CSP 吸热器、焦化机外隔热内置加热器。
//
//   配方：HTR（高温加工反应炉），与钛同等级 —— 1200t / 120 FE/t
//        见 data/unboundmm/recipe/htr_hs_thermal_alloy.json
//   贴图：preview/_gen_hs_thermal_alloy.py（航天复合合金锭改铜金色相）
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('hs_thermal_alloy_ingot')
		.texture('kubejs:item/hs_thermal_alloy_ingot')
		.maxStackSize(64)

	console.info('[高强度导热合金] 注册 锭（铜基 / 银铝镍辅料）')
})
