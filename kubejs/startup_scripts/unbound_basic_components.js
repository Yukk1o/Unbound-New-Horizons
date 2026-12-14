// ============================================================
// 基础机械组件 ×5（2026-11-25 用户需求，配方暂缓）
//
//   basic_conveyor_belt    基础传送带
//   basic_mechanical_arm   基础机械臂
//   basic_electric_motor   基础电动马达
//   basic_electric_pump    基础电动泵
//   basic_electric_piston  基础电动活塞
//
//   定位：早期（LTXi / IE 阶段）通用机械零部件，供后续配方挂接
//   配方：见 server_scripts/unbound_basic_components.js（5 条工作台无序，2026-11-25 用户定稿）
//   贴图：tmp_dust/gen_basic_components.py（16px 扁平赛璐璐 + 黑描边）
//   ⚠ 注册属 startup：改这里必须完整退出游戏重启，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	var PARTS = [
		'conveyor_belt',
		'mechanical_arm',
		'electric_motor',
		'electric_pump',
		'electric_piston',
		'fan_blade'
	]
	PARTS.forEach(function (n) {
		event.create('basic_' + n)
			.texture('kubejs:item/basic_' + n)
			.maxStackSize(64)
	})
	console.info('[基础组件] 注册 ' + PARTS.length + ' 件：' + PARTS.join(' / '))
})
