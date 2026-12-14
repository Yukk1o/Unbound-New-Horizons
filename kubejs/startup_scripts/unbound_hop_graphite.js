// ============================================================
// 高定向热解石墨（HOPG）—— 自建材料（2026-12-10 二轮）
//
//   为什么自建：ROADMAP S2-3 的设计里，石墨电极是「焦炭粉 + 杂酚油 + 杆模具」
//   在电极成型机里压出来的产物。旧实现直接拿 IE 的
//   immersiveengineering:ingot_hop_graphite 当产物 —— 那是 IE 链的东西，
//   本包禁 IE 机器，且它的名字/贴图都不属于本包。改为自建物品：
//     kubejs:hop_graphite_ingot   高定向热解石墨锭（针状石墨 / HOPG）
//
//   来源：new_horizoncore:electrode_press（电极成型机，Java 侧硬编码工艺）
//         8 焦炭粉 + 500mB 杂酚油 + 杆模具 → 1 锭，200t / 1024 FE·t
//   下游：kubejs:coil_mk3 铌基三组元线圈的「唯一发热层」
//
//   ⚠ startup 物品：必须完整重启，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()
// ============================================================
StartupEvents.registry('item', event => {
	// 石墨电极（电极成型机的直接产物；线圈发热层要先二次加工成石墨锭）
	event.create('graphite_electrode')
		.texture('kubejs:item/graphite_electrode')
		.maxStackSize(64)

	// 高定向热解石墨锭（HOPG，线圈发热层）：2 石墨电极 →(高级装配机) 1 锭
	event.create('hop_graphite_ingot')
		.texture('kubejs:item/hop_graphite_ingot')
		.maxStackSize(64)

	// 石墨烯线（2026-12-14 用户定稿）：石墨电极经高级冲压机压出，
	//   4 根 + 铝线×4 + 718合金板×1 + 四氟乙烯30mB →(高级装配机)→ 极高压线圈。
	//   贴图 16px，照搬 gold_wire 线卷画法映射石墨冷灰色阶（gen_graphene_wire.py）。
	event.create('graphene_wire')
		.texture('kubejs:item/graphene_wire')
		.maxStackSize(64)

	console.info('[石墨] 注册 高定向热解石墨锭 / 石墨烯线 kubejs:graphene_wire')
})

// 挂「UNBOUND-新视野：材料」页（统一在此文件集中挂载，2026-12-14 用户要求）
StartupEvents.modifyCreativeTab('new_horizoncore:materials', event => {
	event.add(Item.of('kubejs:graphene_wire'))
	// 718 棒 / 环 / 滚珠也进材料页
	event.add(Item.of('kubejs:alloy_718_rod'))
	event.add(Item.of('kubejs:alloy_718_ring'))
	event.add(Item.of('kubejs:alloy_718_ball'))
})
