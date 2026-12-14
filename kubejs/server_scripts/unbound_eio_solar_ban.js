// ============================================================
// EIO 太阳能板封禁 v2（server，/reload 热更新）
// 2026-11-27 用户指定：删除所有 EIO 太阳能板配方
// 2026-11-28 v2：加删前/删后真实清点诊断（v1 只打印循环次数，删没删干净看不出来）
//
// EIO 的太阳能板 = 3 个光伏模块（block）：
//   enderio:energetic_photovoltaic_module   充能光伏模块
//   enderio:pulsating_photovoltaic_module   脉冲光伏模块
//   enderio:vibrant_photovoltaic_module     振动光伏模块
// 原版 11 条配方：
//   · photovoltaic_composite（无序：青金石+煤+硅）        → 复合材料
//   · alloy_smelting/photovoltaic_plate（合金炉 2 复合）   → 板材
//   · 3 条模块工作台配方（板材+电容+合金锭+红石/煤+玻璃）
//   · 3 条 erase_*（无序"还原"，产物=模块本体）
//   · 3 条 soulbinding（幻影膜灵魂绑定升级）
//
// ⚠ 充能光伏模块例外：unbound_ie_power_restore.js 会在本脚本之后
//   重新注册 1 条改料版（真空管×2+高强度铁合金板，2026-11-24 用户定稿），
//   所以 energetic 最终应剩 1 条；其余产物必须清零。
//
// 说明：
//   · 板材/复合材料在包内没有其他消费方（已核对全 jar 配方），整链删不影响别的物品
//   · 不动物品本体、不动物品 tag、不动 MEK 太阳能发电机（那是 MekanismGenerators，不是 EIO）
// ============================================================
ServerEvents.recipes(event => {
	var SOLAR = {
		'enderio:photovoltaic_composite': '光伏复合材料',
		'enderio:photovoltaic_plate': '光伏板材',
		'enderio:energetic_photovoltaic_module': '充能光伏模块',
		'enderio:pulsating_photovoltaic_module': '脉冲光伏模块',
		'enderio:vibrant_photovoltaic_module': '振动光伏模块'
	}

	// 已知配方 id 全量兜底（按产物删除之外再按 id 精确补刀，防止 filter 失灵）
	var KNOWN_IDS = [
		'enderio:photovoltaic_composite',
		'enderio:alloy_smelting/photovoltaic_plate',
		'enderio:energetic_photovoltaic_module',
		'enderio:pulsating_photovoltaic_module',
		'enderio:vibrant_photovoltaic_module',
		'enderio:erase_energetic_photovoltaic_module',
		'enderio:erase_pulsating_photovoltaic_module',
		'enderio:erase_vibrant_photovoltaic_module',
		'enderio:soulbinding/energetic_photovoltaic_module',
		'enderio:soulbinding/pulsating_photovoltaic_module',
		'enderio:soulbinding/vibrant_photovoltaic_module'
	]

	KNOWN_IDS.forEach(function (id) {
		try { event.remove({ id: id }) } catch (e) { }
	})

	var report = []
	Object.keys(SOLAR).forEach(function (output) {
		var before = 0
		try {
			event.forEachRecipe({ output: output }, function () { before++ })
		} catch (e) { }
		event.remove({ output: output })
		var after = 0
		try {
			event.forEachRecipe({ output: output }, function () { after++ })
		} catch (e) { }
		report.push(SOLAR[output] + ' 删前' + before + '→删后' + after)
	})
	console.info('[EIO封禁v2] 太阳能板配方清点：' + report.join('，') +
		'（充能光伏模块的 +1 条为 restore 改料版，稍后由 unbound_ie_power_restore.js 注册）')
})
