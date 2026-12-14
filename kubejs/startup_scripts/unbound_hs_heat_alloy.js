// ============================================================
// 高强度吸热合金（2026-12-10 用户要求）
//
//   kubejs:hs_heat_alloy_ingot   高强度吸热合金锭
//   kubejs:hs_heat_alloy_panel   高强度吸热合金面板
//
//   定位：银基耐高温吸热材料 —— 氢塔定日镜的反光镜背板 / 吸热面板。
//   主料银（导热 + 反射），辅料铜（导热）、镍（高温强度）、钛（抗蠕变强化）。
//
//   锭：HTR（高温加工反应炉）烧成，见 data/unboundmm/recipe/htr_hs_heat_alloy.json
//   板：MMCR 辊压机 1 锭 + 板模具 → 2 板；另给工作台锤压 3 锭 + IE 锤 → 1 板
//       配方见 server_scripts/unbound_hs_heat_alloy.js
//   贴图：preview/_gen_hs_heat_alloy.py
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('hs_heat_alloy_ingot')
		.texture('kubejs:item/hs_heat_alloy_ingot')
		.maxStackSize(64)

	event.create('hs_heat_alloy_panel')
		.texture('kubejs:item/hs_heat_alloy_panel')
		.maxStackSize(64)

	console.info('[高强度吸热合金] 注册 锭 + 面板（银基 / 铜镍钛辅料）')
})
