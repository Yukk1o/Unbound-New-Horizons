// ============================================================================
// Unbound | 剪线钳 配件 + 成品配方（2026-12-13 用户定稿）
// ────────────────────────────────────────────────────────────────────────────
// 结构：钳头(head) + 握把(grip) → 成钳(wire_cutter)
//   · 钳头：
//       铜头/钢头 = 对应板×3，工作台（摆法：中上/中左/中下，保留）
//       四种头（铜/钢/复合/钛）= 基础冲压机 + 高级冲压机：对应锭 + 剪线钳头模具
//         （统一走 basic/advanced_pressing，不保留 IE 金属冲压机配方）
//   · 握把：
//       木把 = 木板×6，工作台（摆法：上中/中左中中中右/下左下右）
//       电木把 = 电木片×6 工作台（保留）+ 固化机(液态电木+握把模具) 双路线
//       橡胶把/PTFE把 = 流体固化机（熔体/化学品 + 握把模具，Java 侧 RECIPES）
//   · 成钳：
//       铜/钢 = 头 + 把，工作台无序
//       复合/钛 = 头 + 把，装配机（基础/高级都行），无焊锡
//
// 模具（装配台·模具蓝图 molds，钢板 + 剪线钳 → 模具）：
//       kubejs:cutter_head_mold  剪线钳头模具
//       kubejs:cutter_grip_mold  剪线钳把模具（固化机 Java 配方已引用此 id）
//
// 【生效】server 脚本，/kubejs reload 即可。
// ============================================================================

