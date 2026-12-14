// ============================================================
// 瓶装焊锡（2026-12-12 用户定案）
//   1 瓶 = 10mB 液态焊锡。
//   来源：高级流体固化机 玻璃瓶×1(消耗) + 液态焊锡40mB → 瓶装焊锡×8
//   用途：精英电路芯片自动装配机(ltxi:fabricating) 无流体槽，
//         焊锡用量以「瓶」作物品配料投入（1瓶=10mB，2瓶=20mB）。
//   ⚠ 物品注册属 startup：改这里必须完全退出重进，/reload 无效。
// ============================================================
StartupEvents.registry('item', event => {
	event.create('solder_bottle')
		.texture('kubejs:item/solder_bottle')
		.maxStackSize(64)
	console.info('[焊锡瓶] 注册 kubejs:solder_bottle（1瓶=10mB焊锡）')
})
