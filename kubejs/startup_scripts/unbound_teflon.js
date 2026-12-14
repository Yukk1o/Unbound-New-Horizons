// ============================================================
// 四氟乙烯（TFE）材料 —— KubeJS 侧（2026-12-04 用户需求）
//
//   · 化学品本体 unbound:tetrafluoroethylene 由 jar 侧 ModChemicals 注册
//     （Mekanism 的 Chemical 注册表 KubeJS 写不进去，必须走 Java）
//   · 本文件只注册它的固化产物「四氟乙烯条」：黑色的 PTFE 棒
//     （2026-12-04 用户要求：四氟乙烯固体一律黑色，碳填充 PTFE 观感）
//   · 配方：化学灌注机 乙烯+氢氟酸 → 四氟乙烯；化学结晶器 四氟乙烯 → 四氟乙烯条
//     （见 server_scripts/unbound_teflon.js）
//
//   ⚠ 物品注册属 startup：改这里必须完整退出游戏重启，/reload 无效
// ============================================================
StartupEvents.registry('block', event => {
	// 黑色 PTFE 结构方块（光滑质感；Fusion CTM 连接纹理见 unboundmm 资源）
	event.create('tetrafluoroethylene_block')
		.texture('kubejs:block/tetrafluoroethylene_block')
		.hardness(5).resistance(8)
})

StartupEvents.registry('item', event => {
	event.create('tetrafluoroethylene_rod')
		.texture('kubejs:item/tetrafluoroethylene_rod')
		.maxStackSize(64)

	// 聚四氟乙烯片（2026-12-12）：高级流体固化机 + IE板模具，化学品200mB（条100mB的2倍）
	event.create('tetrafluoroethylene_sheet')
		.texture('kubejs:item/tetrafluoroethylene_sheet')
		.maxStackSize(64)

	console.info('[四氟乙烯] 注册：tetrafluoroethylene_block + tetrafluoroethylene_rod + tetrafluoroethylene_sheet')
})
