// ============================================================
// 化学反应釜 BD2 配方桥（2026-12-10 移植 MMCR → MBD2）
//
//   背景：MMCR 化学反应釜 unboundmm:chem_reactor 已完整移植为
//   MBD2 的 new_horizoncore:chemical_reactor（见 jar 侧
//   ChemicalReactorMachine.java）。旧版 MMCR 机器已删除，
//   全部配方从 mmcr:machine_recipe 迁到 BD2 配方类型。
//
//   本桥负责把「旧 MMCR requirements 数组」自动转换成 BD2 的
//   inputs/outputs 结构，让各脚本只需把 event.custom 的 type
//   换成一次 global.UB_CHEM_REACTOR 调用，不必手写 80+ 条转换。
//
//   字段映射（MMCR requirement → BD2 content）：
//     { type:'minecraft:item', io:'input', item:{item|tag}, count }
//         → inputs.item[].content = { item|tag, count }
//     { type:'minecraft:fluid', io:'input', fluid:{fluid|tag}, amount }
//         → inputs.fluid[].content = { fluid|tag, amount }
//     { type:'mekanism:chemical', io:'input', id, amount }
//         → inputs.mek_chemical[].content = { chemical: id, amount }
//     { type:'neoforge:energy', io:'input', fe_per_tick }
//         → inputs.forge_energy[].content = fe_per_tick, perTick = true
//     输出侧 io:'output' 同理，归到 outputs.*。
//     consumeChance（MMCR ItemInput 字段）→ content 外层的 chance。
//
//   ⚠ 本桥在 startup 里用 global 注册，供 server 脚本调用
//     （与 unbound_assembler_bridge.js 的 UB_ASSEMBLY 同规矩）。
// ============================================================

// 第 5 参 priority 可选（2026-12-16）：MBD2 按 priority 升序取首个匹配，
//   数字越小越优先。缺省 0，老调用不受影响。
global.UB_CHEM_REACTOR = function (event, tickTime, requirements, recipeId, priority) {
	if (!requirements || !Array.isArray(requirements)) {
		console.error('[化学釜桥] 非法 requirements: ' + recipeId)
		return
	}

	var inputs = {}
	var outputs = {}

	// MMCR 的 requirement.type 命名空间 → BD2 capability 名
	var CAP = {
		'minecraft:item': 'item',
		'minecraft:fluid': 'fluid',
		'mekanism:chemical': 'mek_chemical',
		'neoforge:energy': 'forge_energy'
	}

	requirements.forEach(function (r) {
		var cap = CAP[r.type]
		if (!cap) {
			console.warn('[化学釜桥] 未知 requirement 类型 ' + r.type + '（配方 ' + recipeId + '），跳过')
			return
		}
		var isOutput = r.io === 'output'
		var bucket = isOutput ? outputs : inputs
		if (!bucket[cap]) bucket[cap] = []

		var entry = {}
		var content = {}

		if (cap === 'forge_energy') {
			// 能量：{ content: fe, perTick: true }（MMCR fe_per_tick = 每 tick）
			content = r.fe_per_tick
			entry.content = content
			entry.perTick = true
		} else if (cap === 'item') {
			// 物品：输入侧 item:{item|tag}；输出侧 stack:{id,count}（MMCR 原生格式）
			// 2026-12-11 修复：输出侧原来只读 r.item，r.stack 被忽略 → content 只剩 count，
			//   物品输出全部变成空内容（JEI 查不到产物、机器产出为空）。
			if (r.item) {
				if (r.item.tag) content.tag = r.item.tag
				else content.item = r.item.item
			} else if (r.stack && r.stack.id) {
				content.item = r.stack.id
			}
			content.count = r.count || (r.stack && r.stack.count) || 1
			entry.content = content
			// MMCR consumeChance → BD2 chance（0=不消耗，0.5=50%）
			if (r.consumeChance != null) entry.chance = r.consumeChance
		} else if (cap === 'fluid') {
			// 流体：输入 fluid:{fluid|tag}+amount；输出 stack:{id,amount}
			// 2026-12-11 兼容：输出侧写 fluid:{fluid}+amount 的也能识别（原桥只认 stack）
			if (isOutput) {
				if (r.stack && r.stack.id) {
					content.fluid = r.stack.id
					content.amount = r.stack.amount || 0
				} else if (r.fluid && r.fluid.fluid) {
					content.fluid = r.fluid.fluid
					content.amount = r.amount || 0
				}
			} else {
				if (r.fluid) {
					if (r.fluid.tag) content.tag = r.fluid.tag
					else content.fluid = r.fluid.fluid
				}
				content.amount = r.amount || 0
			}
			entry.content = content
		} else if (cap === 'mek_chemical') {
			// 化学品：MMCR 输入侧用 id，输出侧也用 id（见 zz_unbound_chem_infuser 实证）
			content.chemical = r.id
			content.amount = r.amount || 0
			entry.content = content
		}

		bucket[cap].push(entry)
	})

	var recipe = {
		type: 'new_horizoncore:chemical_reactor',
		duration: tickTime || 100,
		priority: priority == null ? 0 : priority
	}
	if (Object.keys(inputs).length > 0) recipe.inputs = inputs
	if (Object.keys(outputs).length > 0) recipe.outputs = outputs

	if (recipeId) {
		return event.custom(recipe).id(recipeId)
	} else {
		return event.custom(recipe)
	}
}

console.info('[化学釜桥] global.UB_CHEM_REACTOR 已注册：MMCR requirements → BD2 new_horizoncore:chemical_reactor')
