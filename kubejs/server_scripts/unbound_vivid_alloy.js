// ============================================================
// 生动合金降价 + 去珍珠化（KubeJS server，/reload 热更新）
//
// 原版链（EVO）：银锭 + 红石 + 荧石粉 →(合金炉 10k FE) 蓄能银
//               蓄能银 + 末影珍珠 →(合金炉 10k FE) 生动合金 ×1
// 评估（2026-11-26）：银=常见矿、红石/荧石粉=廉价；
//   末影珍珠要猎杀末影人，不适合工业玩法 → 换成荧石粉（下界采矿即可，
//   与 vivid 的"发光/充能"主题契合，蓄能银里本来就有荧石粉，配方连续性好）
//
// 新配方：蓄能银 ×1 + 荧石粉 ×4 → 生动合金 ×2（10k FE）
//   每锭成本：0.5 银 + 0.5 红石 + 2.5 荧石粉 + 5000 FE（无珍珠）
//   （EVO 机器升级/电容等后续用途同步受益，本包复合合金链吃粉成本同步减半）
// ============================================================
ServerEvents.recipes(event => {
	var VIVID = 'enderio_evolution:vivid_alloy_ingot'
	var ESILVER = 'enderio_evolution:energetic_silver_ingot'

	if (Platform.mods['enderio'] != null || Platform.mods['enderio_evolution'] != null) {
		// 删原版 1+1→1，重发 蓄能银+荧石粉 → ×2
		event.remove({ id: 'enderio_evolution:alloy_smelter/vivid_alloy_ingot' })
		event.custom({
			type: 'enderio:alloy_smelting',
			energy: 10000,
			experience: 1.0,
			inputs: [
				{ count: 1, item: ESILVER },
				{ count: 4, item: 'minecraft:glowstone_dust' }
			],
			output: { count: 2, id: VIVID }
		}).id('kubejs:alloy_smelting/vivid_alloy_x2')
		console.info('[生动合金] 合金炉：蓄能银+荧石粉×4 → 生动合金 ×2（原配方吃末影珍珠，已去珍珠化）')
	}
})
