// ============================================================
// 电动工具专用模具（2026-12-13 用户定稿）
//   kubejs:drill_head_mold     钻头模具      —— 冲压出基础/高级钻头
//   kubejs:chainsaw_head_mold  链锯头模具    —— 冲压出基础/高级链锯头
//
// 规格与现有 cube/bolt/ring/rod/cutter_head/cutter_grip 模具一致：
//   属工具，最大堆叠 1，冲压配方里 chance=0（必配但不消耗）。
// 贴图：design/gen_tool_molds.py —— 底板沿用 cutter_head_mold，
//       型腔取成品头贴图(basic_drill_head / basic_chainsaw_head)真实剪影
//       微缩 + 金属浮雕着色，轮廓与成品完全一致。
// ⚠ 物品注册属 startup 阶段：改这里必须重启游戏，/reload 无效。
// ⚠ 本版 ItemBuilder 没有 .tooltip()，调用会让整段注册失败 —— 不要加。
// ============================================================
StartupEvents.registry('item', event => {
	event.create('drill_head_mold')
		.texture('kubejs:item/drill_head_mold')
		.maxStackSize(1)

	event.create('chainsaw_head_mold')
		.texture('kubejs:item/chainsaw_head_mold')
		.maxStackSize(1)

	console.info('[电动工具模具] 注册 钻头模具 + 链锯头模具（堆叠 1，冲压不消耗）')
})
