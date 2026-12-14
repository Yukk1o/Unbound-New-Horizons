// ============================================================
// 四氟乙烯（TFE）MEK 化学反应链 —— 2026-12-04 用户定案
//
//   用户要求：新流体材料「四氟乙烯」只能走 Mekanism 化学链获得；
//            配套新物品「四氟乙烯条」，由四氟乙烯固化得到。
//   （2026-12-05 变更：原先"不许进 MMCR 化学反应釜"的限制取消，
//     化学反应釜现在同样能吃这两条灌注配方 —— 见 zz_ 复制脚本的 MIRROR 表）
//
//   链路（两步 MEK + 一步自制机器）：
//     ① 化学溶解室：萤石粉 + 硫酸 → 氢氟酸          （Mekanism 原生配方，未改）
//     ①b 化学氧化室：萤石粉 → 氟气                    （本文件②，新增化学品 unbound:fluorine）
//     ①c 化学灌注机：氢气 + 氟气 → 氢氟酸×2            （本文件③，氢氟酸第二条获取路线）
//     ①d 旋转冷凝器：氟气 ↔ 液态氟                    （本文件④，化学品/流体互通）
//     ①e 旋转冷凝器：四氟乙烯 ↔ 液态四氟乙烯          （本文件④b，化学品/流体互通）
//     ② 化学灌注机：乙烯 + 氢氟酸×4 → 四氟乙烯        （本文件①）
//     ③ 流体固化机：四氟乙烯 100mB + 条模具 → 四氟乙烯条
//        （2026-12-04 用户定案：从 MEK 化学结晶器迁到流体固化机，
//          配方在 jar 侧 FluidSolidifierBlockEntity.RECIPES）
//
//   化学计量参照工业路线：C2H4 + 4HF → C2F4 + 4H2（理想化，副产氢不计）
//   所以每 1mB 四氟乙烯要吃掉 4mB 氢氟酸，氢氟酸又来自萤石+硫酸，
//   整体是"萤石 → 氟化工"的收口，避免变成廉价的乙烯直出。
//
//   ⚠ 化学品 id 由 jar 侧 ModChemicals 注册为 unbound:tetrafluoroethylene
//   ⚠ 物品 kubejs:tetrafluoroethylene_rod 见 startup_scripts/unbound_teflon.js
// ============================================================
// ⚠ 2026-12-05：本文件的两条化学灌注配方（四氟乙烯 / 氢氟酸）
//   在 zz_unbound_chem_infuser_to_mmcr.js 里另有一份"硬编码镜像"，
//   负责把它们也注册进 MMCR 化学反应釜。
//   原因：forEachRecipe 只扫得到本次 reload 已加载的 jar 配方，
//   同一 reload 内本脚本 event.custom 出来的配方它看不见；
//   而 KubeJS 的 global 在 server 脚本里只读（赋值会报
//   "'global' cannot be assigned to"），没法用跨脚本登记表。
//   → 改这里的输入/输出量或产物时，务必同步改那边 MIRROR 表。
// ============================================================
ServerEvents.recipes(event => {
	const TFE = 'unbound:tetrafluoroethylene'

	// ① 化学灌注机：乙烯 + 氢氟酸 → 四氟乙烯
	event.custom({
		type: 'mekanism:chemical_infusing',
		left_input: { amount: 1, chemical: 'mekanism:ethene' },
		right_input: { amount: 4, chemical: 'mekanism:hydrofluoric_acid' },
		output: { amount: 1, id: TFE }
	}).id('unbound:mek/chemical_infusing/tetrafluoroethylene')

	// ② 化学氧化室：萤石粉 → 氟气（新增化学品 unbound:fluorine，见 jar 侧 ModChemicals）
	//    给化学灌注器提供含氟原料，避免只能用溶解室出氢氟酸。
	event.custom({
		type: 'mekanism:oxidizing',
		input: { count: 1, tag: 'c:dusts/fluorite' },
		output: { amount: 100, id: 'unbound:fluorine' }
	}).id('unbound:mek/oxidizing/fluorine')

	// ③ 化学灌注机：氢气 + 氟气 → 氢氟酸 ×2（H2 + F2 → 2HF）
	//    同样有一份硬编码镜像在 zz_unbound_chem_infuser_to_mmcr.js 的 MIRROR 表里。
	event.custom({
		type: 'mekanism:chemical_infusing',
		left_input: { amount: 1, chemical: 'mekanism:hydrogen' },
		right_input: { amount: 1, chemical: 'unbound:fluorine' },
		output: { amount: 2, id: 'mekanism:hydrofluoric_acid' }
	}).id('unbound:mek/chemical_infusing/hydrofluoric_acid')

	// ④ 旋转冷凝器：氟气 ↔ 液态氟（双向，MEK 双形态互通）
	//    unbound:fluorine（ChemicalStack） ↔ kubejs:liquid_fluorine（FluidStack）
	//    1mB 对 1mB，与 MEK 原生 rotary 配方同规格。
	event.custom({
		type: 'mekanism:rotary',
		chemical_input: { amount: 1, chemical: 'unbound:fluorine' },
		chemical_output: { amount: 1, id: 'unbound:fluorine' },
		fluid_input: { amount: 1, fluid: 'kubejs:liquid_fluorine' },
		fluid_output: { amount: 1, id: 'kubejs:liquid_fluorine' }
	}).id('unbound:mek/rotary/liquid_fluorine')

	// ④b 旋转冷凝器：四氟乙烯 ↔ 液态四氟乙烯（双向，MEK 双形态互通）
	//     unbound:tetrafluoroethylene（ChemicalStack） ↔ kubejs:tetrafluoroethylene（FluidStack）
	//     ⚠ 字段键名与原生一致：fluid_input 用 fluid / chemical_input 用 chemical，
	//       输出侧 fluid_output / chemical_output 用 id。写错则配方加载期静默失效。
	event.custom({
		type: 'mekanism:rotary',
		chemical_input: { amount: 1, chemical: 'unbound:tetrafluoroethylene' },
		chemical_output: { amount: 1, id: 'unbound:tetrafluoroethylene' },
		fluid_input: { amount: 1, fluid: 'kubejs:tetrafluoroethylene' },
		fluid_output: { amount: 1, id: 'kubejs:tetrafluoroethylene' }
	}).id('unbound:mek/rotary/tetrafluoroethylene')

	// ⑤ 固化：四氟乙烯 100mB + 条模具 → 四氟乙烯条
	//    2026-12-04 用户定案：从 MEK 化学结晶器**迁到流体固化机**，
	//    所以这里不再注册 mekanism:crystallizing，配方在 jar 侧
	//    FluidSolidifierBlockEntity 的 RECIPES 表里（按 流体 id + 模具 id 匹配）。
	//    参数：100mB / 100t / 40 FE/t，模具只判定不消耗。

	console.info('[四氟乙烯] 化学灌注机 2 条配方（四氟乙烯 / 氢氟酸）+ 氧化室氟气 1 条 + 旋转冷凝 2 条（氟气↔液态氟、四氟乙烯↔液态四氟乙烯）已注册；固化改走流体固化机（jar 侧配方表）')
})
