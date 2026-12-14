// ============================================================
// UNBOUND 火箭方块配方清理 —— 只删配方，不动方块本身
// 2026-12-13 用户指令（多轮收窄后定稿）：
//
//   【删除】仅火箭方块本身的全部配方：
//     · 火箭舱室：行星际 / 重型 / 深空（登月舱室保留）
//     · 火箭结构件：聚变引擎 / 氦-3储箱 / 居住舱 / 隔热罩 / 助推器
//       （这些登月火箭不使用；登月共用的 燃料箱/仪器舱/整流罩/稳定翼 保留）
//     · 裂隙梭舟：驾驶舱 + 龙骨/丝线卷轴/船体/针首/虚空面板
//     · 下潜钟：穹顶 + 钟裙/钟顶/钟绞盘
//
//   【保留】—— 一律不碰：
//     · 登月火箭全套（含逃逸塔 lunar_tower_cone / lunar_tower_support）
//     · 登月共用的火箭部件 fuel_tank / rocket_hull / nose_cone / rocket_fin
//     · 地面设施 launch_pad / launch_gantry_mk1-4 / charging_gantry_mk1-4
//       （这些是我们改过 JAR / 重制过配方的部分）
//     · 所有自建内容：离子推进器、无人机、维度卡、扳手、剪线钳、HOVERBOARD、
//       固化机握把、装配机/冲压机配方等
//
//   实现方式：逐条按产出 ID 精确 remove，不使用 mod / input 级宽泛删除，
//             因此任何产出不为下列 ID 的配方都不可能受影响。
//   生效方式：/kubejs reload。要恢复只需移除本文件。
// ============================================================

ServerEvents.recipes(event => {
	const REMOVE = [
		// ---- 火箭舱室（登月 lunar_rocket 保留）----
		'unbound:interplanetary_rocket',
		'unbound:heavy_rocket',
		'unbound:deep_space_rocket',

		// ---- 重型 / 深空 / 行星际 专用结构件（登月不使用）----
		'unbound:fusion_engine',
		'unbound:helium_tank',
		'unbound:habitat_module',
		'unbound:heat_shield',
		'unbound:booster',

		// ---- 裂隙梭舟（主方块 + 结构部件）----
		'unbound:rift_shuttle',
		'unbound:void_plating',
		'unbound:shuttle_keel',
		'unbound:thread_reel',
		'unbound:shuttle_hull',
		'unbound:shuttle_prow',

		// ---- 下潜钟（主方块 + 结构部件）----
		'unbound:diving_bell',
		'unbound:bell_skirt',
		'unbound:bell_crown',
		'unbound:bell_winch'
	]

	for (const id of REMOVE) {
		event.remove({ output: id })
	}

	console.info('[火箭配方清理] 已按产出精确移除 ' + REMOVE.length + ' 个火箭方块的全部配方；方块注册/贴图/其它配方均未改动')
})
