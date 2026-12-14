// ============================================================
// 小型火箭推进器（2026-12-05 用户委托）
//
//   unbound 原版火箭只有「一/二级引擎」这种整枚火箭用的重型总成；
//   小型推进器是它的一体化缩比版：压送式（无涡轮泵），单台自带喷管 + 燃烧室，
//   供载人飞船／返回级这类小推力场景使用。
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('small_rocket_thruster')
		.texture('kubejs:item/small_rocket_thruster')
		.maxStackSize(16)
})

console.info('[小型火箭推进器] 已注册（kubejs:small_rocket_thruster，16 个/组；完整重启生效）')
