// ============================================================
// 板材辊压机配方（KubeJS server，/reload 热更新）
//   2026-12-11：MMCR 多方块·通用基础冲压机（unboundmm:plate_roller）已删除，
//   本文件仅保留配方池注册（作为 MBD2 基础/高级冲压机镜像的数据源）。
//   旧结构定义段已随机器删除。
//   配方原则：材料用量 = 工作台配方 ÷2（向上取整），产出不变
//   板材三档统一（用户定稿 2026-11-23）：
//   板只允许三条路 —— 工作台锤压（最贵）、IE 金属冲压机（中）、辊压（最省）
//   全部原工作台配方已删除，防止绕过机器直出板
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	const POOL = 'unboundmm:plate_roller'
	// 2026-12-02 开放超频后，配方数值统一做「超频预补偿」：
	//   1 个能量口会让时长×0.5、功率×2，所以这里先把时长×2、功率÷2，
	//   结算后正好回到本文件注释里写的基准（8 秒/条、28 FE/t）。
	//   再接第 2 个能量口才真正翻倍：4 秒/条、56 FE/t。
	const OC = 2
	const TICK = 160  // 8 秒/配方
	const FE = 180     // 基础阶级功率（v2.1：40→28，对标 IE 金属压机 T3 解锁线）

	// 板材配方表：材料 = 工作台配方 ÷2（ceil），产出与工作台一致
	// [产出id, 产出数, [[配料, 数量]...]]
	const plates = [
		// —— 金属/结构板材 ——
		['unbound:copper_sheet', 3, [['minecraft:copper_ingot', 2]]],        // 原 3 铜→3
		// hull_plate（蒙皮板）：2026-11-28 用户定稿已从辊压表移除
		//   改名「航天级复合合金材料板」，唯一来源 = 本机（MMCR 基础冲压机）
		//   航天级复合材料锭 + 板模具 → 1 板（见下方特例段）
		['unbound:phosphor_bronze_plate', 2, [['minecraft:copper_ingot', 1], ['unbound:red_phosphorus', 1]]],
		['unbound:sealed_lead_plate', 2, [['unbound:lead_ingot', 1], ['unbound:sulfur', 1]]],
		['unbound:osmiridium_plate', 2, [['unbound:osmiridium_ingot', 1], ['unbound:hull_plate', 1]]],
		['unbound:dense_plate', 2, [['unbound:dense_ingot', 1], ['unbound:weeping_glass', 1]]],
		['unbound:orbital_plate', 8, [['unbound:hull_plate', 2], ['unbound:tetrataenite_ingot', 1], ['unbound:wiring', 1], ['unbound:optical_glass', 1]]],
		['unbound:anchor_plate', 4, [['unbound:void_pebble', 4], ['unbound:void_shard', 1]]],
		['unbound:faceted_plate', 2, [['unbound:facet_crystal', 1], ['unbound:resonant_shard', 1]]],
		['unbound:slag_plate', 2, [['unbound:gold_film', 1], ['unbound:slag_shell', 1]]],
		['unbound:banded_plate', 3, [['unbound:hematite_plate', 1], ['minecraft:leather', 1]]],
		['unbound:cap_plate', 3, [['unbound:mycel_felt', 1], ['unbound:croaker_cap', 1]]],
		['unbound:crater_plate', 2, [['minecraft:iron_nugget', 1], ['unbound:crater_shell', 1]]],
		['unbound:imaging_plate', 1, [['unbound:copper_sheet', 1], ['unbound:optical_glass', 1], ['unbound:mirror_coating', 1], ['unbound:fire_opal', 1]]],
		// —— 聚合物板（固体成型，替代熔炼） ——
		['unbound:polymer_sheet', 1, [['unbound:azotosome_film', 1]]],
		['unbound:polymer_sheet', 1, [['unbound:benzene_cocrystal', 1]]]
		// 树脂基板已单列到循环外（2026-11-24：必须带板模具，见下方 "树脂基板" 段）
	]

	let n = 0
	plates.forEach(p => {
		const req = p[2].map(i => ({
			type: 'minecraft:item', io: 'input',
			item: { item: i[0] },
			count: i[1]
		}))
		req.push({
			type: 'minecraft:item', io: 'output',
			stack: { id: p[0], count: p[1] }
		})
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(FE / OC)) })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: req
		})
		n++
	})
	console.info('[板材辊压机] 注册板材配方：' + n + ' 条（材料减半，28 FE/t 基准，能量口逐口超频）')

	// ========================================================
	// 树脂基板（kubejs:resin_board）—— 2026-11-26 用户定稿：配方迁移
	//   旧：树脂 ×2 + 板模具（辊压机）/ 树脂 ×4 + 板模具（IE 冲压机）
	//   现：木台阶 →(锯木机) 绝缘电路切片 →(装配台 3 树脂) 覆膜切片
	//       →(任意合金炉烤制定型) 树脂基板
	//       → 见 server_scripts/unbound_coated_slice.js（唯一来源）
	//   ⚠ 两条机器配方已删除，此处不再注册任何 resin_board 产出
	// ========================================================

	// ========================================================
	// 复合合金锭 辊压配方 —— 2026-11-25 已移除
	//   旧路线：高强度铁合金锭 + 康铜 + 生动合金锭 →(辊压机) 1 材料
	//   现路线：三种粉 →(工作台) 材料坯 →(IE 电弧炉) 3 材料
	//   见 server_scripts/unbound_composite_alloy.js（只保留粉→坯→电弧炉一条链）
	// ========================================================

	// ========================================================
	// v2.4 IE 金属冲压机配方转移（用户定稿 2026-11-23）
	//   · 冲压机机器保留，但配方重注册为昂贵应急版：输入 ×3（板/线/杆=3锭、齿轮=8锭）
	//   · 辊压机镜像全部冲压配方：模具作为"输入1+输出1"（不消耗），板类 1锭→2板（高产出）
	//     能耗按 IE 原配方 energy 换算（fe_per_tick = ceil(energy/160)，总耗电不变）
	//   · 产出 tag → 具体物品映射；未安装金属的 tag 因 tag_empty 条件不会加载，自然跳过
	// ⚠ Rhino：循环内一律 var；先收集、循环外再改配方表
	// ========================================================
	if (Platform.mods['immersiveengineering'] != null) {
		var TAG_OUT = {
			'c:plates/aluminum': 'immersiveengineering:plate_aluminum',
			'c:plates/constantan': 'immersiveengineering:plate_constantan',
			'c:plates/copper': 'immersiveengineering:plate_copper',
			'c:plates/electrum': 'immersiveengineering:plate_electrum',
			'c:plates/gold': 'immersiveengineering:plate_gold',
			'c:plates/iron': 'immersiveengineering:plate_iron',
			'c:plates/lead': 'immersiveengineering:plate_lead',
			'c:plates/nickel': 'immersiveengineering:plate_nickel',
			'c:plates/silver': 'immersiveengineering:plate_silver',
			'c:plates/steel': 'immersiveengineering:plate_steel',
			'c:rods/aluminum': 'immersiveengineering:stick_aluminum',
			'c:rods/iron': 'immersiveengineering:stick_iron',
			'c:rods/steel': 'immersiveengineering:stick_steel',
			'c:rods/netherite': 'immersiveengineering:stick_netherite',
			'c:wires/aluminum': 'immersiveengineering:wire_aluminum',
			'c:wires/copper': 'immersiveengineering:wire_copper',
			'c:wires/electrum': 'immersiveengineering:wire_electrum',
			'c:wires/lead': 'immersiveengineering:wire_lead',
			'c:wires/steel': 'immersiveengineering:wire_steel',
		'c:gears/iron': 'enderio:iron_gear',
		// ⚠ c:gears/copper 已移除（2026-11-29）：铜齿轮→航天级合金齿轮，
		//   唯一获取 = 基础冲压机（2 航天锭 + 齿轮模具 → 2 齿轮），IE 冲压/合金炉/电弧/交易全封
		'c:gears/dark_steel': 'enderio:dark_bimetal_gear',
		'c:gears/energized': 'enderio:energized_gear',
		'c:gears/vibrant': 'enderio:vibrant_gear'
		}
		var collected = []
		event.forEachRecipe({ type: 'immersiveengineering:metal_press' }, function (r) {
			var j = r.json
			if (!j.has('input') || !j.has('mold') || !j.has('result')) return
			var inp = j.get('input').getAsJsonObject()
			var bp = inp.has('basePredicate') ? inp.get('basePredicate').getAsJsonObject() : inp
			var unit = null
			if (bp.has('tag')) unit = { tag: bp.get('tag').getAsString() }
			else if (bp.has('item')) unit = { item: bp.get('item').getAsString() }
			if (unit == null) return
			var n0 = inp.has('count') ? inp.get('count').getAsInt() : 1
			var mold = j.get('mold').getAsString()
			// 立方体模具配方不参与镜像/加价转写（用户定稿：坯体只能冲压机压）
			if (mold == 'kubejs:cube_mold') return
			// 2026-12-06 弹壳模具同理：子弹（铜板）与铜管（铜锭）两条并行，
			//   统一在下方手写注册，避免被"3 锭加价转写"变成 3 铜锭而挤占铜锭路径
			if (mold == 'immersiveengineering:mold_bullet_casing') return
			var res = j.get('result').getAsJsonObject()
			var out = null, outN = 1, resTag = null
			if (res.has('id')) out = res.get('id').getAsString()
			else if (res.has('tag')) resTag = res.get('tag').getAsString()
			else if (res.has('basePredicate') && res.get('basePredicate').getAsJsonObject().has('tag'))
				resTag = res.get('basePredicate').getAsJsonObject().get('tag').getAsString()
			if (resTag != null) out = TAG_OUT[resTag]
			if (out == null) return
			if (res.has('count')) outN = res.get('count').getAsInt()
			var e = j.has('energy') ? j.get('energy').getAsInt() : 2400
			collected.push({ unit: unit, n0: n0, mold: mold, out: out, outN: outN, resTag: resTag, e: e })
		})

	// a) 辊压机镜像（低造价高产出）：板类 1锭→2板，齿轮 4锭→1（半价于应急版 8锭）；
	//    其余原产出；模具不消耗
	//    ⚠ 模具硬性规则（2026-11-23 用户）：任何配方都不得消耗模具。
	//      辊压机里模具 = input×1 + output×1（净零，相当于工具槽）；
	//      IE 冲压机的 mold 字段本身不进消耗品，也不消耗。
	//    ⚠ 齿轮模具镜像（2026-11-29 用户"冲压机加齿轮模具"）：齿轮原生 4锭，
	//      tag 输入必须按 n0 计数，不能沿用板类写死的 1 锭
	var nRoll = 0
	collected.forEach(function (c) {
		var outN = c.mold.indexOf('_plate') >= 0 ? c.outN * 2 : c.outN
		// 2026-12-16 用户定稿：无限双金属齿轮（enderio:iron_gear）用量特判
		//   基础/高级冲压机（POOL 镜像）：2 铁锭；IE 金属冲压机：3 铁锭（见下方 b 段）。
		//   其它齿轮仍按原版 n0（4 锭）走，不受影响。
		var tagN = c.out === 'enderio:iron_gear' ? 2 : (c.mold.indexOf('_gear') >= 0 ? c.n0 : 1)
		var req = [
			c.unit.tag
				? { type: 'minecraft:item', io: 'input', item: { tag: c.unit.tag }, count: tagN }
				: { type: 'minecraft:item', io: 'input', item: { item: c.unit.item }, count: c.n0 },
				{ type: 'minecraft:item', io: 'input', item: { item: c.mold }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: c.out, count: outN } },
				{ type: 'minecraft:item', io: 'output', stack: { id: c.mold, count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.ceil(c.e / (TICK * OC))) }
			]
			global.poolApi.regPoolRecipe(event, { type: 'mmcr:machine_recipe', recipe_pool: POOL, tick_time: TICK * OC, requirements: req })
			nRoll++
		})

		// b) 冲压机应急版：原生配方删除 → 重注册（机器保留，性价比差）
		//    造价分档（用户定稿 2026-11-23）：板类 2锭 / 杆 3锭 / 齿轮 8锭
		//    ⚠ 2026-12-16 用户定稿：线模具（mold_wire）1:1 —— 1 锭 → 1 线，
		//      不再走"线·杆 3 锭"档（result 无 count 时默认 1 根，正好 1:1）
		//    （工作台锤压更贵：3锭+锤→1板，见下方 c 段）
		event.remove({ type: 'immersiveengineering:metal_press' })
		var nPress = 0
		collected.forEach(function (c) {
			// 2026-12-16 用户定稿：无限双金属齿轮（enderio:iron_gear）IE 冲压 = 3 铁锭
		//   （原齿轮档 c.n0*2 = 8 锭；基础/高级冲压机侧已在 a 段特判为 2 锭）
		var upN = c.out === 'enderio:iron_gear' ? 3 : (c.mold.indexOf('_gear') >= 0 ? c.n0 * 2 : (c.mold.indexOf('_plate') >= 0 ? 2 : (c.mold.indexOf('_wire') >= 0 ? 1 : Math.max(3, c.n0 * 3))))
			var resObj = c.resTag != null ? { tag: c.resTag } : { id: c.out, count: c.outN }
			global.poolApi.regPoolRecipe(event, {
				type: 'immersiveengineering:metal_press',
				energy: c.e,
				input: { basePredicate: c.unit.tag ? { tag: c.unit.tag } : { item: c.unit.item }, count: upN },
				mold: c.mold,
				result: resObj
			})
			nPress++
		})
		console.info('[辊压机×IE] 冲压机配方转移完成：辊压机 ' + nRoll + ' 条（板类1锭→2板，齿轮4锭→1）+ 冲压机应急版 ' + nPress + ' 条（板2锭/线杆3锭/齿轮8锭）')

		// ★ 钢/银螺栓 · IE 冲压机应急版（2026-11-26 补，用户反馈）
		//   螺栓模具本身是【装配台·模具蓝图】(IE 阶段就能做)，所以螺栓不能只锁在
		//   3×3×3 辊压机里，否则 T1 电路（钢螺栓×2）在 IE 阶段直接断链。
		//   配方：2 锭 + 螺栓模具 → 4 根螺栓（2400FE，模具不消耗）
		//   三档关系：辊压机 1锭→4根（省料） ＞ 冲压机 2锭→4根（应急）＞ 无工作台路线
		//   ⚠ 必须写在上面 remove({type:'immersiveengineering:metal_press'}) 之后
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/steel' }, count: 2 },
			mold: 'kubejs:bolt_mold',
			result: { id: 'kubejs:steel_bolt', count: 4 }
		})
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/silver' }, count: 2 },
			mold: 'kubejs:bolt_mold',
			result: { id: 'kubejs:silver_bolt', count: 4 }
		})
		console.info('[辊压机×IE] 螺栓冲压应急版：2 钢锭/银锭 + 螺栓模具 → 4 根（2400FE，模具不消耗）')

		// ★ 金线 · IE 冲压机版（2026-11-28 补，用户反馈金线没有冲压路线）
		//   ⚠ 2026-12-16 用户定稿：线模具 1 锭 = 1 线。原为 1 锭 → 2 根，改为 1:1。
		//   与剪线钳路线（金板+剪线钳→1）平行：冲压省料（锭比板便宜），剪线钳就地取材
		//   ⚠ 必须写在上面 remove({type:'immersiveengineering:metal_press'}) 之后
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/gold' }, count: 1 },
			mold: 'immersiveengineering:mold_wire',
			result: { id: 'kubejs:gold_wire', count: 1 }
		})
		console.info('[辊压机×IE] 金线冲压配方：1 金锭 + 线模具 → 1 金线（1:1，2400FE）')

		// ★ 金线 · MMR 辊压机镜像版（2026-11-28 补：用户反馈辊压机里没有金线）
		//   按镜像规则（低造价高产出）：1 金锭 + 线模具（进+出净零）→ 2 金线
		//   能耗与镜像统一：2400FE / 160t = 15 FE/t
		//   ⚠ 必须在 POOL 辊压机配方注册区之后、且模具不消耗（用户硬性规则）
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/gold' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_wire' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:gold_wire', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_wire', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.ceil(2400 / (TICK * OC))) }
			]
		})
		console.info('[辊压机×IE] 金线辊压机配方：1 金锭 + 线模具 → 2 金线（15 FE/t × 160t）')

		// ★ 复合合金锭 · 冲压机版 —— 2026-11-25 已移除
		//   旧：3 高强度铁合金锭 + 板模具 → 1 材料（应急路线）
		//   现：材料只走 三粉 →(工作台) 坯 →(IE 电弧炉)，见 unbound_composite_alloy.js

		// ★ 高强度铁合金板（kubejs:hs_iron_alloy_plate，2026-11-24 用户定稿）
		//   2 锭 + 板模具 → 1 板（2400FE，与 IE 原生板同规格）
		//   ⚠ 必须放在上面 remove({type:'immersiveengineering:metal_press'}) 之后：
		//      写在独立脚本里会因加载顺序被那句整类型删除一并清掉
		if (Platform.mods['enderio_evolution'] != null) {
			global.poolApi.regPoolRecipe(event, {
				type: 'immersiveengineering:metal_press',
				energy: 2400,
				input: { basePredicate: { tag: 'c:ingots/construction_alloy' }, count: 2 },
				mold: 'immersiveengineering:mold_plate',
				result: { id: 'kubejs:hs_iron_alloy_plate', count: 1 }
			})
			console.info('[辊压机×IE] 高强度铁合金板冲压配方：2 锭 + 板模具 → 1 板')
		}

		// ★ 现代化多层复合合金材料板（kubejs:composite_alloy_plate，2026-11-25）
		//   2 材料 + 板模具 → 1 板（4800FE：材料本身已是电弧炉产物，给高一档能耗）
		//   ⚠ 同样必须在 remove({type:'immersiveengineering:metal_press'}) 之后注册
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 4800,
			input: { basePredicate: { item: 'kubejs:composite_alloy_ingot' }, count: 2 },
			mold: 'immersiveengineering:mold_plate',
			result: { id: 'kubejs:composite_alloy_plate', count: 1 }
		})
		console.info('[辊压机×IE] 现代化复合合金材料板冲压配方：2 材料 + 板模具 → 1 板')

		// ★ 树脂基板冲压配方 —— 2026-11-26 用户定稿：已删除
		//   旧：树脂×4 + 板模具 →(IE 冲压机) 1 板（2400FE）
		//   现：树脂基板只由「覆膜绝缘电路切片 →任意合金炉」产出
		//       → 见 server_scripts/unbound_coated_slice.js

		// ★ 阴电芯 / 阳电芯（kubejs:cathode_cell / anode_cell）
		//   真空管的阴极与阳极，取代原配方里的红石粉（阴）与铜线（阳）
		//   2026-12-16 用户定稿：改用专用「电极模具」kubejs:electrode_mold
		//     （原先借用线缆模具 mold_wire，易与线缆配方混淆；现独立模具）
		//   唯一来源 = 冲压机 + 电极模具，1 锭 → 2 根、2400FE
		//   阴：镍锭（真实电子管阴极材料）  阳：铜锭
		//   ⚠ 必须在上面 remove({type:'immersiveengineering:metal_press'}) 之后注册
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/nickel' }, count: 1 },
			mold: 'kubejs:electrode_mold',
			result: { id: 'kubejs:cathode_cell', count: 2 }
		})
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/copper' }, count: 1 },
			mold: 'kubejs:electrode_mold',
			result: { id: 'kubejs:anode_cell', count: 2 }
		})
		console.info('[辊压机×IE] 阴阳电芯冲压配方：镍锭→阴电芯×2 / 铜锭→阳电芯×2（电极模具，2400FE）')

		// ★ 铜管（unbound:copper_tube）· 双冲压机版（2026-12-06 用户定稿）
		//   2 铜锭 + 弹壳模具(mold_bullet_casing) → 1 根，2400FE
		//   ⚠ 模具冲突实证（反编译 MetalPressRecipe）：
		//     matches() 只跑 input.test(input)，**不看数量**；findRecipe() 取模具桶里
		//     第一个匹配的配方返回 → 同模具 + 同铜锭，永远只可能有一条生效。
		//   解法（双保险）：
		//     ① 本文件 forEachRecipe 里 `mold == mold_bullet_casing` 直接 skip，
		//        原生子弹配方不再进入镜像/加价转写（否则会被写成 3 铜锭，挤占铜锭）；
		//     ② 下方手写重建子弹为「1 铜板 + 弹壳模具 → 2 空弹壳」，铜板 = 铜锭 1:1 冲压。
		//     ③ 另留数据包同名覆盖 kubejs/data/immersiveengineering/recipe/metalpress/
		//        bullet_casing.json 作为 JEI 数据源一致性保障（内容同样是铜板版）。
		//   结果：铜锭 → 铜管，铜板 → 子弹，同一模具下两条路径互不抢占。
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:ingots/copper' }, count: 2 },
			mold: 'immersiveengineering:mold_bullet_casing',
			result: { id: 'unbound:copper_tube', count: 1 }
		}).id('unboundmm:press/copper_tube')
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/copper' }, count: 2 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_bullet_casing' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'unbound:copper_tube', count: 1 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_bullet_casing', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(2400 / (TICK * OC))) }
			]
		})
		console.info('[辊压机×IE] 铜管冲压：2 铜锭 + 弹壳模具 → 1 根（IE 2400FE / MMCR 同规格，模具不消耗）')

		// ★ 空弹壳（IE 原生子弹配方重建，2026-12-06 用户定稿）
		//   原：1 铜锭 + 弹壳模具 → 2 空弹壳
		//   现：1 铜板 + 弹壳模具 → 2 空弹壳（铜板 = 铜锭 1:1 冲压，成本不变）
		//   原因：弹壳模具同一时间只允许一条铜锭配方（见上方冲突实证），铜锭让给铜管。
		//   本条也在 forEachRecipe 里被跳过，不会被"3 锭加价转写"。
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { tag: 'c:plates/copper' }, count: 1 },
			mold: 'immersiveengineering:mold_bullet_casing',
			result: { id: 'immersiveengineering:empty_casing', count: 2 }
		}).id('unboundmm:press/empty_casing')
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:plates/copper' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_bullet_casing' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:empty_casing', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_bullet_casing', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(2400 / (TICK * OC))) }
			]
		})
		console.info('[辊压机×IE] 空弹壳：1 铜板 + 弹壳模具 → 2 发（铜板路径，不与铜管抢铜锭）')

		// ★ 纯净矿坯体 · 双冲压机版（2026-11-28 用户定稿：IE冲压机 + MMCR通用基础冲压机 都要有）
		//   9 干净粉 + 立方体模具(kubejs:cube_mold) → 坯体 ×1（4800FE / 160t = 30 FE/t）
		//   ⚠ 模具不消耗（硬性规则）：模具 = 输入×1 + 输出×1
		//   ⚠ 必须写在这里（remove({type:'metal_press'}) 之后），写到
		//     unbound_purified_billet.js 会被那句整类型删除一并清掉
		var BILLET_METALS = ['iron', 'gold', 'copper', 'lead', 'uranium',
			'nickel', 'silver', 'aluminum', 'cobalt',
			// 2026-12-11：锰退出坯体体系，锰粉只能进 S3 锰线
			'tungsten', 'vanadium', 'yttrium', 'tellurium',
			// 2026-12-06：钛坯体保留，原料锁 c:dusts/titanium = LTX 纯净钛粉（unbound:titanium_dust）
			//   不得吃 c:dusts/ilmenite（钛铁矿粉，走金红石产线）
			'titanium',
			// 2026-12-10：铌退出坯体体系（startup 侧已不再注册 purified_billet_niobium），
			//   此处若仍列 'niobium' 会生成指向不存在物品的配方 → KubeJS 报错，务必保持同步
			'osmium']
		BILLET_METALS.forEach(function (k) {
			// IE 冲压机版（与 MMCR 版并存，2026-11-28 用户定稿：两边都要有）
			global.poolApi.regPoolRecipe(event, {
				type: 'immersiveengineering:metal_press',
				energy: 4800,
				input: { basePredicate: { tag: 'c:dusts/' + k }, count: 9 },
				mold: 'kubejs:cube_mold',
				result: { id: 'kubejs:purified_billet_' + k, count: 1 }
			})
			// MMCR 通用基础冲压机版
			var req = [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/' + k }, count: 9 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:cube_mold' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:purified_billet_' + k, count: 1 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:cube_mold', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
			]
			global.poolApi.regPoolRecipe(event, {
				type: 'mmcr:machine_recipe',
				recipe_pool: POOL,
				tick_time: TICK * OC,
				requirements: req
			})
		})
		console.info('[冲压机] 纯净矿坯体配方：9 粉 + 立方体模具 → 坯体 ×1（17 种，4800FE/8秒，IE冲压机 + MMCR冲压机 双版本，模具不消耗）')

		// ★ 四氟乙烯块 · 双冲压机版（2026-12-04 用户定稿：IE冲压机 + MMCR通用基础冲压机 都要有）
		//   4 四氟乙烯条 + 立方体模具(kubejs:cube_mold) → 四氟乙烯块 ×1
		//   ⚠ 模具不消耗（硬性规则）：MMCR 侧 = 输入×1 + 输出×1 净零；IE 侧 mold 字段本身不进消耗品
		//   ⚠ 写在 remove({type:'metal_press'}) 之后，且 cube_mold 在 collected 镜像里被跳过，
		//     不会被"加价转写"覆盖，也不会被整类型删除清掉
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 4800,
			input: { basePredicate: { item: 'kubejs:tetrafluoroethylene_rod' }, count: 4 },
			mold: 'kubejs:cube_mold',
			result: { id: 'kubejs:tetrafluoroethylene_block', count: 1 }
		}).id('unboundmm:press/tetrafluoroethylene_block')
		var tfeBlockReq = [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:tetrafluoroethylene_rod' }, count: 4 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:cube_mold' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:tetrafluoroethylene_block', count: 1 } },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:cube_mold', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
		]
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: tfeBlockReq
		}).id('unboundmm:plate_roller/tetrafluoroethylene_block')
		console.info('[冲压机] 四氟乙烯块：4 条 + 立方体模具 → 块 ×1（4800FE/8秒，IE冲压机 + MMCR冲压机 双版本，模具不消耗）')

		// ★ 现代化多层复合合金 材料棒 / 材料环 · 冲压机专属（2026-11-25 用户定稿）
		//   材料(锭) + 杆模具 → 棒 ×2（同 IE 原生 rod：1 锭 → 2 杆，2400FE）
		//   材料(锭) + 环模具 → 环 ×2（环模具自制 kubejs:ring_mold，2400FE）
		//   ★ 硬规则：棒/环「只」能在 IE 冲压机压，不进 MMCR 辊压机、不给工作台配方
		//     （它们名字带「复合」，按 2026-11-25 定稿规则不给锤压）
		//   ⚠ 必须写在这里（remove({type:'metal_press'}) 之后），写到
		//     unbound_composite_alloy.js 会被那句整类型删除一并清掉
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { item: 'kubejs:composite_alloy_ingot' }, count: 1 },
			mold: 'immersiveengineering:mold_rod',
			result: { id: 'kubejs:composite_alloy_rod', count: 2 }
		})
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { item: 'kubejs:composite_alloy_ingot' }, count: 1 },
			mold: 'kubejs:ring_mold',
			result: { id: 'kubejs:composite_alloy_ring', count: 2 }
		})
		console.info('[辊压机×IE] 复合材料棒/环：1 材料 + 杆模具 → 棒 ×2 / 1 材料 + 环模具 → 环 ×2（2400FE，仅冲压机）')

		// ★ 钛棒 / 钛环 · MMCR 冲压机（2026-12-06 用户修正：高级材料只许走 MMCR，不许走 IE 任何机器）
		//   钛锭(tag c:ingots/titanium) + 杆模具(immersiveengineering:mold_rod) → 钛棒 ×2
		//   钛锭(tag c:ingots/titanium) + 环模具(kubejs:ring_mold)            → 钛环 ×2
		//   ⚠ 杆模具用 IE 原生 mold_rod；kubejs:rod_mold 是四氟乙烯条专用长条腔，别混用
		//   ⚠ 模具不消耗：模具 = 输入×1 + 输出×1（模具只是物品，机器是 MMCR 不是 IE）
		//   ⚠ 数值走本文件的超频预补偿：tick_time = TICK*OC = 320 → 结算 160t(8秒) / 28 FE·t
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/titanium' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_rod' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:titanium_rod', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_rod', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: FE / OC }
			]
		}).id('unboundmm:plate_roller/titanium_rod')
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: TICK * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/titanium' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:ring_mold' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:titanium_ring', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:ring_mold', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: FE / OC }
			]
		}).id('unboundmm:plate_roller/titanium_ring')
		console.info('[冲压机] 钛棒/钛环：1 钛锭 + 杆模具 → 钛棒 ×2 / 1 钛锭 + 环模具 → 钛环 ×2（MMCR 冲压机，8秒，模具不消耗）')

		// ★ 航天级复合合金材料板（原蒙皮板 unbound:hull_plate，2026-11-28 用户定稿）
		//   航天级复合材料锭(kubejs:aerospace_composite_ingot) + 板模具 → 1 板，12 秒（240t）
		//   ⚠ 模具不消耗（硬性规则）：模具 = 输入×1 + 输出×1
		//   ⚠ 唯一获取途径：原合金炉 / 辊压 / 锤压 / 工作台 / 村民交易（已换 IE 铁机械零件）全删
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: 240 * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:aerospace_composite_ingot' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_plate' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'unbound:hull_plate', count: 1 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_plate', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
			]
		})
		console.info('[基础冲压机] 航天级复合合金材料板：1 航天级复合材料锭 + 板模具 → 1 板（240t=12秒，7200FE，模具不消耗，唯一来源）')

		// ★ 航天级复合合金棒（2026-12-10 二轮新增材料）
		//   1 航天级复合材料锭 + 杆模具（净零）→ 2 棒，12 秒（240t）
		//   ⚠ 模具不消耗：input×1 + output×1；与材料板/齿轮同一档工艺
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: 240 * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:aerospace_composite_ingot' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_rod' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:aerospace_composite_rod', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_rod', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
			]
		}).id('unboundmm:plate_roller/aerospace_composite_rod')
		console.info('[基础冲压机] 航天级复合合金棒：1 航天级复合材料锭 + 杆模具 → 2 棒（240t=12秒，模具不消耗）')

		// ★ 航天级合金齿轮（原铜齿轮 unbound:copper_gear 换皮，2026-11-29 用户定稿）
		//   2 航天级复合材料锭 + 齿轮模具 → 2 齿轮，12 秒（240t）
		//   ⚠ 唯一获取途径：IE 冲压镜像/应急版（TAG_OUT 已删）/ EIO 合金炉 / MMCR 电弧 /
		//     工作台（原包配方早已删）/ 村民交易（chainwright 已换 IE 铁机械零件）全封
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: 240 * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:aerospace_composite_ingot' }, count: 2 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_gear' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'unbound:copper_gear', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_gear', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
			]
		})
		console.info('[基础冲压机] 航天级合金齿轮：2 航天级复合材料锭 + 齿轮模具 → 2 齿轮（240t=12秒，7200FE，模具不消耗，唯一来源）')

		// ★ 板岩钢齿轮 ltxi:slatesteel_gear（2026-12-05 用户：冲压机模具配方，只需要 2 个锭）
		//   规格完全对齐上面的航天级合金齿轮：2 锭 + 齿轮模具 → 2 齿轮，12 秒（240t）
		//   ⚠ 模具不消耗：input×1 + output×1（净零）
		//   对照：ltxi 原工作台配方 = 4 板岩钢锭 + 4 铁粒 → 1 齿轮（保留为更贵的手搓档）
		//   下游：unbound_rocket_components.js 涡轮泵 / unbound_basic_assembler_recipes.js 机械臂
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: 240 * OC,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: 'ltxi:slatesteel_ingot' }, count: 2 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_gear' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'ltxi:slatesteel_gear', count: 2 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_gear', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: Math.max(1, Math.round(30 / OC)) }
			]
		})
		console.info('[基础冲压机] 板岩钢齿轮：2 板岩钢锭 + 齿轮模具 → 2 齿轮（240t=12秒，7200FE，模具不消耗）')

		// c) 工作台锤压（所有板的唯一手搓路线，用户定稿 2026-11-23）
		//    IE 原生 shapeless = 1锭+锤→1板 → 改为 3锭+锤→1板
		//    三档递进：锤压 3锭/板 > 冲压机 2锭/板 > 辊压机 1锭→2板
		var HAMMER = 'immersiveengineering:hammer'
		var addHammer = function (out, stacks, count) {
			var ing = []
			stacks.forEach(function (s) {
				for (var i = 0; i < s[1]; i++) ing.push(s[0])
			})
			ing.push(HAMMER)
			event.shapeless(Item.of(out, count), ing)
		}
		var HAMMER_METALS = ['aluminum', 'constantan', 'copper', 'electrum', 'gold', 'iron', 'lead', 'nickel', 'silver', 'steel', 'uranium']
		var nHammer = 0
		HAMMER_METALS.forEach(function (m) {
			// ⚠ 1.21.1 配方 id 含子目录：immersiveengineering:crafting/plate_X_hammering
			event.remove({ id: 'immersiveengineering:crafting/plate_' + m + '_hammering' })
			event.remove({ id: 'immersiveengineering:plate_' + m + '_hammering' })
			// 兜底：同产出物的无序合成配方一并清掉（防版本改 id 漏删）
			try {
				event.remove({ type: 'minecraft:crafting_shapeless', output: 'immersiveengineering:plate_' + m })
			} catch (e) { }
			addHammer('immersiveengineering:plate_' + m, [['#c:ingots/' + m, 3]], 1)
			nHammer++
		})

		//    unbound 锭板：同样 3锭+锤→1板（原工作台 3铜→3板 已删）
		//    hull_plate（蒙皮板）：2026-11-28 用户定稿不给锤压 —— 唯一来源 = MMCR 基础冲压机
		var UB_INGOT_PLATES = [
			['copper_sheet', [['#c:ingots/copper', 3]], 1]
		]
		UB_INGOT_PLATES.forEach(function (p) {
			event.remove({ id: 'unbound:' + p[0] })
			addHammer('unbound:' + p[0], p[1], p[2])
			nHammer++
		})

		//    unbound 复合板：只把原工作台配方改成「必须带锤」，材料与产出不变
		//    （这些板不是锭压板，冲压机无对应模具，机器路线走辊压机）
		var UB_COMPOSITE_PLATES = [
			['phosphor_bronze_plate', [['minecraft:copper_ingot', 1], ['unbound:red_phosphorus', 1]], 2],
			['sealed_lead_plate', [['unbound:lead_ingot', 1], ['unbound:sulfur', 1]], 2],
			['osmiridium_plate', [['unbound:osmiridium_ingot', 1], ['unbound:hull_plate', 1]], 2],
			['dense_plate', [['unbound:dense_ingot', 1], ['unbound:weeping_glass', 1]], 2],
			['orbital_plate', [['unbound:hull_plate', 1], ['unbound:tetrataenite_ingot', 1], ['unbound:wiring', 1], ['unbound:optical_glass', 1]], 8],
			['anchor_plate', [['unbound:void_pebble', 4], ['unbound:void_shard', 1]], 4],
			['faceted_plate', [['unbound:facet_crystal', 1], ['unbound:resonant_shard', 1]], 2],
			['slag_plate', [['unbound:gold_film', 1], ['unbound:slag_shell', 1]], 2],
			['banded_plate', [['unbound:hematite_plate', 1], ['minecraft:leather', 1]], 3],
			['cap_plate', [['unbound:mycel_felt', 1], ['unbound:croaker_cap', 1]], 3],
			['crater_plate', [['minecraft:iron_nugget', 1], ['unbound:crater_shell', 1]], 2],
			['imaging_plate', [['unbound:copper_sheet', 1], ['unbound:optical_glass', 1], ['unbound:mirror_coating', 1], ['unbound:fire_opal', 1]], 1]
		]
		UB_COMPOSITE_PLATES.forEach(function (p) {
			event.remove({ id: 'unbound:' + p[0] })
			addHammer('unbound:' + p[0], p[1], p[2])
			nHammer++
		})
		console.info('[辊压机×IE] 工作台锤压配方统一完成：' + nHammer + ' 种板（IE金属板×11 + unbound锭板×2 = 3锭+锤→1板；unbound复合板×12 = 原配方+锤→原产出）')

		// d) 自检：旧配方是否真的删干净（旧 IE 锤压 id 以 _hammering 结尾；冲压机应只剩重注册的 24 条）
		try {
			var remainH = 0
			event.forEachRecipe({ id: /_hammering$/ }, function (r) { remainH++ })
			var remainP = 0
			event.forEachRecipe({ type: 'immersiveengineering:metal_press' }, function (r) { remainP++ })
			console.info('[辊压机×IE] 自检：旧锤压配方剩余 ' + remainH + ' 条（应为0）｜冲压机现存 ' + remainP + ' 条（应为26 = 24 条应急版 + 高强度铁合金板 + 四氟乙烯块）')
		} catch (err) {
			console.info('[辊压机×IE] 自检跳过：' + err)
		}
	}
})
