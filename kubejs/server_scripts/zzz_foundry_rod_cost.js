// ============================================================
// 匠魂熔炉·棒模具浇筑抬价 + 删除 IE 工作台钢棒（2026-12-16 用户定稿）
//
// 1) 棒浇筑：modernfoundry 原生 45mB（= 0.5 锭）→ 1 根棒，是逃课路线。
//    抬到 270mB（= 3 锭 → 1 棒）。覆盖铝/铁/钢 × 金模/砂模共 6 条。
// 2) 删除 IE 工作台合成钢棒 immersiveengineering:crafting/stick_steel
//    （2 钢锭 → 4 钢棒）。钢棒仍可从基础机器 / 冲压机镜像 / 匠魂浇筑获取，
//    不会断链，只是堵掉工作台这条最便宜的路。
//
// ⚠ zzz 前缀：必须在匠魂配方加载后才 forEachRecipe 看得到。
// ⚠ 先收集后重建：遍历中不直接改配方表。
// ⚠ 必须显式写 "id" 字段：modernfoundry 走 HILT LoadableRecipeSerializer，
//   codec 路径 buildContext(null) 无 ID，ContextKey.ID 只能从 JSON 的 "id"
//   回退读取；缺了抛 "Unable to fetch id from context" 整条注册失败。
// ⚠ 不复制 neoforge:conditions（hilt:tag_filled 在重建配方里非必需）。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['modernfoundry'] == null) return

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
		var cast = fld(j, 'cast')
		if (res == null || fluid == null || cast == null) return
		// 只认 result = c:rods/* 且 amount=45（棒浇筑原生值）
		var tag = fld(res, 'tag')
		if (tag == null || clean(tag).indexOf('c:rods/') !== 0) return
		var amount = fld(fluid, 'amount')
		if (amount == null || Number(amount) !== 45) return
		var castTag = fld(cast, 'tag')
		if (castTag == null) return
		targets.push({
			id: String(r.getId()),
			cast_tag: clean(castTag),
			fluid_tag: clean(fld(fluid, 'tag')),
			result_tag: clean(tag),
			cast_consumed: fld(j, 'cast_consumed'),
			cooling_time: fld(j, 'cooling_time')
		})
	})

	targets.forEach(function (t) {
		event.remove({ id: t.id })
		var newId = 'kubejs:foundry_rod_cost/' + t.id.replace(/[^a-z0-9]/gi, '_')
		var obj = {
			id: newId,
			type: 'modernfoundry:casting_table',
			cast: { tag: t.cast_tag },
			fluid: { amount: 270, tag: t.fluid_tag },
			result: { tag: t.result_tag }
		}
		if (t.cast_consumed != null) obj.cast_consumed = t.cast_consumed
		if (t.cooling_time != null) obj.cooling_time = t.cooling_time
		event.custom(obj).id(newId)
	})

	// 2) 删除 IE 工作台钢棒（2 钢锭 → 4 钢棒）
	event.remove({ id: 'immersiveengineering:crafting/stick_steel' })

	console.info('[匠魂·棒浇筑抬价] ' + targets.length + ' 条棒铸造 45mB → 270mB（3 锭 → 1 棒）；IE 工作台钢棒已删除')
})
