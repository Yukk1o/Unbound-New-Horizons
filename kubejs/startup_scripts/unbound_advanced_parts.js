// ============================================================
// 高级机械部件 ×8（KubeJS startup，2026-12-06 用户需求）
//
//   advanced_conveyor_belt           高级传送带
//   advanced_mechanical_arm          高级机械臂
//   advanced_electric_motor          高级电动马达（消耗钛滚珠）
//   advanced_electric_pump           高级电动泵
//   advanced_electric_piston         高级电动活塞
//   advanced_sensor                  高级传感器
//   advanced_emitter                 高级发射器
//   advanced_force_field_generator   高级力场发生器（8 帧动画）
//
//   造型：6 件沿用基础件像素结构，只换配色（钛银灰主体 + 琥珀金线条）
//         发射器 / 力场发生器按用户提供的新材质参考重制
//   贴图：tmp_tex/gen_advanced_parts.py（改色）+ 参考图反解
//   配方：见 server_scripts/unbound_advanced_parts.js（装配机 + 液态焊锡）
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
//   ⚠ 力场发生器贴图为 16×128（8 帧竖向动画）+ 同名 .png.mcmeta，
//     放到 assets/kubejs/textures/item/ 下即可自动播放，无需额外注册
// ============================================================
StartupEvents.registry('item', event => {
	var PARTS = [
		'conveyor_belt',
		'mechanical_arm',
		'electric_motor',
		'electric_pump',
		'electric_piston',
		'sensor',
		'emitter',
		'force_field_generator'
	]
	PARTS.forEach(function (n) {
		event.create('advanced_' + n)
			.texture('kubejs:item/advanced_' + n)
			.maxStackSize(64)
	})
	console.info('[高级部件] 注册 ' + PARTS.length + ' 件：' + PARTS.join(' / '))
})
