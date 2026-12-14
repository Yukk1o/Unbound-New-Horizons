// ============================================================
// 反射望远镜链重构（2026-11-29 定稿：全线脱离工作台）
//   考究现实牛顿式反射望远镜 → 新增 7 部件（见 startup_scripts/unbound_telescope_parts.js）
//
//   ▌删除折射望远镜系：
//     · unbound:refractor_telescope 折射望远镜 / unbound:optical_tube 镜筒 /
//       unbound:upgrade_reflector 升级：反射望远镜 —— 产出配方全删 + JEI 隐藏
//       + 6 处宝箱战利品换 polished_lens + 6 条村民交易换镜材（见 kubejs/data/unbound/）
//     · 站点套件·天文台改用反射望远镜，并加入 ship_assembly EXCLUDE
//       （手写装配厂版，防自动镜像沿用原包折射配料造成死链）
//     · 进度 path/refractor 重写为"反射望远镜"节点（first_light 父链不断）
//
//   ▌工作台配方全删 → 机器迁移（2026-11-29 用户拍板"删除所有工作台的配方"）：
//     透镜毛坯  → MMCR 冲压机：光学玻璃×2 + 板模具（净零）
//     研磨膏    → LTX 装配机：碗+燧石×2+黏土球 ×2
//     镜面镀膜  → MMCR 化学反应釜：瓶+铁粒×2+石英+荧石粉（活水银廉价版 ×4 保留）
//                   （2026-11-29 用户拍板：装配机版全删，改化学合成）
//     副镜十字架 → 工作台有序：现代复合材料环×1(中心) + 板×4(正交紧贴环，
//                   十字摆法，与基础扇片四角摆法区分；2026-11-29 用户定稿)
//     抛光透镜  → LTX 装配机：透镜毛坯+研磨膏+白羊毛（wool tag→white_wool 先例）
//     目镜      → LTX 装配机：皮革+抛光透镜+铜管
//     主镜      → LTX 装配机：镜坯×2 + 研磨膏 + 镜面镀膜 + 铜板
//     桁架镜筒  → LTX 装配机：铁栏杆×4 + 副镜 + 十字架 + 青金石（副镜装筒前端）
//     赤道仪    → LTX 装配机：铜齿轮×2 + 镜座头 + 指南针 + 平衡配重（配重塞进赤道仪，现实考究）
//     反射望远镜本体 → LTX 装配机：4 部件一锅（2026-11-29 用户拍板"LT装配机组装+简化"）
//       桁架镜筒 + 主镜 + 目镜 + 赤道仪（寻星镜/调焦座/主镜室已删减）
//     天文台站点套件 → 巨构·装配厂 ×2（与全部 station_kit_* 一致）
//
//   ▌部件精简（2026-11-29）：删 finder_scope / focuser / mirror_cell（注册+配方+语言+进度）
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return
	const hasLTXI = Platform.mods['ltxi'] != null

	// --------------------------------------------------------
	// 1) 删除折射望远镜系 + 全部工作台原配方
	// --------------------------------------------------------
	;[
		'unbound:refractor_telescope',   // 折射望远镜
		'unbound:optical_tube',         // 镜筒（折射专属）
		'unbound:upgrade_reflector',    // 升级：反射望远镜（折射→反射玩法退役）
		'unbound:lens_blank',           // → 冲压机
		'unbound:eyepiece',             // → 装配机
		'unbound:primary_mirror',       // → 装配机（材料升级为镜坯）
		'unbound:truss_tube',           // → 装配机（加副镜+十字架）
		'unbound:equatorial_mount',     // → 装配机
		'unbound:grinding_paste',       // → 装配机
		'unbound:mirror_coating',       // → 化学反应釜（2026-11-29 改）
		'unbound:mirror_coating_amalgam', // → 化学反应釜（活水银廉价版）
		'unbound:polished_lens',        // → 装配机
		'unbound:reflector_telescope',  // 本体 → 装配厂
		'unbound:station_kit_observatory' // 套件 → 装配厂 ×2
	].forEach(id => event.remove({ id: id }))

	// --------------------------------------------------------
	// 1.5) 副镜十字架（2026-11-29 用户定稿）
	//   十字摆法：环中心 + 四板正交紧贴环（与基础扇片"四角+中心"摆法区分）
	//   现代复合材料环×1 + 现代复合材料板×4 → ×1（有序，工作台）
	// --------------------------------------------------------
	event.shaped(Item.of('kubejs:spider_vane', 1), [' P ', 'PRP', ' P '], {
		P: 'kubejs:composite_alloy_plate',  // 现代复合材料板
		R: 'kubejs:composite_alloy_ring'    // 现代复合材料环
	}).id('kubejs:telescope/spider_vane')

	// --------------------------------------------------------
	// 2) MMCR 冲压机（模具净零 = input×1 + output×1，硬性规则：模具不消耗）
	// --------------------------------------------------------
	if (Platform.mods['mmcr'] != null) {  // mmcr 才是真 mod id（unboundmm 只是配方池命名空间）
		var POOL = 'unboundmm:plate_roller'
		var TICK = 160   // 8 秒/配方（与板材档一致）
		var FE = 180
		var telPress = function (inputs, mold, out, outN, tick) {
			const req = inputs.map(i => ({
				type: 'minecraft:item', io: 'input',
				item: { item: i[0] }, count: i[1]
			}))
			req.push({ type: 'minecraft:item', io: 'input', item: { item: mold }, count: 1 })
			req.push({ type: 'minecraft:item', io: 'output', stack: { id: out, count: outN } })
			req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: FE })
			global.poolApi.regPoolRecipe(event, { type: 'mmcr:machine_recipe', recipe_pool: POOL, tick_time: tick || TICK, requirements: req })
		}
		// 透镜毛坯（原工作台 4 玻璃 → 半价 2，板模具压片）
		telPress([['unbound:optical_glass', 2]], 'immersiveengineering:mold_plate', 'unbound:lens_blank', 1)
		// 镜坯（厚圆盘，环模具压型）
		telPress([['unbound:optical_glass', 2]], 'kubejs:ring_mold', 'kubejs:mirror_blank', 1)
		// 平衡配重（铁饼）
		telPress([['minecraft:iron_ingot', 4]], 'kubejs:ring_mold', 'kubejs:counterweight', 1)
	}

	// --------------------------------------------------------
	// 3) LTX 装配机（时长按铁律压短：120~240t = 6~12 秒）
	//    ⚠ ltxi:assembling 不支持 tag（先例：ship_assembly TAG_FIX）→ 羊毛用 white_wool
	// --------------------------------------------------------
	if (hasLTXI) {
		var telAsm = function (inputs, out, count, tick) {
			
		}
		// —— 通用耗材（原工作台配方迁入）——
		telAsm([['minecraft:bowl', 1], ['minecraft:flint', 2], ['minecraft:clay_ball', 1]], 'unbound:grinding_paste', 2, 120)
		telAsm([['unbound:lens_blank', 1], ['unbound:grinding_paste', 1], ['minecraft:white_wool', 1]], 'unbound:polished_lens', 1, 120)
		// ⚠ 镜面镀膜已迁出装配机（2026-11-29 用户拍板：改化学反应釜，见第 3.5 节）
		// —— 望远镜部件 ——
		telAsm([['minecraft:leather', 1], ['unbound:polished_lens', 1], ['unbound:copper_tube', 1]], 'unbound:eyepiece', 1, 160)
		telAsm([['kubejs:mirror_blank', 2], ['unbound:grinding_paste', 1], ['unbound:mirror_coating', 1], ['unbound:copper_sheet', 1]], 'unbound:primary_mirror', 1, 200)
		telAsm([['minecraft:iron_bars', 4], ['kubejs:secondary_mirror', 1], ['kubejs:spider_vane', 1], ['minecraft:lapis_lazuli', 1]], 'unbound:truss_tube', 1, 200)
		// 2026-11-29 用户定稿：镜座头/罗盘/配重退役 → 2 航天级合金齿轮 + 3 现代复合材料板 + 1 航天级复合材料板
		telAsm([['unbound:copper_gear', 2], ['kubejs:composite_alloy_plate', 3], ['unbound:hull_plate', 1]], 'unbound:equatorial_mount', 1, 200)
		// 新部件
		telAsm([['kubejs:mirror_blank', 1], ['unbound:grinding_paste', 1], ['unbound:mirror_coating', 1]], 'kubejs:secondary_mirror', 1, 160)
		// —— 望远镜本体（LT 装配机 4 部件终装，配料上限 6 以内最稳）——
		//   桁架镜筒(含副镜+十字架) + 主镜 + 目镜 + 赤道仪(含配重)
		telAsm([
			['unbound:truss_tube', 1], ['unbound:primary_mirror', 1],
			['unbound:eyepiece', 1], ['unbound:equatorial_mount', 1]
		], 'unbound:reflector_telescope', 1, 240)
	}

	// --------------------------------------------------------
	// 3.5) MMCR 化学反应釜：镜面镀膜（2026-11-29 用户拍板：装配机全删，改化学合成）
	//   标准版：瓶+铁粒×2+石英+荧石粉 → ×1
	//   活水银廉价版：活水银+瓶+铁粒 → ×4（两版输入产出与原装配机完全一致）
	// --------------------------------------------------------
	if (Platform.mods['mmcr'] != null) {
		var telChem = function (inputs, out, outN, tick, fe) {
			var req = inputs.map(function (i) {
				return { type: 'minecraft:item', io: 'input', item: { item: i[0] }, count: i[1] }
			})
			req.push({ type: 'minecraft:item', io: 'output', stack: { id: out, count: outN } })
			req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: fe })
			global.UB_CHEM_REACTOR(event, tick, req)
		}
		telChem([['minecraft:glass_bottle', 1], ['minecraft:iron_nugget', 2], ['minecraft:quartz', 1], ['minecraft:glowstone_dust', 1]], 'unbound:mirror_coating', 1, 200, 210)
		telChem([['unbound:living_quicksilver', 1], ['minecraft:glass_bottle', 1], ['minecraft:iron_nugget', 1]], 'unbound:mirror_coating', 4, 200, 210)
	}

	// --------------------------------------------------------
	// 4) MMCR 巨构·装配厂（配料格无上限，先例见 unbound_ship_assembly.js）
	// --------------------------------------------------------
	if (Platform.mods['mmcr'] != null) {  // mmcr 才是真 mod id（unboundmm 只是配方池命名空间）
		var telFoundry = function (inputs, out, outN, tick) {
			const req = inputs.map(i => ({
				type: 'minecraft:item', io: 'input',
				item: { item: i[0] }, count: i[1]
			}))
			req.push({ type: 'minecraft:item', io: 'output', stack: { id: out, count: outN } })
			req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
			global.poolApi.regPoolRecipe(event, {
				type: 'mmcr:machine_recipe',
				recipe_pool: 'unboundmm:assembly_foundry',
				tick_time: tick,
				parallelized: true,
				requirements: req
			})
		}
		// 站点套件·天文台（改用反射望远镜；×2 与全部 station_kit_* 装配厂产出一致）
		//   材料对齐原包配方：光学玻璃×2 + 导航水晶 + 蒙皮板×4 + 望远镜 + 电子舱
		//   （本体终装已移至 LTX 装配机，装配厂只剩站点套件）
		telFoundry([
			['unbound:optical_glass', 2], ['unbound:navigation_crystal', 1],
			['unbound:hull_plate', 4], ['unbound:reflector_telescope', 1], ['unbound:avionics', 1]
		], 'unbound:station_kit_observatory', 2, 400)
	}
})
