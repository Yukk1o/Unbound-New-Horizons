// ============================================================
// 烟灰 soot（startup，2026-12-12 用户定稿）
//
//   来源：真空燃气轮机（new_horizoncore:vacuum_gas_turbine）每 2 分钟产出 1 个。
//   机制：燃气 + 氧气/烟气在真空腔氧化后残留的碳质烟灰，机器上积累到 64 个会停机，
//         需主动输出取出。挂「UNBOUND-新视野：材料」页。
//
//   ⚠ startup 物品：新增需【完整重启】，/reload 无效。
// ============================================================
StartupEvents.registry('item', event => {
	event.create('soot')
		.displayName('烟灰')
		.texture('kubejs:item/soot')
		.maxStackSize(64)
})

StartupEvents.modifyCreativeTab('new_horizoncore:materials', event => {
	event.add(Item.of('kubejs:soot'))
})

console.info('[烟灰] 已注册 kubejs:soot（真空燃气轮机副产物，材料页）')
