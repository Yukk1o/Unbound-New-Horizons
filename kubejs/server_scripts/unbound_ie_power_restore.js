// ============================================================
// Unbound | 发电与储能恢复（KubeJS server，/reload 热更新）
//   2026-11-24 用户定稿：
//     ① 电网：只走 EIO 能量导管（问题1 选 A）→ IE 接线器/变压器/刀闸保持退役，
//        本文件不恢复任何电网挂点（要恢复请改 unbound_ie_power_ban.js）
//     ② 储能：IE 三档蓄电池恢复配方，但换成现有材料，且容量必须压过 EIO 电容库
//     ③ 基线发电：光伏 + 热传导「两个都上」
//        · EIO 光伏（三档模块）—— 工作台配方改成真空管+高强度铁合金板（×2/次）+ 调发电量
//        · IE 热电（thermoelectric，用户口中的"热传导"）—— 之前被删，这里重建
//
//   容量对标（EIO machines-common.toml）：
//     EIO 电容库 basic 0.5M / advanced 2M / vibrant 4M µI
//     → 本包 IE：LV 1M / MV 8M / HV 32M（都比 EIO 同/上一档大，且数值不撞车）
//   参考值：柴油机 4096 FE/t、斯特林 256 µI/t、IE 粉碎机 6000 FE/个矿石
//   光伏产能（config/enderio/machines-common.toml，2026-11-24 22:45 用户定稿）：
//     energetic 256 / pulsating 1024 / vibrant 4096 µI/t（原版默认 4/16/64，整体 ×64，梯级仍 4×）
//     → 单块 energetic 白天满额 ≈ 两台 IE 常规多方块；16 块正午 4096（= 一台柴油机）
//     → 全天等效只有约 1/3 峰值（白天占一半时间 × 日照角度 ~0.6），夜间必须靠电池/热传导
//
//   ⚠ 文件名 unbound_ie_power_restore.js 排在 unbound_ie_capacitor_ban.js /
//     unbound_ie_power_ban.js / unbound_ie_bridge.js 之后（b < p）→ 本文件的注册是最终态
//   ⚠ Rhino：块内一律 var
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['immersiveengineering'] == null) return
	var hasEIO = Platform.mods['enderio'] != null || Platform.mods['enderio_evolution'] != null

	// ========================================================
	// 1) IE 三档蓄电池：恢复配方（材料换代，骨架沿用原版 3×2/3×3 布局）
	//    R = 阴电芯 cathode_cell（镍压）｜P = 阳电芯 anode_cell（铜压）
	//    原版用「红石酸 1000mB」当电解液 —— 红石酸在本包没有稳定来源（搅拌机未开），
	//    改用阴阳电芯对（同一套电解液概念，且能在冲压机上量产）
	//    LV 7 格 / MV 9 格 / HV 9 格，档差 = 材料等级（铜铅 → 琥珀金镍铁 → 铝+高强度铁合金）
	// ========================================================

	// 1a) 低压蓄电池 1,000,000 FE（EIO basic 500k 的 2 倍）
	event.remove({ id: 'immersiveengineering:crafting/capacitor_lv' })
	event.shaped('immersiveengineering:capacitor_lv', ['aRa', 'eWe', ' P '], {
		a: '#c:plates/lead',
		R: 'kubejs:cathode_cell',
		e: '#c:ingots/copper',
		W: 'immersiveengineering:basic_engineering',
		P: 'kubejs:anode_cell'
	})

	// 1b) 中压蓄电池 8,000,000 FE（EIO advanced 2M 的 4 倍）
	event.remove({ id: 'immersiveengineering:crafting/capacitor_mv' })
	event.shaped('immersiveengineering:capacitor_mv', ['eRe', 'cPc', 'aWa'], {
		e: '#c:ingots/electrum',
		R: 'kubejs:cathode_cell',
		c: '#c:plates/iron',
		P: 'kubejs:anode_cell',
		a: '#c:plates/nickel',
		W: 'immersiveengineering:basic_engineering'
	})

	// 1c) 高压蓄电池 32,000,000 FE（EIO vibrant 4M 的 8 倍；避雷针结构料）
	//     原版高压电池吃 hop 石墨板 → 石墨板要瓶装机 + 杂酚油，会额外卡一条链，
	//     这里换成高强度铁合金板（板位语义一致：极板 = 高强度结构板）
	event.remove({ id: 'immersiveengineering:crafting/capacitor_hv' })
	event.shaped('immersiveengineering:capacitor_hv', ['eRe', 'aPa', 'cWc'], {
		e: '#c:ingots/aluminum',
		R: 'kubejs:cathode_cell',
		a: '#c:plates/aluminum',
		P: 'kubejs:anode_cell',
		c: 'kubejs:hs_iron_alloy_plate',
		W: 'immersiveengineering:basic_engineering'
	})
	console.info('[发电恢复] IE 蓄电池三档已恢复（LV 1M / MV 8M / HV 32M），红石酸→阴阳电芯，HV 石墨板→高强度铁合金板')

	// ========================================================
	// 2) IE 热电发电机（thermoelectric = "热传导"）：重建 + 自造零件 ×2
	//    原配方 iii/ele/eee（钢锭×3 + 康铜板×4 + 低压线圈×1）
	//    2026-11-24：钢锭 → 高强度铁合金板；中心 → 基础逻辑电路
	//    2026-11-25 用户要求：**加两个新零件，现阶段可完成**
	//      热电偶对（铜板 + 康铜板）—— 真正的换能件
	//      陶瓷隔热垫 —— 底座隔热层，走"隔热胚 → 合金炉烧结"链（见 2b）
	//    新配方 iii/tlt/qqq：
	//      顶排 = 高强度铁合金板×3（机身散热板）
	//      中排 = 热电偶对×2 夹 基础逻辑电路×1（并网控制）
	//      底排 = 陶瓷隔热垫×3（隔绝底座漏热）
	//    定位：无光/夜间被动基线（配合 config thermoelectric_output 上调）
	// ========================================================
	// 2a) 热电偶对：铜板 + 康铜板 → ×2（T 型热电偶的真实配对）
	event.shapeless(Item.of('kubejs:thermocouple_pair', 2), [
		'#c:plates/copper', '#c:plates/constantan'
	])
	console.info('[热传导零件] 热电偶对：铜板 + 康铜板 → ×2')

	// 2b) 陶瓷隔热垫：**手搓配方已删（2026-11-25 用户定稿）**
	//     现在的获取链全在合金炉（recipes.js 第 2 节）：
	//     下界砖×3 + 黏土球×3 + 岩浆膏×3 → 陶瓷隔热胚×3 → 合金炉烧结 → 陶瓷隔热垫
	console.info('[热传导零件] 陶瓷隔热垫改为合金炉链：隔热胚烧结（手搓配方已删）')

	event.remove({ id: 'immersiveengineering:crafting/thermoelectric_generator' })
	event.remove({ output: 'immersiveengineering:thermoelectric_generator' })
	event.shaped('immersiveengineering:thermoelectric_generator', ['iii', 'tlt', 'qqq'], {
		i: 'kubejs:hs_iron_alloy_plate',
		t: 'kubejs:thermocouple_pair',
		l: 'immersiveengineering:component_electronic_adv',
		q: 'kubejs:ceramic_insulator_pad'
	})
	console.info('[发电恢复] 热电发电机：高强度铁合金板×3 + 热电偶对×2 + 基础逻辑电路×1 + 陶瓷隔热垫×3')

	// ========================================================
	// 3) EIO 充能光伏模块（energetic）：换成真空管 + 高强度铁合金板，产出 ×2
	//    只改最低档 energetic —— pulsating / vibrant 都要吃 energetic 模块当材料，
	//    门槛自动继承，三条配方不用都改
	//    2026-11-24 22:40 用户定稿（三次调整后的最终版）：
	//      · 底排中心 基础逻辑电路 → **高强度铁合金板**（hs_iron_alloy_plate）
	//        语义：光伏的背板/支架是结构件，不是逻辑件 → 逻辑板留给机器用
	//      · 顶排两个金锭（c:ingots/gold）→ **真空管 ×2**（immersiveengineering:electron_tube）
	//        语义：光伏的并网逆变靠真空管整流，正好压在"真空管 → 集成电路"两阶段之间
	//      · 产出 1 → **2**：一个配方出两块板，铺阵列时手感不憋屈
	//        单次成本 = 高强度铁合金板×1 + 真空管×2 + 基础电容×2 + 玻璃块×1 + 光伏板×6
	//        （光伏板×3/块：2 光伏复合材料 → 1 板 → 1 复合材料 = 青金石粉+煤粉+硅）
	//    其余骨架照原版：EFE / PPP / CDC
	// ========================================================
	if (hasEIO) {
		event.remove({ id: 'enderio:energetic_photovoltaic_module' })
		event.remove({ output: 'enderio:energetic_photovoltaic_module' })
		event.custom({
			type: 'minecraft:crafting_shaped',
			category: 'misc',
			key: {
				C: { item: 'enderio:basic_capacitor' },
				D: { item: 'kubejs:hs_iron_alloy_plate' },
				E: { item: 'immersiveengineering:electron_tube' },
				F: { tag: 'c:glass_blocks' },
				P: { item: 'enderio:photovoltaic_plate' }
			},
			pattern: ['EFE', 'PPP', 'CDC'],
			result: { count: 2, id: 'enderio:energetic_photovoltaic_module' }
		})
		console.info('[发电恢复] 充能光伏模块：真空管×2 + 高强度铁合金板×1 + 电容×2 + 玻璃块 + 光伏板×6 → ×2')
	}

	// ========================================================
	// 4) IE 动能发电机：恢复原版材料 + 底排 3 格补防腐木板（2026-11-25 用户要求）
	//    原配方 2 行 6 格：rcr / ili（红石×2 + 铁机件×1 / 铁锭×2 + 低压线圈×1），
	//    JEI 3×3 里底行空 3 格 → 用防腐木板×3 补满（木质底座语义，全 3 变体通用 tag）
	//    （2026-11-25 动能封禁已撤回：风车/水车/叶片/帆/水车部件配方走原版默认）
	// ========================================================
	event.remove({ id: 'immersiveengineering:crafting/dynamo' })
	event.remove({ output: 'immersiveengineering:dynamo' })
	event.shaped('immersiveengineering:dynamo', ['rcr', 'ili', 'www'], {
		r: '#c:dusts/redstone',
		c: 'immersiveengineering:component_iron',
		i: '#c:ingots/iron',
		l: 'immersiveengineering:coil_lv',
		w: '#immersiveengineering:treated_wood'
	})
	console.info('[发电恢复] 动能发电机：原版材料 + 底排防腐木板×3（9 格满阵）')

	// ========================================================
	// 5) IE 柴油机燃料分档（2026-12-06 用户定稿）
	//    整机基础输出 1024 FE/t，由 unbound DieselGeneratorPowerMixin 乘燃料倍率：
	//      杂酚油 ×0.25 = 256；生物柴油 ×0.75 = 768；高十六烷值 ×1.0 = 1024。
	//    burnTime 同时调整，保持每种燃料原有总电量：
	//      杂酚油 20→80（50→12.5 mB/t，20,480 FE/桶）
	//      生物柴油 250→333（4→3 mB/t，256,000 FE/桶）
	//      高十六烷值 275 不变（3.6 mB/t，284,444 FE/桶）
	// ========================================================
	event.remove({ id: 'immersiveengineering:generator_fuel/creosote' })
	event.custom({
		type: 'immersiveengineering:generator_fuel', burnTime: 80, fluidTag: 'c:creosote'
	})
	event.remove({ id: 'immersiveengineering:generator_fuel/biodiesel' })
	event.custom({
		type: 'immersiveengineering:generator_fuel', burnTime: 333, fluidTag: 'c:biodiesel'
	})
	event.remove({ id: 'immersiveengineering:generator_fuel/high_power_biodiesel' })
	event.custom({
		type: 'immersiveengineering:generator_fuel', burnTime: 275, fluidTag: 'c:high_power_biodiesel'
	})
	console.info('[发电恢复] IE 柴油燃料分档：杂酚油256 / 生物柴油768 / 高十六烷值1024 FE/t，总电量保持原值')
})
