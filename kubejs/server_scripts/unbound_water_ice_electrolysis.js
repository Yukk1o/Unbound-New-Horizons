// ============================================================
// 水冰 → 氢氧：**已按产线设计撤掉直电解捷径**（2026-12-10 二轮）
//
//   原实现：LTX 电解离心机直接吃「水冰方块」一步产氢氧，
//           等于把 S2-4 水冰熔水器整台机器跳过 —— 与设计冲突。
//
//   设计（ROADMAP S2-4 / R10）：
//     水冰（kubejs:water_ice 方块）→(水冰熔水器 new_horizoncore:ice_melter)→ 水
//       →(unbound 原生电解槽 / LTX 电解)→ 氧气 + 氢气
//   即：月面必须先有「熔水」这一环，电解槽才有料。
//
//   本脚本保留为「显式撤除」记录：不再注册任何 kubejs:electro_centrifuging/* 水冰配方。
//   熔水器本体是 Java 硬编码工艺（IceMelterBlockEntity）：
//     表层 1000mB / 中层 1500mB / 深层 2000mB 水，JEI 分类见 NHHardcodedJeiPlugin。
//
//   ⚠ 若日后要恢复直电解，请先与设计文档对齐，不要直接放回来。
// ============================================================
ServerEvents.recipes(event => {
	// 显式删除（旧存档 / 旧脚本残留的同类配方一并清掉）
	;['water_ice', 'mid_water_ice', 'deep_water_ice'].forEach(id =>
		event.remove({ id: 'kubejs:electro_centrifuging/' + id })
	)
	console.info('[水冰] 直电解捷径已撤除：水冰统一先走熔水器 → 水 → 电解')
})