ServerEvents.recipes(event => {
	// ------------------------------------------------------------
	// 0) 两个专用模具：装配台模具蓝图（钢板 + 剪线钳 → 模具）
	//    与现有 cube/bolt/ring/rod 模具同规格，模具属工具不消耗。
	// ------------------------------------------------------------
	event.remove({ output: 'kubejs:cutter_head_mold' })
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 2 },
			{ tag: 'immersiveengineering:tools/wirecutters' }
		],
		result: { id: 'kubejs:cutter_head_mold', count: 1 }
	}).id('kubejs:mold/cutter_head')

	event.remove({ output: 'kubejs:cutter_grip_mold' })
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 2 },
			{ tag: 'immersiveengineering:tools/wirecutters' }
		],
		result: { id: 'kubejs:cutter_grip_mold', count: 1 }
	}).id('kubejs:mold/cutter_grip')
	console.info('[剪线钳配方] 两个专用模具已注册（装配台蓝图：2钢板+剪线钳）')

	// ------------------------------------------------------------
	// 1) 钳头 · 工作台（铜/钢）：板×3，摆法 中上/中左/中下
	//    矩阵：  . P .
	//           P . .
	//           . P .
	// ------------------------------------------------------------
	event.shaped('new_horizoncore:head_copper', [
		' P ',
		'P  ',
		' P '
	], { P: { tag: 'c:plates/copper' } }).id('new_horizoncore:head_copper')

	event.shaped('new_horizoncore:head_steel', [
		' P ',
		'P  ',
		' P '
	], { P: { tag: 'c:plates/steel' } }).id('new_horizoncore:head_steel')

	// ------------------------------------------------------------
	// 2) 钳头 · 冲压机（四种头统一）：锭 + 剪线钳头模具 → 头
	//    用户定稿（2026-12-13）：
	//      · 铜/钢/复合/钛 四种头全部走 基础冲压机 + 高级冲压机（basic/advanced_pressing）；
	//      · 不保留 IE 金属冲压机（immersiveengineering:metal_press）配方；
	//      · 用对应材料的「锭」（c:ingots/*），模具 chance=0（必配但不消耗）。
	//    工作台的铜/钢头板×3 配方（第 1 段）保留。
	// ------------------------------------------------------------
	const HEAD_PRESS = [
		{ ingot: 'c:ingots/copper',          head: 'new_horizoncore:head_copper',          id: 'head_copper' },
		{ ingot: 'c:ingots/steel',           head: 'new_horizoncore:head_steel',           id: 'head_steel' },
		{ ingot: 'c:ingots/composite_alloy', head: 'new_horizoncore:head_composite_alloy', id: 'head_composite_alloy' },
		{ ingot: 'c:ingots/titanium',        head: 'new_horizoncore:head_titanium',        id: 'head_titanium' }
	]
	HEAD_PRESS.forEach(h => {
		// 基础冲压机：40 FE/t，160t；2 物品入（锭+模具）、1 物品出
		event.custom({
			type: 'new_horizoncore:basic_pressing',
			priority: 0,
			duration: 160,
			inputs: {
				item: [
					{ content: { tag: h.ingot, count: 1 } },
					{ content: { item: 'kubejs:cutter_head_mold', count: 1 }, chance: 0.0 }
				],
				forge_energy: [{ content: 40, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: h.head, count: 1 } }]
			}
		}).id('new_horizoncore:press/' + h.id + '/basic')

		// 高级冲压机：320 FE/t（3~4 项档），工时 160×0.85≈136t
		event.custom({
			type: 'new_horizoncore:advanced_pressing',
			priority: 0,
			duration: 136,
			inputs: {
				item: [
					{ content: { tag: h.ingot, count: 1 } },
					{ content: { item: 'kubejs:cutter_head_mold', count: 1 }, chance: 0.0 }
				],
				forge_energy: [{ content: 320, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: h.head, count: 1 } }]
			}
		}).id('new_horizoncore:press/' + h.id + '/advanced')
	})
	console.info('[剪线钳配方] 四种头：基础/高级冲压机（锭+头模具），IE 冲压机配方已移除')

	// ------------------------------------------------------------
	// 3) 握把 · 工作台（木/电木）：板×6，摆法
	//      . P .
	//      P P P
	//      P . P
	// ------------------------------------------------------------
	event.shaped('new_horizoncore:grip_wood', [
		' P ',
		'PPP',
		'P P'
	], { P: { item: 'minecraft:oak_planks' } }).id('new_horizoncore:grip_wood')

	event.shaped('new_horizoncore:grip_bakelite', [
		' P ',
		'PPP',
		'P P'
	], { P: { item: 'kubejs:bakelite_sheet' } }).id('new_horizoncore:grip_bakelite')

	// 橡胶把/PTFE把的固化机配方已写在 Java 侧 FluidSolidifierBlockEntity.RECIPES（专用握把模具）
	console.info('[剪线钳配方] 木/电木握把：工作台板×6；橡胶/PTFE/电木握把：固化机+握把模具（Java侧）')

	// ------------------------------------------------------------
	// 4) 成钳 · 工作台（铜/钢）：头 + 把，无序合成
	// ------------------------------------------------------------
	event.shapeless('new_horizoncore:copper_wire_cutter', [
		'new_horizoncore:head_copper',
		'new_horizoncore:grip_wood'
	]).id('new_horizoncore:copper_wire_cutter')

	event.shapeless('new_horizoncore:steel_wire_cutter', [
		'new_horizoncore:head_steel',
		'new_horizoncore:grip_bakelite'
	]).id('new_horizoncore:steel_wire_cutter')

	// ------------------------------------------------------------
	// 5) 成钳 · 装配机（复合/钛）：头 + 把，无焊锡，基础/高级都行（UB_ASSEMBLY 双注册）
	// ------------------------------------------------------------
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 120,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: 'new_horizoncore:head_composite_alloy', count: 1 } },
				{ content: { item: 'new_horizoncore:grip_rubber', count: 1 } }
			],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:composite_alloy_wire_cutter', count: 1 } }]
		}
	}, 'unbound:assembling/new_horizoncore_composite_alloy_wire_cutter')

	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 120,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: 'new_horizoncore:head_titanium', count: 1 } },
				{ content: { item: 'new_horizoncore:grip_ptfe', count: 1 } }
			],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:titanium_wire_cutter', count: 1 } }]
		}
	}, 'unbound:assembling/new_horizoncore_titanium_wire_cutter')

	console.info('[剪线钳配方] 全部配方注册完成：铜/钢工作台，复合/钛装配机（无焊锡）')
})
