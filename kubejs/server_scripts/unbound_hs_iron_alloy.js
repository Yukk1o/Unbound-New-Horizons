// ============================================================
// 高强度铁合金锭（原 EnderIO Evolution「铁合金锭」construction_alloy_ingot）
//   2026-11-24 用户定案：改名 + 改配方（口 → 粉 → 合金）
//   新链条：
//     ① 铁粉来源：统一矿链（粗矿→碎块→污浊粉→洗净），标准粉 = mekanism:dust_iron
//        ⚠ 2026-11-25：不再有"锭→粉"（否则 1 锭→粉→烧 2 锭 = 刷锭漏洞）；
//          合金用的粉必须来自矿石处理链
//        钢粉 / 康铜粉：EIO 磨粉机（锭→粉），本文件补
//     ② 合金炉（所有可用类型）：钢粉 + 铁粉 + 康铜粉 → 高强度铁合金锭
//        · EIO 合金炉      enderio:alloy_smelting       3 槽 → 产出 ×2
//        · MMCR 电弧合金炉 unboundmm:arc_alloy_furnace  产出 ×4（多方块本身 ×2、可超频）
//   原配方（铜锭 + 粗钢锭 + 砂砾 → 1，EIO 合金炉）删除
//   ⚠ IE 合金窑已在本包彻底禁用（窑砖配方已删、结构打不成 → unbound_ie_bridge.js 5)
//     不往 immersiveengineering:alloy 挂配方，否则 JEI 里只剩一条永远烧不出来的死配方
//   改名走 kubejs/assets/enderio_evolution/lang/{zh_cn,en_us}.json
// ============================================================

ServerEvents.recipes(event => {
	const hasEIO = Platform.mods['enderio_evolution'] != null
	const hasEIOCore = Platform.mods['enderio'] != null
	const hasMMCR = Platform.mods['mmcr'] != null
	const hasIE = Platform.mods['immersiveengineering'] != null

	// --------------------------------------------------------
	// 1) 删原配方
	//    id 来源：data/enderio_evolution/recipe/alloy_smelter/construction_alloy_ingot.json
	//    （EVO 的机器/配方路径层级必须写全，漏层会删不掉）
	// --------------------------------------------------------
	event.remove({ id: 'enderio_evolution:alloy_smelter/construction_alloy_ingot' })

	// --------------------------------------------------------
	// 2) EIO 磨粉机：钢锭 / 康铜锭 → 粉（铁锭原版已有，不重复加）
	//    能耗 2400 与 EIO 自带 iron/copper/gold 锭→粉一致
	//    粉产物用 IE 的 dust_steel / dust_constantan（包内只有这两家有这两种粉）
	// --------------------------------------------------------
	if (hasEIOCore && hasIE) {
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'c:ingots/steel' },
			outputs: [
				{ chance: 1.0, item: { count: 1, id: 'immersiveengineering:dust_steel' } },
				{ chance: 0.15, item: { count: 1, id: 'immersiveengineering:dust_steel' } }
			]
		})
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'c:ingots/constantan' },
			outputs: [
				{ chance: 1.0, item: { count: 1, id: 'immersiveengineering:dust_constantan' } },
				{ chance: 0.15, item: { count: 1, id: 'immersiveengineering:dust_constantan' } }
			]
		})
	}

	// --------------------------------------------------------
	// 3) EIO 合金炉：钢粉 ×1 + 铁粉 ×2 + 康铜粉 ×1 → 高强度铁合金锭 ×2
	//    能耗 8000FE（原 3 料配方 10000FE；这里多一道磨粉工序，故略降）
	//    输入走标签：铁粉 = EIO 铁粉 / IE 铁粉都行，钢粉康铜粉 = IE 粉
	// --------------------------------------------------------
	if (hasEIO) {
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:alloy_smelting',
			energy: 8000,
			experience: 0.3,
			inputs: [
				{ count: 1, tag: 'c:dusts/steel' },
				{ count: 2, tag: 'c:dusts/iron' },
				{ count: 1, tag: 'c:dusts/constantan' }
			],
			output: { count: 2, id: 'enderio_evolution:construction_alloy_ingot' }
		})
	}

	// --------------------------------------------------------
	// 4) MMCR 多方块·电弧合金炉：同料 → ×4（本机一律 ×2 产出、能量口可超频）
	//    tick_time=240 与 EIO 侧耗时同量级，fe_per_tick 对齐同池其它合金配方
	// --------------------------------------------------------
	if (hasMMCR) {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:arc_alloy_furnace',
			tick_time: 240,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/steel' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/iron' }, count: 2 },
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/constantan' }, count: 1 },
				{
					type: 'minecraft:item', io: 'output',
					stack: { id: 'enderio_evolution:construction_alloy_ingot', count: 4 }
				},
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})
	}

	console.info('[Unbound/高强度铁合金] 原配方已删；磨粉(钢/康铜)=' + (hasEIOCore && hasIE) +
		'，EIO 合金炉×2=' + hasEIO + '，电弧合金炉×4=' + hasMMCR)
})
