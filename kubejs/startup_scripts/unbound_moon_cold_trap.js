// ============================================================
// unbound_moon_cold_trap.js — 月球新群系（一期）方块注册
// 2026-11-29：月球群系扩展（冷陷/漩涡/辐射纹坑带）
// 本脚本只注册冷陷所需的 2 个新方块：
//   water_ice      水冰        —— 冷陷地表主体（surface rule 用）
//   frost_regolith 冰霜风化层  —— 冷陷地表霜尘斑块（surface rule 用）
// worldgen 覆盖：kubejs/data/unbound/{dimension,worldgen}/
//   dimension/moon.json     —— multi_noise 新增 3 群系（新条目在列表最前，
//                              temperature 窄段平分取胜，原三群系参数未动，
//                              13 个月球结构 has_structure tag 全部不受影响）
//   worldgen/noise_settings/moon.json —— surface rule 新增 3 段
//   worldgen/noise/moon/{swirl,ray,frost}.json
// 方块配方：留白待用户定（铁律：不许猜）
// ⚠ startup 改动需完整重启游戏生效
// ============================================================

StartupEvents.registry('block', event => {
	// 水冰：冷陷地表主体，玻璃质感（可听见玻璃声）；挖掉落自身
	event.create('water_ice')
		.texture('kubejs:block/water_ice')
		.texture('particle', 'kubejs:block/water_ice')
		.hardness(0.5)
		.resistance(0.5)
		.soundType('glass')

	// 冰霜风化层：霜尘斑块，砾石质感
	event.create('frost_regolith')
		.texture('kubejs:block/frost_regolith')
		.texture('particle', 'kubejs:block/frost_regolith')
		.hardness(0.6)
		.resistance(0.6)
		.soundType('gravel')

	// 中层水冰：介于表层与深层之间，中海拔冰层
	event.create('mid_water_ice')
		.texture('kubejs:block/mid_water_ice')
		.texture('particle', 'kubejs:block/mid_water_ice')
		.hardness(0.9)
		.resistance(1.4)
		.soundType('glass')

	// 深层水冰：地裂谷底 / 低海拔处的致密冰岩，比表层水冰更暗更硬
	event.create('deep_water_ice')
		.texture('kubejs:block/deep_water_ice')
		.texture('particle', 'kubejs:block/deep_water_ice')
		.hardness(1.4)
		.resistance(2.5)
		.soundType('glass')
})
