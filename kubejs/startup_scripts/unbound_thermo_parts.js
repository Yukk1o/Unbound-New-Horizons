// ============================================================
// 热传导发电机（IE immersiveengineering:thermoelectric_generator）新增零件 ×2
//   2026-11-25 用户要求：给这台机器加两个自造零件，且**现阶段就能做完**
//   （IE 钢板/康铜板阶段，不碰月球钛、不碰装配厂）
//
//   ① 热电偶对 thermocouple_pair —— 机器真正的换能元件
//      现实中的 T 型热电偶就是「铜 + 康铜」两种金属对焊，
//      接点两端有温差就产生电动势 —— 与 IE 热电发电机的机制完全一致。
//      配方：铜板 + 康铜板 → ×2（见 unbound_ie_power_restore.js 2a）
//
//   ② 陶瓷隔热垫 ceramic_insulator_pad —— 热面/冷面之间的隔热层
//      温差只该穿过热电偶；漏到机身就是白烧温差，
//      所以底部必须垫低烧陶瓷（砖 + 燧石骨料，前期随处可见）。
//      配方：砖×2 + 燧石×1 → ×3（见 2b）
//
//   ③ 陶瓷隔热胚 ceramic_insulator_blank —— 隔热垫的未烧坯料（2026-11-25 新增）
//      未烧结的陶瓷坯：哑光灰米、粗糙、带压制层纹，**没有安装孔**。
//      高耐火配料（下界砖 + 黏土 + 岩浆膏）必须进合金炉烧结，
//      不能用普通熔炉 —— 见 recipes.js 第 2 节。
//
//   ⚠ startup：新增/修改物品必须完整重启游戏，/reload 无效
//   ⚠ 不写 .tooltip()：本包 ItemBuilder 的 tooltip 支持不稳定，宁可不写
// ============================================================
StartupEvents.registry('item', event => {
	event.create('thermocouple_pair')
		.texture('kubejs:item/thermocouple_pair')
		.maxStackSize(64)

	event.create('ceramic_insulator_pad')
		.texture('kubejs:item/ceramic_insulator_pad')
		.maxStackSize(64)

	// ③ 陶瓷隔热胚：隔热垫的未烧坯，只能由合金炉产出（下界砖+黏土球+岩浆膏）
	//    垫也改为"胚二次烧结"，砖+燧石手搓配方已删 —— 见 recipes.js 第 2 节
	event.create('ceramic_insulator_blank')
		.texture('kubejs:item/ceramic_insulator_blank')
		.maxStackSize(64)
})
console.info('[热传导零件] 热电偶对 / 陶瓷隔热垫 已注册（重启生效）')
