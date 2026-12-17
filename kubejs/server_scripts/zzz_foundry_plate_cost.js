// ============================================================
// 匠魂熔炉·板模具浇筑抬价（2026-12-16 用户定稿）
//
// 问题：匠魂自带「板铸模浇筑」是 90mB 熔体 → 1 金属板，而 1 锭正好熔 90mB，
//       等于 1 锭 1:1 出板，是条逃课路线（比 IE 冲压机/辊压还省）。
// 处理：把所有 result = c:plates/* 的 modernfoundry:casting_table 配方
//       的 fluid.amount 从 90 抬到 180（= 2 锭 → 1 板）。金铸模/砂铸模都改。
//       casting_table 类型只有 plate 浇筑是 90mB，齿轮是 360mB、宝石 400mB，
//       只挑 amount==90 且 result 是 c:plates/* 的，不会误伤其它。
//
// ⚠ zzz 前缀：必须在匠魂配方加载后才 forEachRecipe 看得到。
// ⚠ 先收集后重建：遍历中不要直接改配方表。
// ⚠ 必须显式写 "id" 字段：modernfoundry 的配方走 HILT 的 LoadableRecipeSerializer，
//   它的 codec 路径用 buildContext(null) 构造空上下文，ContextKey.ID 只能从配方
//   JSON 里的 "id" 字段回退读取。event.custom().id() 不会注入这个字段，缺了就抛
//   "Unable to fetch id from context" 使整条配方注册失败（原版配方由 NeoForge
//   从文件路径注入 id，所以正常）。
// ⚠ 不复制 neoforge:conditions：其中的 hilt:tag_filled 在重建配方里非必需。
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

	var targets = []
	event.forEachRecipe({ type: 'modernfoundry:casting_table' }, function (r) {
		var j = r.json
		var res = fld(j, 'result')
		var fluid = fld(j, 'fluid')
		if (res == null || fluid == null) return
		// result 是 {"tag":"c:plates/xxx"} 才算板
		var tag = fld(res, 'tag')
		if (tag == null || clean(tag).indexOf('c:plates/') !== 0) return
		// 只改 90mB（1 锭当量）的；齿轮 360 / 宝石 400 不动
		var amount = fld(fluid, 'amount')
		if (amount == null || Number(amount) !== 90) return
		targets.push({
			id: String(r.getId()),
			cast: fld(j, 'cast'),
			cast_consumed: fld(j, 'cast_consumed'),
			cooling_time: fld(j, 'cooling_time'),
			fluid_tag: fld(fluid, 'tag'),
			result_tag: clean(tag)
		})
	})

	targets.forEach(function (t) {
		event.remove({ id: t.id })
		var newId = 'kubejs:foundry_plate_cost/' + t.id.replace(/[^a-z0-9]/gi, '_')
		var obj = {
			// HILT LoadableRecipeSerializer 的 codec 路径传 null 上下文，
			// ContextKey.ID 只能从 JSON 的 "id" 字段回退读取 —— 必须显式写。
			id: newId,
			type: 'modernfoundry:casting_table',
			cast: t.cast,
			fluid: { amount: 180, tag: t.fluid_tag },
			result: { tag: t.result_tag }
		}
		if (t.cast_consumed != null) obj.cast_consumed = t.cast_consumed
		if (t.cooling_time != null) obj.cooling_time = t.cooling_time
		// 不复制 neoforge:conditions：见文件头说明，重建配方无需 tag_filled 守卫
		event.custom(obj).id(newId)
	})
	console.info('[匠魂·板浇筑抬价] 已把 ' + targets.length + ' 条板铸造配方从 90mB 抬到 180mB（2 锭 → 1 板）')
})
