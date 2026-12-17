// ============================================================
// 匠魂熔炉·齿轮模具浇筑 + 齿轮模具本身 全面封禁（2026-12-16 用户拍板）
//
// 定稿：齿轮模具浇筑（金/砂齿轮模具 + 熔融金属 → c:gears/*）是逃课路线，
//   连同「齿轮模具本身」的生产配方一并删干净，彻底堵死匠魂炉出齿轮这条线。
//   齿轮获取统一回到 IE / MMCR 冲压机（齿轮模具 + 金属锭）的机器链上。
//
// 删除范围（共 55 条）：
//   1) 48 条齿轮浇筑：modernfoundry:casting_table 且 result.tag = c:gears/*
//      （24 种齿轮 × 金铸模/砂铸模 = 48；铜齿轮 2 条已在 recipes.js 删，这里幂等覆盖）
//   2) 7 条齿轮模具生产：
//      modernfoundry:gear_cast       金齿轮模具（用 c:gears 齿轮 + 熔融金复制）
//      modernfoundry:gear_sand_cast  砂齿轮模具（builder_block / builder_cast / molding）
//      modernfoundry:gear_red_sand_cast 红砂齿轮模具（同上三件套）
//
// ⚠ zzz 前缀：必须在匠魂配方加载后才 forEachRecipe 看得到。
// ⚠ 先收集后删除：遍历中不要直接改配方表。
// ⚠ /kubejs reload 热更新即可。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['modernfoundry'] == null) return

	// 兼容读取：KubeJS 的 JsonWrapper(.get) 与普通 JS 对象都能取
	function fld(obj, key) {
		if (obj == null) return null
		if (typeof obj.get === 'function') return obj.get(key)
		return obj[key]
	}
	function clean(v) { return String(v).replace(/"/g, '').trim() }

	var toRemove = []

	// ---- 1) 齿轮浇筑 + 金齿轮模具复制：全部 casting_table ----
	event.forEachRecipe({ type: 'modernfoundry:casting_table' }, function (r) {
		// result 有两种形态：{"tag":"c:gears/xxx"}（浇筑）与裸字符串
		// "modernfoundry:gear_cast"（金模具复制）。为避免对 primitive 调 .get()
		// 抛异常中断脚本，统一走字符串判断。
		var resStr = clean(fld(r.json, 'result'))
		if (resStr.indexOf('c:gears/') >= 0 || resStr.indexOf('modernfoundry:gear_cast') >= 0) {
			toRemove.push(String(r.getId()))
		}
	})

	// ---- 2) 齿轮模具本身：显式 id 兜底删（砂/红砂 builder + molding）----
	;[
		'modernfoundry:smeltery/casts/gold/gears',
		'modernfoundry:smeltery/casts/sand/builder_block/gears',
		'modernfoundry:smeltery/casts/sand/builder_cast/gears',
		'modernfoundry:smeltery/casts/sand/molding/gears',
		'modernfoundry:smeltery/casts/red_sand/builder_block/gears',
		'modernfoundry:smeltery/casts/red_sand/builder_cast/gears',
		'modernfoundry:smeltery/casts/red_sand/molding/gears'
	].forEach(function (id) {
		if (toRemove.indexOf(id) < 0) toRemove.push(id)
	})

	// 先收集后删除（遍历中不改配方表）
	toRemove.forEach(function (id) { event.remove({ id: id }) })

	console.info('[匠魂·齿轮封禁] 已删除齿轮浇筑 + 齿轮模具生产配方共 ' + toRemove.length + ' 条')
})
