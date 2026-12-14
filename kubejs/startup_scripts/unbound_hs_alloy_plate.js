// ============================================================
// 高强度铁合金板 hs_iron_alloy_plate（2026-11-24 用户定稿）
//   定位：高强度铁合金锭（EVO construction_alloy_ingot）压成的标准板
//   贴图：assets/kubejs/textures/item/hs_iron_alloy_plate.png
//         形状取 IE 金属板（钢板轮廓），配色逐档映射到锭的真实色阶
//         （锭调色板 25/37/46/60,67,62/63/79/90/100/109，暗部带一点铁灰绿）
//   三条路（与 IE 11 种金属板完全同规格）：
//     工作台锤压 3 锭 + 锤 → 1 板 / IE 冲压机 2 锭 → 1 板 / 辊压机 1 锭 → 2 板
//   ⚠ 物品注册属 startup 阶段：改这里必须重启游戏，/reload 无效
// ============================================================
StartupEvents.registry('item', event => {
	event.create('hs_iron_alloy_plate')
		.texture('kubejs:item/hs_iron_alloy_plate')
		.maxStackSize(64)
		.tooltip('§7高强度铁合金锭压制的标准结构板')
		.tooltip('§8EVO 机器 · 电容库的结构件')
})
