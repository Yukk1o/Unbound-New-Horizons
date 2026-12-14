// ============================================================
// 贵重材料「防偷跑」总闸（2026-12-10 三轮）
//
//   背景：用户反馈「熔炉 / HTR 仍然能直接从粗矿一步烧成锭」，
//         而设计上这些材料必须走完整产线：
//           钛   钛铁矿粉 → 四氯化钛 → 金红石 → 海绵钛 → HTR 烧锭
//           铌   铌矿 → MEK 矿链 → 粉 → 纯净坯体 → 电弧炉 → 锭（湿法线为并联增量）
//           新合金 / 航天复合 / 石墨 → 只能 HTR 或专用机器
//
//   本脚本只做两件事，不碰任何产线上游：
//     ① 删除「烧炼类配方 产出这些锭」的一切条目（熔炉 / 高炉 / 其它模组同类）
//     ② 按输入兜底删除：原矿 / 粗矿 / 矿粒 → 任意锭 的烧炼
//     ③ 结尾用 forEachRecipe 统计剩余，打印自证日志（下次 reload 可核对）
//
//   ⚠ 本脚本与 unbound_titanium_no_direct_smelt.js / unbound_niobium_no_direct_smelt.js
//     职责重叠（那两支管钛 / 铌），remove 是幂等的，重复无害；
//     这里额外覆盖新合金 / 航天复合 / 石墨 / 钽，并负责输出总核对日志。
// ============================================================
ServerEvents.recipes(event => {
	var HEAT = ['minecraft:smelting', 'minecraft:blasting']

	// 只应通过多步产线得到的锭（烧炼直出 = 偷跑）
	var PROTECTED_OUT = [
		'ltxi:titanium_ingot', 'unbound:titanium_ingot',
		'ltxi:niobium_ingot',
		'kubejs:aerospace_composite_ingot',
		'kubejs:hs_heat_alloy_ingot', 'kubejs:hs_thermal_alloy_ingot',
		'kubejs:hop_graphite_ingot', 'kubejs:graphite_electrode',
		'kubejs:hot_abyss_ingot',
		// 2026-12-10 20:08 用户拍板：钽锭同档封禁（T5 阶段锭，coil_mk5 / T5 电路各吃 8 个）
		//   正式链路：粗钽 →(HTR 1200t)→ 灼热钽锭 ×2 →(真空冷冻机 400t + 75mB 冷却液)→ 钽锭
		//   粒↔锭（9:1，crafting_shapeless）不受影响
		'spaceploitation:tantalum_ingot'
	]

	// 这些原料不该能烧出任何锭（只该进产线上游机器）
	var PROTECTED_IN = [
		'ltxi:raw_titanium', 'ltxi:titanium_ore', 'ltxi:deepslate_titanium_ore', 'ltxi:titanium_ore_pebbles',
		'ltxi:raw_niobium', 'ltxi:niobium_ore', 'ltxi:niobium_ore_pebbles',
		'unbound:raw_ilmenite', 'unbound:titanium_dust',
		'spaceploitation:raw_tantalum', 'spaceploitation:tantalum_ore',
		'spaceploitation:deepslate_tantalum_ore'
	]

	// ① 按产物删
	PROTECTED_OUT.forEach(function (out) {
		HEAT.forEach(function (type) { event.remove({ type: type, output: out }) })
	})

	// ② 按原料删（兜底：某些模组的锭 id 不在 PROTECTED_OUT 里，但原料仍是粗矿）
	PROTECTED_IN.forEach(function (input) {
		HEAT.forEach(function (type) { event.remove({ type: type, input: input }) })
	})

	// ③ 自证：统计删除后还残留多少条相关烧炼配方
	try {
		var left = []
		HEAT.forEach(function (type) {
			event.forEachRecipe({ type: type }, function (r) {
				var id = ''
				try { id = String(r.getId()) } catch (e1) { id = String(r) }
				if (/titanium|niobium|tantalum|aerospace|hs_heat|hs_thermal|graphite|ilmenite/i.test(id)) {
					left.push(id)
				}
			})
		})
		if (left.length === 0) {
			console.info('[防偷跑] 核对通过：熔炉 / 高炉已无任何 钛/铌/钽/航天/合金/石墨 相关烧炼配方')
		} else {
			console.warn('[防偷跑] ⚠ 仍残留 ' + left.length + ' 条：' + left.join(', '))
		}
	} catch (e) {
		// 统计失败不影响删除本身
		console.warn('[防偷跑] 统计失败（不影响封禁）：' + e)
	}

	console.info('[防偷跑] 已封禁 ' + PROTECTED_OUT.length + ' 种产物 × 2 类型 + ' + PROTECTED_IN.length + ' 种原料')
})
