// ============================================================
// 极高压线圈 new_horizoncore:extreme_hv_coil · 配方（server，/reload 热更新）
//                       2026-12-14 用户定稿
//
//   两步：
//     ① 石墨电极 kubejs:graphite_electrode →(高级冲压机)→ 石墨烯线 kubejs:graphene_wire
//        —— 无模具，1 电极 → 1 线；200t / 320 FE·t（高级冲压标准）
//     ② 石墨烯线×4 + 铝线×4 + 718合金板×1 + 四氟乙烯 30mB
//        →(高级装配机)→ 极高压线圈×1；600t / 320 FE·t（30 秒）
//   ⚠ 四氟乙烯是【MEK 化学品】unbound:tetrafluoroethylene，走 inputs.mek_chemical，
//     不是流体 kubejs:tetrafluoroethylene（那是转盘转换产物，写进 fluid 槽配方不成立）。
//
//   ⚠ 极高压线圈此前无任何配方（全包扫描确认），本脚本是唯一来源。
//   ⚠ 石墨烯线是 startup 新物品（kubejs:graphene_wire），注册在
//     startup_scripts/unbound_hop_graphite.js，挂材料页；需【完整重启】后存在。
//     物品到位后本 server 脚本 /reload 生效。
//   ⚠ 铝线 = immersiveengineering:wire_aluminum（本包 IE 线材，sudo 见 uhv_coil 配方）。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var GRAPHENE = 'kubejs:graphene_wire'
	var ELECTRODE = 'kubejs:graphite_electrode'
	var ALU_WIRE = 'immersiveengineering:wire_aluminum'
	var PLATE718 = 'kubejs:alloy_718_plate'
	var TEFON = 'unbound:tetrafluoroethylene'   // 四氟乙烯（MEK 化学品）
	var COIL = 'new_horizoncore:extreme_hv_coil'

	// ---------- ① 石墨电极 → 石墨烯线（高级冲压机，无模具）----------
	event.remove({ output: GRAPHENE, type: 'new_horizoncore:advanced_pressing' })
	event.custom({
		type: 'new_horizoncore:advanced_pressing',
		priority: 0,
		duration: 200,
		inputs: {
			item: [{ content: { item: ELECTRODE, count: 1 } }],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: GRAPHENE, count: 1 } }]
		}
	}).id('kubejs:graphene_wire/advanced_press')

	// ---------- ② 极高压线圈（高级装配机）----------
	event.remove({ output: COIL })
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: GRAPHENE, count: 4 } },
				{ content: { item: ALU_WIRE, count: 4 } },
				{ content: { item: PLATE718, count: 1 } }
			],
			mek_chemical: [{ content: { chemical: TEFON, amount: 30 } }],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: COIL, count: 1 } }]
		}
	}).id('unbound:advanced_assembling/extreme_hv_coil')

	console.info('[极高压线圈] 高级冲压：石墨电极→石墨烯线(200t)；高级装配：石墨烯线×4+铝线×4+718板×1+四氟乙烯30mB→极高压线圈(600t/320FE·t)')
})
