// ============================================================
// HTR 高温加工炉 · 电弧炉配方批量移植（2026-11-28 用户定稿）
//
//   ① 坯体配方移植：16 纯净矿坯 + 1 复合坯 的电弧炉配方 → HTR，
//      产量各 +1（纯净坯 10→11 锭，复合坯 3→4 锭）
//   ② 电弧炉「非合金」配方全部移植 HTR：dust_*（粉→锭）×N、
//      netherite_scrap（古代残骸→2 下界合金碎片）
//      —— 电弧炉之后只剩合金配方（康铜/琥珀金/殷钢/钢…）
//      —— ore_/raw_block_/raw_ore_ 已被矿链规则淘汰（2026-11-25），
//          不属于本次移植范围，跳过
//   ③ 新增 HTR 配方：高强度铁合金锭 + 康铜锭 + 生动合金锭 → 复合材料锭 ×1
//      （直烧捷径，不走坯；2026-11-28 二次修订：3→1，复杂合金锭产出=1 铁律）
//
//   能量换算（2026-12-06 电网平衡定稿）：
//     fe_per_tick = 256 FE/t（最低档·烧锭/基础加工）；tick 换算基准仍用 120，
//     即 tick_time = 原总能量 / 120（时长保持原样，不随功率改动而缩短）
//   输入支持 tag（ItemRequirement 底层 = 原版 Ingredient，字节码实证）；
//   输出 tag 用 Ingredient.of('#tag').getFirst() 解析成具体锭
//
//   ⚠ 文件名 zz 前缀 = 必须最后加载（要遍历到前面脚本注册的坯体电弧炉配方）
// ============================================================
ServerEvents.recipes(event => {
	var FPT = 256   // 2026-12-06 电网平衡：烧锭/基础档 256 FE/t（原 120）
	var TICK_BASE = 120   // tick 换算基准，保持原时长不变
	// 2026-11-28 用户定稿：所有粉→锭一律 3 秒 = 60t（不再区分普通/合金粉，
	//  钢/康铜/青铜/琥珀金等合金粉也批量处理；下界合金碎片是残骸→碎片，不算粉锭）

	var ports = []      // 普通移植（产量不变）
	var billets = []    // 坯体移植（产量 +1）

	event.forEachRecipe({ type: 'immersiveengineering:arc_furnace' }, function (r) {
		var id = String(r.getId())
		// 矿链规则淘汰的配方：不移植（它们已被 unbound_purified_billet.js 删除）
		if (/arcfurnace\/(ore_|raw_block_|raw_ore_)/.test(id)) return
		var j = r.json
		// 合金配方（有添加剂）留在电弧炉
		var adds = j.get('additives')
		if (adds != null && !adds.isEmpty()) return
		var entry = {
			id: id,
			inp: j.get('input'),
			res: j.get('results').get(0),
			energy: Number(j.get('energy')),
			time: Number(j.get('time'))
		}
		// 粉→锭：全部固定 60t（3 秒）
		// ⚠ getId() 不带 .json 后缀，正则不能写 \.json$
		if (/arcfurnace\/dust_[a-z_]+$/.test(id)) entry.energy = 60 * 120
		if (id.indexOf('purified_billet/') >= 0 || id == 'kubejs:composite_alloy/billet_arc') {
			billets.push(entry)
		} else {
			ports.push(entry)
		}
	})

	// ⚠ IE jar 配方经 KubeJS 读出的字符串可能带引号包裹（"\"c:dusts/xxx\""），必须清洗
	function cleanStr(v) {
		return String(v).replace(/"/g, '').trim()
	}

	// 兼容读取字段：JsonWrapper（.get）和普通 JS 对象（直接下标）都能取
	function fld(obj, key) {
		if (obj == null) return null
		if (typeof obj.get === 'function') return obj.get(key)
		return obj[key]
	}

	// 解析输出：item 直接用；tag → 取 tag 第一个具体物品
	function outId(spec) {
		if (spec == null) return null
		var bp = fld(spec, 'basePredicate') != null ? fld(spec, 'basePredicate') : spec
		if (fld(bp, 'item') != null) return cleanStr(fld(bp, 'item'))
		if (fld(bp, 'tag') != null) {
			var tag = cleanStr(fld(bp, 'tag'))
			var first = Ingredient.of('#' + tag).getFirst()
			var iid = String(first.getId())
			if (iid == 'minecraft:air' || iid == 'minecraft:barrier') return null   // 空 tag，跳过
			return iid
		}
		return null
	}

	// 输入 requirement：MMCR 的 item 字段 = 原版 Ingredient，tag 直接透传
	function inReq(inp) {
		var bp = fld(inp, 'basePredicate') != null ? fld(inp, 'basePredicate') : inp
		var cnt = fld(inp, 'count') != null ? Number(fld(inp, 'count')) : 1
		var ingr = {}
		if (fld(bp, 'item') != null) {
			ingr.item = cleanStr(fld(bp, 'item'))
		} else {
			ingr.tag = cleanStr(fld(bp, 'tag'))
		}
		return { type: 'minecraft:item', io: 'input', item: ingr, count: cnt }
	}

	function addHTR(p, plus) {
		var out = outId(p.res)
		if (out == null) {
			console.warn('[HTR移植] 跳过（输出无法解析）: ' + p.id)
			return
		}
		var n = Number(fld(p.res, 'count') != null ? fld(p.res, 'count') : 1) + plus
		// tick 可显式指定（坯体统一 10 秒 = 200t），否则按能量换算
		var tick = p.tick != null ? p.tick : Math.max(20, Math.round(p.energy / TICK_BASE))
		// 2026-12-11 HTR 迁移 MBD2：配方类型/格式改 MBD2（数值换算规则不变）
		var inp = inReq(p.inp)
		var content = {}
		if (inp.item.item != null) content.item = inp.item.item
		else content.tag = inp.item.tag
		content.count = inp.count
		event.custom({
			type: 'new_horizoncore:htr',
			priority: 0,
			duration: tick,
			inputs: {
				item: [{ content: content }],
				forge_energy: [{ content: FPT, perTick: true }]
			},
			outputs: { item: [{ content: { item: out, count: n } }] }
		}).id('kubejs:htr_port/' + p.id.replace(/[:\/]/g, '_'))
		console.info('[HTR移植] ' + p.id + ' → ' + out + ' x' + n + ' @ ' + tick + 't x ' + FPT + ' FE/t')
	}

	// 移植 = 电弧炉删原配方 + HTR 建 mmcr 配方
	ports.forEach(function (p) {
		event.remove({ id: p.id })
		addHTR(p, 0)
	})

	// ---- 坯体移植（硬编码）----
	// ⚠ forEachRecipe 只能看到 jar 里 datapack 的配方，看不到本 reload 内脚本新增的
	//   坯体电弧炉配方（unbound_purified_billet.js / unbound_composite_alloy.js），
	//   所以按同一份金属表直接硬编码。
	//   纯净坯：HTR 统一 10 秒 = 200t（2026-11-28 用户定稿），产量 10+1 = 11 锭
	var BILLET_TICK = 200
	var BILLET_METALS = [
		{ k: 'iron',      ingot: 'minecraft:iron_ingot' },
		{ k: 'gold',      ingot: 'minecraft:gold_ingot' },
		{ k: 'copper',    ingot: 'minecraft:copper_ingot' },
		{ k: 'lead',      ingot: 'immersiveengineering:ingot_lead' },
		{ k: 'uranium',   ingot: 'immersiveengineering:ingot_uranium' },
		{ k: 'nickel',    ingot: 'immersiveengineering:ingot_nickel' },
		{ k: 'silver',    ingot: 'immersiveengineering:ingot_silver' },
		{ k: 'aluminum',  ingot: 'immersiveengineering:ingot_aluminum' },
		{ k: 'cobalt',    ingot: 'abyssia:cobalt_ingot' },
		// 2026-12-11：锰退出坯体体系（锰只能走 S3 锰线）
		{ k: 'tungsten',  ingot: 'abyssia:tungsten_ingot' },
		{ k: 'vanadium',  ingot: 'abyssia:vanadium_ingot' },
		{ k: 'yttrium',   ingot: 'abyssia:yttrium_ingot' },
		{ k: 'tellurium', ingot: 'abyssia:tellurium_ingot' },
		// 2026-12-06 钛退出坯体体系（钛锭唯一出口 = 金红石产线，压坯会绕过整条产线）
		// 2026-12-10 铌退出坯体体系（替换老链）：ltxi:niobium_ingot 唯一来源 = S4 湿法线电子束炉
	]
	BILLET_METALS.forEach(function (m) {
		var arcId = 'kubejs:purified_billet/' + m.k + '_arc'
		event.remove({ id: arcId })
		addHTR({
			id: arcId,
			tick: BILLET_TICK,
			inp: { item: 'kubejs:purified_billet_' + m.k },
			res: { count: 10, item: m.ingot },
			energy: 460800
		}, 1)
	})
	// 复合坯：同样 10 秒 = 200t，产量 3+1 = 4 锭
	event.remove({ id: 'kubejs:composite_alloy/billet_arc' })
	addHTR({
		id: 'kubejs:composite_alloy/billet_arc',
		tick: BILLET_TICK,
		inp: { item: 'kubejs:composite_alloy_billet' },
		res: { count: 3, item: 'kubejs:composite_alloy_ingot' },
		energy: 51200
	}, 0)   // 2026-11-28 用户定稿：复合锭产出 = 3（不再 +1）

	// 下界合金碎片：IE jar 配方输出 tag 解析失败（forEachRecipe 路径跳过），硬编码移植
	event.remove({ id: 'immersiveengineering:arcfurnace/netherite_scrap' })
	addHTR({
		id: 'immersiveengineering:arcfurnace/netherite_scrap',
		inp: { item: 'minecraft:ancient_debris' },
		res: { count: 2, item: 'minecraft:netherite_scrap' },
		energy: 51200
	}, 0)

	// ---- 新配方：三锭直烧复合锭 ×1（不走坯的捷径）
	//   2026-11-28 用户定稿铁律：复杂合金锭（多输入合成的锭）产出必须只有 1 个，
	//   否则配合粉碎链（MEK ×2 等）会价值增殖 ----
	event.custom({
		type: 'new_horizoncore:htr',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { item: 'enderio_evolution:construction_alloy_ingot', count: 1 } },
				{ content: { item: 'immersiveengineering:ingot_constantan', count: 1 } },
				{ content: { item: 'enderio_evolution:vivid_alloy_ingot', count: 1 } }
			],
			forge_energy: [{ content: FPT, perTick: true }]
		},
		outputs: { item: [{ content: { item: 'kubejs:composite_alloy_ingot', count: 1 } }] }
	}).id('kubejs:htr_port/composite_direct')
	console.info('[HTR移植] 新配方：高强度铁合金锭+康铜锭+生动合金锭 → 复合材料锭 x1（400t，复杂合金锭=产出1铁律）')

	console.info('[HTR移植] 完成：普通粉锭 ' + ports.length + ' 条 + 坯体 17 条（硬编码，产量+1）+ 下界合金碎片 1 条 + 直烧捷径 1 条')
})
