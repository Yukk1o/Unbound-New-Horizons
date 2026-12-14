// ============================================================
// 覆盖 AE2 ME P2P 通道（ae2:me_p2p_tunnel）配方
// 2026-12-06 用户指令：
//   ① 工程处理器(ae2:engineering_processor) → 高级电路芯片(ltxi:t2_circuit)
//   ② 3 个铁锭(c:ingots/iron) → 现代复合材料板(kubejs:composite_alloy_plate) ×3
//   ③ 配方改为 电路芯片装配机（LTX，ltxi:assembling）装配
//   荧石(ae2:all_fluix ×3) 用户未要求改，保留原样。
// 原配方从 AE2 jar data/ae2/recipe/network/parts/tunnels_me.json 逐字提取：
//   工作台 pattern " a /aba/ccc"，a=铁锭 b=工程处理器 c=all_fluix。
// 删原工作台配方 + 同产物注册到 ltxi:assembling。/reload 生效，不改 jar。
// ⚠ 文件名 z 前缀：确保在本脚本执行前 basic_assembler 的 remove({type:ltxi:assembling})
//   已跑完，避免本条被那条整类型删除清掉。
// ============================================================

ServerEvents.recipes(event => {
	// ------------------------------------------------------------
	// 精英电路芯片自动装配机复制函数（与 basic_assembler 脚本顶部完全同版）
	//   ⚠ KubeJS 禁止 server 脚本给 global 赋值，所以用本文件局部函数。
	// ------------------------------------------------------------
	function eliteAuto(autoEvent, src, srcId) {
		if (src == null || src.type !== 'ltxi:assembling') {
			console.error('[精英自动装配机桥] 非法源配方（type 必须是 ltxi:assembling）: ' + srcId)
			return
		}
		var result = src.item_results && src.item_results[0]
		if (result == null || result.id == null) {
			console.error('[精英自动装配机桥] 源配方没有单个物品产物: ' + srcId)
			return
		}
		var autoIngredients = []
		var srcIngs = src.ingredients || []
		srcIngs.forEach(function (ing) {
			var copy = { count: ing.count || 1 }
			if (ing.item) copy.item = ing.item
			if (ing.tag) copy.tag = ing.tag
			autoIngredients.push(copy)
		})
		var autoFluids = src.fluid_ingredients || []
		var kinds = autoIngredients.length
		var totalCount = 0
		autoIngredients.forEach(function (ing) { totalCount += ing.count || 1 })
		var fluidMb = 0
		autoFluids.forEach(function (f) { fluidMb += f.amount || 0 })
		var factor = 1 + 0.08 * (kinds - 1) + 0.02 * (totalCount - kinds) + 0.15 * autoFluids.length
		var ticks = src.craft_time || 200
		var energy = Math.round(548 * ticks * factor + fluidMb * 200)
		var targetId = 'kubejs:fabricating/elite_auto/' + String(srcId).replace('ltxi:assembling/', '')
		autoEvent.custom({
			type: 'ltxi:fabricating',
			group: 'elite_chip_auto',
			energy_required: energy,
			ingredients: autoIngredients,
			result: { count: result.count || 1, id: result.id }
		}).id(targetId)
	}

	// 删 jar 原生工作台配方
	event.remove({ id: 'ae2:network/parts/tunnels_me' })

	// 改为 LTX 电路芯片装配机装配（材料槽位够即可，原数量 3/1/3）
	var srcJson = {
		type: 'ltxi:assembling',
		craft_time: 300,
		ingredients: [
			{ item: 'kubejs:composite_alloy_plate', count: 3 },
			{ tag: 'c:circuits/mv', count: 1 },
			{ tag: 'ae2:all_fluix', count: 3 }
		],
		item_results: [{ count: 1, id: 'ae2:me_p2p_tunnel' }]
	}
	var srcId = 'ltxi:assembling/ae2_me_p2p_tunnel'
	event.custom(srcJson).id(srcId)
	// 2026-12-11 23:28 补漏：同步复制一份到精英电路芯片自动装配机
	eliteAuto(event, srcJson, srcId)
	console.info('[AE2] ME P2P通道：工程处理器→高级电路芯片，铁锭×3→现代复合材料板×3，改LTX装配机装配')
})
