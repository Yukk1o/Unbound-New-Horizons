// ============================================================
// S2 木化链 · 树场 + 焦化机 + 硝基苯配方（server，/reload 生效）  2026-12-10
//
//   ① 树场   tree_yard    树苗(tag)×4 + 水×1000 → 原木×16        1024 FE/t
//   ② 焦化机 coking       煤×4 → 焦炭×3 + 杂酚油×500 + 煤焦油×600  2048 FE/t
//   ③ 硝基苯 化学釜       苯×500 + 硝酸×500 → 硝基苯×1000         2048 FE/t
//   ④ 焦化机 coking       任意原木(tag)×4 → 木炭×5                2048 FE/t  2026-12-11
//   ⑤ 焦化机 coking       木炭×4 → 煤炭×3                        2048 FE/t  2026-12-11
//
//   ⚠ 2026-12-10 用户约束：
//     · 树场功率 1024 FE/t，焦化机 2048 FE/t（化学釜沿用铌线 2048 标准）
//     · 焦化机副产煤焦油（不直接产苯），苯仍走「煤焦油→加氢焦油→苯」精馏链
//     · 树苗用 c:saplings 标签（任意树苗）
//   ⚠ 2026-12-11 新增：木头/木炭炭化线（④⑤），④⑤ 无副产流体（纯炭化）
// ============================================================

ServerEvents.recipes(event => {
	// ---------- ① 树场：树苗 + 水 → 原木（快速培育） ----------
	event.custom({
		type: 'new_horizoncore:tree_yard',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { tag: 'minecraft:saplings', count: 4 } }
			],
			fluid: [
				{ content: { fluid: 'minecraft:water', amount: 1000 } }
			],
			forge_energy: [
				{ content: 1024, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'minecraft:oak_log', count: 16 } }
			]
		}
	}).id('kubejs:wood/tree_yard')

	// ---------- ② 焦化机：煤 → 焦炭 + 杂酚油 + 煤焦油（纯电高速焦化） ----------
	event.custom({
		type: 'new_horizoncore:coking',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'minecraft:coal', count: 4 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'immersiveengineering:coal_coke', count: 3 } }
			],
			fluid: [
				{ content: { fluid: 'immersiveengineering:creosote', amount: 500 } },
				{ content: { fluid: 'kubejs:coal_tar', amount: 600 } }
			]
		}
	}).id('kubejs:wood/coking')

	// ---------- ④ 焦化机：任意原木 → 木炭（炭化，2026-12-11） ----------
	//   minecraft:logs = 全部原木（含各类 mod 木头）；4 木 → 5 炭，微赚，鼓励走机器而非熔炉
	event.custom({
		type: 'new_horizoncore:coking',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { tag: 'minecraft:logs', count: 4 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'minecraft:charcoal', count: 5 } }
			]
		}
	}).id('kubejs:wood/coking_logs_to_charcoal')

	// ---------- ⑤ 焦化机：木炭 → 煤炭（高压成煤，2026-12-11） ----------
	//   4 炭 → 3 煤：与「煤×4 → 焦炭×3」同构，可再生木炭换煤炭有损耗
	event.custom({
		type: 'new_horizoncore:coking',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'minecraft:charcoal', count: 4 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'minecraft:coal', count: 3 } }
			]
		}
	}).id('kubejs:wood/coking_charcoal_to_coal')

	// ---------- ③ 硝基苯：苯 + 硝酸 → 硝基苯（硝化反应，新增燃料） ----------
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:benzene' }, amount: 500 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:nitric_acid' }, amount: 500 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:nitrobenzene', amount: 1000 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 2048 }
	], 'kubejs:wood/nitrobenzene')

	console.info('[木化链] 5 条配方已注册：树场(1024) / 焦化机煤(2048) / 硝基苯(2048) / 焦化机木→炭(2048) / 焦化机炭→煤(2048)')
})
