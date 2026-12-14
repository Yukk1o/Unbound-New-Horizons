// ============================================================
// 航天电脑装配链（2026-11-28 建链 / 硬件配方 2026-12-05）
//
//   【硬件 6 件套本体 → 电路芯片装配机（ltxi:assembling）】
//     电脑硬盘 computer_hard_drive    内存条 computer_ram
//     CPU computer_cpu               显卡   computer_gpu
//     电源机箱 computer_psu_case（PSU 一体）  主板 computer_motherboard
//
//   整机装配（不在本文件）：6 件 → 基础装配机 unbound:assembling → 航天电脑机箱
//     computer_chassis，见 unbound_basic_assembler_recipes.js 的 TABLE 末段（200t）
//
//   ⚠ 6 件套只走「电路芯片装配机」，不给工作台配方，也不进基础装配机。
//   ⚠ 加载顺序依赖：unbound_basic_assembler_recipes.js 里的
//     event.remove({type:'ltxi:assembling'}) 在 b 头部执行，本文件 s 在其后，
//     所以这里 add 的配方不会被那次清空带走（改文件名顺序会让它们全消失，慎改）。
//
//   必用材料（用户指定）：精英电路芯片 ltxi:t2_circuit、集成电路
//     kubejs:integrated_circuit、晶体管 kubejs:transistor、电容 kubejs:capacitor
//   其余配料按硬件职能分配，不引入任何新物品/新流体。
//
//   机器限制：LTX 装配机 = 6 物品输入槽 / 1 流体罐(32000mB) / 1 输出槽
//     → 每条配方最多 6 种物品，下面全部卡在 6 种以内（核心 4 种 + 额外 2 种）。
// ============================================================
ServerEvents.recipes(event => {

	// ------------------------------------------------------------
	// 精英电路芯片自动装配机复制函数（与 basic_assembler 脚本顶部完全同版）
	//   ⚠ KubeJS 禁止 server 脚本给 global 赋值，所以用本文件局部函数。
	//   公式：548×craft_time×复杂度 + 流体mB×200；fabricating 无流体槽。
	// ------------------------------------------------------------
	function eliteAuto(autoEvent, src, srcId) {
		if (src == null || src.type !== 'ltxi:assembling') {
			console.error('[精英自动装配机桥] 非法源配方（type 必须是 ltxi:assembling）: ' + srcId)
			return
		}
		var result = src.item_results && src.item_results[0]
		if (result == null || result.id == null) {
			console.error('[精英自动装配机桥] 源配方没有单个物品产物: ' + srcId)
			return
		}
		var autoIngredients = []
		var srcIngs = src.ingredients || []
		srcIngs.forEach(function (ing) {
			var copy = { count: ing.count || 1 }
			if (ing.item) copy.item = ing.item
			if (ing.tag) copy.tag = ing.tag
			autoIngredients.push(copy)
		})
		var autoFluids = src.fluid_ingredients || []
		var kinds = autoIngredients.length
		var totalCount = 0
		autoIngredients.forEach(function (ing) { totalCount += ing.count || 1 })
		var fluidMb = 0
		autoFluids.forEach(function (f) { fluidMb += f.amount || 0 })
		var factor = 1 + 0.08 * (kinds - 1) + 0.02 * (totalCount - kinds) + 0.15 * autoFluids.length
		var ticks = src.craft_time || 200
		var energy = Math.round(548 * ticks * factor + fluidMb * 200)
		var targetId = 'kubejs:fabricating/elite_auto/' + String(srcId).replace('ltxi:assembling/', '')
		autoEvent.custom({
			type: 'ltxi:fabricating',
			group: 'elite_chip_auto',
			energy_required: energy,
			ingredients: autoIngredients,
			result: { count: result.count || 1, id: result.id }
		}).id(targetId)
	}

	// [产物, [精英芯片, 集成电路, 晶体管, 电容器], [[额外材料, 数量]...], 流体|null, 时间t]
	//   额外材料的职能（2026-12-05 用户定稿：**不出现钛**，最高级料只到现代复合材料 / 航天复合材料）：
	//     主板 = 大基板 + 紧固件 / CPU = 晶圆裸片 + 航天板均热盖 / 内存 = MLCC 叠层 + 内存基板
	//     显卡 = 双航天板散热器 + 铜热管 / 硬盘 = NAND 裸片 + 现代板外壳 / 电源 = 现代板机箱 + 内部线束
	const HARDWARE = [
		// 主板：整机最大一块板，焊锡灌封 500mB（2026-12-05 用户要求：环氧树脂全部换液态焊锡）
		['computer_motherboard', [2, 4, 8, 12],
			[['kubejs:epoxy_resin_circuit_board', 3], ['kubejs:silver_bolt', 6]],
			['kubejs:liquid_solder', 500], 600],

		// CPU：晶体管堆料最多（16 颗），4 颗裸片键合在航天级复合合金材料板上（均热盖）
		['computer_cpu', [2, 2, 16, 4],
			[['kubejs:chip_die', 4], ['unbound:hull_plate', 1]],
			null, 600],

		// 内存条：电容 + MLCC 叠层阵列，双面内存基板夹住，焊锡 250mB
		['computer_ram', [1, 2, 4, 16],
			[['kubejs:mlcc_stack', 4], ['kubejs:epoxy_resin_circuit_board', 2]],
			['kubejs:liquid_solder', 250], 400],

		// 显卡：核心/显存全上，双航天板散热器 + 4 根铜热管，注 2000mB 水做冷媒
		['computer_gpu', [2, 3, 12, 8],
			[['unbound:hull_plate', 2], ['unbound:copper_tube', 4]],
			['minecraft:water', 2000], 800],

		// 硬盘：主控芯片 + 2 颗 NAND 裸片，现代复合板外壳，无流体
		['computer_hard_drive', [1, 2, 4, 6],
			[['kubejs:chip_die', 2], ['kubejs:composite_alloy_plate', 1]],
			null, 400],

		// 电源机箱：滤波电容堆满（10 颗）+ 开关管，现代复合板机箱 4 块 + 内部线束，焊锡焊接
		['computer_psu_case', [1, 2, 6, 10],
			[['kubejs:composite_alloy_plate', 4], ['unbound:wiring', 4]],
			['kubejs:liquid_solder', 250], 600]
	]

	const failed = []
	let n = 0
	HARDWARE.forEach(function (h) {
		// Rhino 坑：forEach 回调里不能用 const（redeclaration of var），统一 var
		var name = h[0], core = h[1], extra = h[2], fluid = h[3], time = h[4]
		try {
			var ings = [
				{ tag: 'c:circuits/mv', count: core[0] },
				{ item: 'kubejs:integrated_circuit', count: core[1] },
				{ item: 'kubejs:transistor', count: core[2] },
				{ item: 'kubejs:capacitor', count: core[3] }
			]
			extra.forEach(function (e) {
				ings.push({ item: e[0], count: e[1] })
			})
			var json = {
				type: 'ltxi:assembling',
				craft_time: time,
				ingredients: ings,
				item_results: [{ count: 1, id: 'kubejs:' + name }]
			}
			if (fluid != null) {
				json.fluid_ingredients = [{ fluid: fluid[0], amount: fluid[1] }]
			}
			event.custom(json).id('ltxi:assembling/kubejs_' + name)
			// 2026-12-11 23:28 补漏：同步复制一份到精英电路芯片自动装配机
			eliteAuto(event, json, 'ltxi:assembling/kubejs_' + name)
			n++
		} catch (e) {
			failed.push(name + ': ' + e)
		}
	})

	if (failed.length > 0) {
		console.error('[航天电脑] 硬件配方失败 ' + failed.length + ' 条：' + failed.join(' | '))
	}
	console.info('[航天电脑] 硬件 6 件套 → 电路芯片装配机：成功 ' + n + ' 条'
		+ '（主板30s / CPU30s / 内存20s / 显卡40s / 硬盘20s / 电源30s）')

	// ============================================================
	// 外设、中间件与整机（2026-12-05）
	//
	//   中间件 2 条 → 外设 2 条 → 整机 1 条，全部走同一台电路芯片装配机（6 槽 / 1 罐 32000mB）
	//   材料全部落在现有链上：玻璃 minecraft:glass、光刻胶 kubejs:photoresist、
	//     金线 kubejs:gold_wire、尼龙布 kubejs:nylon_cloth、尼龙 6 kubejs:nylon_6、
	//     液态焊锡 kubejs:liquid_solder（流体）、现代复合板 kubejs:composite_alloy_plate
	//   全部流体需求统一用液态焊锡（原环氧树脂已替换）：
	//     焊锡（化学品 unbound:solder）由铅+银在反应釜熔炼，再经旋转冷凝器转成液态焊锡，
	//     详见 unbound_solder.js
	//
	//   屏幕 = 内屏模组(液晶面板) + 驱动板(精英芯片/集成电路/晶体管/电容) + 背板
	//   键盘 = 薄膜矩阵 + 主控(电路芯片 t1 级) + 键帽料(尼龙 6)
	//   整机 = 机箱 + 屏幕 + 键盘，焊锡走流体仓
	// ============================================================
	var peripheral = [
		// [产物 id, 数量, [[材料, 数量]...], 流体|null, craft_time]
		['kubejs:lcd_panel', 1,
			[['minecraft:glass', 2], ['kubejs:photoresist', 1], ['kubejs:gold_wire', 1]],
			['kubejs:liquid_solder', 100], 200],

		['kubejs:keyboard_membrane', 1,
			[['kubejs:nylon_cloth', 2], ['kubejs:gold_wire', 2], ['kubejs:photoresist', 1]],
			['kubejs:liquid_solder', 50], 120],

		['kubejs:computer_screen', 1,
			[['#c:circuits/mv', 1], ['kubejs:integrated_circuit', 2], ['kubejs:transistor', 8],
				['kubejs:capacitor', 6], ['kubejs:lcd_panel', 1], ['kubejs:composite_alloy_plate', 1]],
			['kubejs:liquid_solder', 250], 600],

		['kubejs:computer_keyboard', 1,
			[['#c:circuits/lv', 2], ['kubejs:integrated_circuit', 1], ['kubejs:transistor', 4],
				['kubejs:capacitor', 2], ['kubejs:keyboard_membrane', 1], ['kubejs:nylon_6', 4]],
			null, 300],

		// 整机：机箱 + 屏幕 + 键盘，30mB 液态焊锡走流体仓（焊锡来源见 unbound_solder.js）
		['kubejs:space_integrated_computer', 1,
			[['kubejs:computer_chassis', 1], ['kubejs:computer_screen', 1], ['kubejs:computer_keyboard', 1]],
			['kubejs:liquid_solder', 30], 400]
	]

	var failed2 = []
	var n2 = 0
	peripheral.forEach(function (p) {
		var out = p[0], outN = p[1], mats = p[2], fl = p[3], time = p[4]
		try {
			var ings = []
			mats.forEach(function (m) {
				ings.push(m[0].charAt(0) === '#' ? { tag: String(m[0]).substring(1), count: m[1] } : { item: m[0], count: m[1] })
			})
			var json = {
				type: 'ltxi:assembling',
				craft_time: time,
				ingredients: ings,
				item_results: [{ count: outN, id: out }]
			}
			if (fl != null) {
				json.fluid_ingredients = [{ fluid: fl[0], amount: fl[1] }]
			}
			event.custom(json).id('ltxi:assembling/' + out.replace(':', '_'))
			// 2026-12-11 23:28 补漏：同步复制一份到精英电路芯片自动装配机
			eliteAuto(event, json, 'ltxi:assembling/' + out.replace(':', '_'))
			n2++
		} catch (e) {
			failed2.push(out + ': ' + e)
		}
	})

	if (failed2.length > 0) {
		console.error('[航天电脑] 外设配方失败 ' + failed2.length + ' 条：' + failed2.join(' | '))
	}
	console.info('[航天电脑] 外设 2 件 + 中间件 2 件 + 整机 1 件 → 电路芯片装配机：成功 ' + n2 + ' 条'
		+ '（液晶面板10s / 薄膜电路6s / 屏幕30s / 键盘15s / 整机20s）')
})
