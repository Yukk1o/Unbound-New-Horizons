// ============================================================
// 耐热砖粉 heat_resistant_brick_powder（2026-11-24 用户定稿）
//   定位：下界砖的上游粉料，替换「下界岩直接烧下界砖」这条零成本来源
//   获得：工作台 3 黏土球 + 3 沙 + 2 地狱岩 → 6 粉（无序）
//   用途：烧炼（熔炉/高炉）→ 下界砖
//   贴图：assets/kubejs/textures/item/heat_resistant_brick_powder.png
//         形状取 IE 金属粉堆，配色逐档映射到下界砖真实色阶
//         （下界砖调色板 30,16,19 / 48,24,28 / 62,30,36 / 85,46,52，高光档等比提亮）
//   ⚠ 物品注册属 startup 阶段：改这里必须重启游戏，/reload 无效
// ============================================================
StartupEvents.registry('item', event => {
	event.create('heat_resistant_brick_powder')
		.texture('kubejs:item/heat_resistant_brick_powder')
		.maxStackSize(64)
		.tooltip('§7黏土、沙与地狱岩磨成的耐火粉料')
		.tooltip('§8烧炼后得到下界砖')
})
