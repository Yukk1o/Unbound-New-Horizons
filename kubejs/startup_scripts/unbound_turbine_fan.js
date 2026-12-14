// ============================================================
// 涡轮风扇总成（kubejs:turbine_fan）—— 2026-12-10 用户要求
//
//   用途：蒸汽轮机（unbound:csp_turbine）主控配方里的「中间风扇」核心件。
//   造型：16×16 八叶涡轮 —— 钛银叶片 + 钢制外环 + 琥珀金轮毂，与高级零件套同套配色。
//   贴图：preview/_gen_turbine_fan.py
//   配方：见 server_scripts/unbound_machine_recipes.js（高级装配机 + 液态焊锡）
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('turbine_fan')
		.texture('kubejs:item/turbine_fan')
		.maxStackSize(16)

	console.info('[涡轮风扇] 注册 kubejs:turbine_fan（蒸汽轮机转子核心件）')
})
