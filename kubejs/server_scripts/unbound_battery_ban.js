// ============================================================
// unbound_battery_ban.js  （2026-11-24 用户要求）
//   删掉 Unbound 原版全部「电池」制造配方：
//     unbound:battery            金粒 + 铜片 + 红石 → 2 节
//     unbound:battery_acid_cell  酸桶版 → 6 节
//     unbound:battery_mk1        电池方块 MK1（hull_plate+wiring+电池+红石块）
//     unbound:battery_mk2/3/4    crafting_transmute 升级链
//   只删配方，不删物品/方块本身；物品仍可用 JEI 查到、结构箱仍会掉电池。
//   ⚠ 未动 unbound:module_battery_pack（火箭「电池组模块」，已由 recipes.js 重写）
//   ⚠ 下游仍吃 unbound:battery 的配方（宇航服加热器/电池、充电台、飞船模块等）会暂时无料可做，
//     等新电池配方落地后自动恢复
//   生效：/reload
// ============================================================

ServerEvents.recipes(event => {
	// 块内一律 var（Rhino 二次执行会重复声明 const）
	var IDS = [
		'unbound:battery',
		'unbound:battery_acid_cell',
		'unbound:battery_mk1',
		'unbound:battery_mk2',
		'unbound:battery_mk3',
		'unbound:battery_mk4'
	]

	IDS.forEach(function (id) {
		event.remove({ id: id })
	})

	console.info('[电池] 已删除 Unbound 原版电池配方 ' + IDS.length + ' 条：battery / battery_acid_cell / battery_mk1~mk4')
})
