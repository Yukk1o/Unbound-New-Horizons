// ============================================================
// Unbound · 农夫乐事偷跑配方清理（2026-12-15）
//
//   本包设定：下界砖只能由「耐热砖粉 → 熔炉/高炉」产出
//   （见 unbound_heat_brick_powder.js，已删除原版「下界岩→下界砖」烧炼）。
//
//   偷跑点：农夫乐事的砧板切割配方 farmersdelight:salvaging/nether_bricks
//     输入 minecraft:nether_bricks（下界砖块），镐子切割 → 4× minecraft:nether_brick
//   这让玩家可以拿砧板+镐子把下界砖块拆成单砖，绕过耐热砖粉链路。
//   仅删这一条产出下界砖的切割配方，其他砧板/切割配方全部保留。
// ============================================================

ServerEvents.recipes(event => {
	// 下界砖块 → 4 单砖（镐子砧板拆解），与耐热砖粉设定冲突
	event.remove({ id: 'farmersdelight:salvaging/nether_bricks' })

	console.info('[FD清理] 已删除农夫乐事下界砖砧板拆解配方 farmersdelight:salvaging/nether_bricks')
})
