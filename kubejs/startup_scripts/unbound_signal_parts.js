// ============================================================
// 信号 / 力场组件 ×3（2026-11-26 用户需求，配方暂缓）
//
//   signal_emitter         发射器       —— 深灰十字爪 + 力场青晶翼 + 铜芯
//   signal_sensor          传感器       —— 射电望远镜锅（天眼式）+ 悬吊馈源舱
//   force_field_generator  力场发生器   —— 六边形钢壳 + 青色力场
//
//   定位：与 basic_components 同一套材质语言（灰蓝钢 + 铜色点缀 + 1px 黑描边），
//         能量色统一取力场青（同力场发生器），供后续无线输电 / 力场相关配方挂接
//   配方：暂无（用户要求先不做）
//   贴图：tmp_dust/gen_signal_parts.py（16px 扁平赛璐璐，参考格雷单体机械件画法）
//   ⚠ 注册属 startup：改这里必须完整退出游戏重启，/reload 无效
// ============================================================
StartupEvents.registry('item', event => {
	var PARTS = [
		'signal_emitter',
		'signal_sensor',
		'force_field_generator'
	]
	PARTS.forEach(function (n) {
		event.create(n)
			.texture('kubejs:item/' + n)
			.maxStackSize(64)
	})
	console.info('[信号组件] 注册 3 件：' + PARTS.join(' / '))
})
