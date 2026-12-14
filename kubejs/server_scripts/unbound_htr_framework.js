// ============================================================
// 高温加工反应炉 · 基础框架（KubeJS server，/reload 热更新）
//   2026-12-11 HTR 迁移 MBD2 后：反应炉配方/线圈/主控合成已移往
//   unbound_htr_mbd2.js；本文件保留：
//   1) 烫锭危险品：手持/背包持有掉血；一手锭 + 一手隔热钳 = 免疫
//   2) 耐热合金锭（MMCR 电弧合金炉）：铁×2 + 铜×2 + 红砖×2 + 下界砖×4
//   3) 隔热棉（化学反应釜 T2）：耐热合金 + 羊毛 + 火星硫磺
//   4) 隔热钳（装配机）：新安全工具
//   5) 结构方块工作台配方：htr_casing ×2 / htr_vent
//      （核心 htr_core 走基础装配机 TABLE；线圈走新 MBD2 部件）
// ============================================================

// —— 烫锭危险品 ——
const HTR_HOT = [
	'kubejs:hot_tholin_alloy',
	'kubejs:hot_tantalum_ingot',
	'kubejs:hot_abyss_ingot'
]
const HTR_TONGS = 'kubejs:tongs'

let htrBurnTick = 0

PlayerEvents.tick(event => {
	htrBurnTick++
	if (htrBurnTick % 20 !== 0) return
	const p = event.player
	if (p.isCreative() || p.isSpectator()) return

	const main = p.mainHandItem
	const off = p.offHandItem
	const mid = main.isEmpty() ? '' : String(main.id)
	const oid = off.isEmpty() ? '' : String(off.id)

	const mainHot = HTR_HOT.indexOf(mid) >= 0
	const offHot = HTR_HOT.indexOf(oid) >= 0
	const mainTongs = mid === HTR_TONGS
	const offTongs = oid === HTR_TONGS

	// 手上烫锭：只有另一只手拿钳子才免疫
	let burn = (mainHot && !offTongs) || (offHot && !mainTongs)

	// 背包里的烫锭：钳子救不了
	if (!burn) {
		try {
			const inv = p.inventory.items
			for (let i = 0; i < inv.size(); i++) {
				const st = inv.get(i)
				if (!st.isEmpty() && HTR_HOT.indexOf(String(st.id)) >= 0) { burn = true; break }
			}
		} catch (err) { /* 背包读取失败不阻断 */ }
	}

	if (burn) {
		// 1.21.1 实锤（官方 mappings）：Entity#igniteForSeconds(float)
		//   旧名 hurt(DamageSource,float) 在 Rhino 包装下不可用、setSecondsOnFire 已改名，均会抛异常
		p.igniteForSeconds(2)
	}
})

ServerEvents.recipes(event => {
	// ========================================================
	// 1. 耐热合金锭：2026-12-05 用户定稿 —— EIO 合金炉配方已删除
	//    唯一来源 = MMCR 电弧合金炉（unbound_arc_alloy_full.js）：
	//    铁×2 + 铜×2 + 红砖×2 + 下界砖×4 → ×2
	// ========================================================

	// ========================================================
	// 1b. 铁 + 液态氧 → IE 钢锭 —— 已迁移到 MBD2 版 HTR
	//     （server_scripts/unbound_htr_mbd2.js，100t / 256 FE/t 原值保留）
	// ========================================================

	// ========================================================
	// 2. 隔热棉：耐热合金×1 + 羊毛×4 + 硫磺×2 → ×8（化学反应釜 T2）
	// ========================================================
	global.UB_CHEM_REACTOR(event, 400, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:heat_resist_alloy' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'minecraft:white_wool' }, count: 4 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'unbound:sulfur' }, count: 2 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:insulation_cotton', count: 8 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])

	// ========================================================
	// 3. 隔热钳：耐热合金×2 + 隔热棉×4 + 铜锭×2 → ×1（装配机）
	// ========================================================
	

	// ========================================================
	// 4. 线圈 5 档 —— 旧 kubejs:coil_mkN 已删除（HTR 迁移 MBD2）。
	//    新线圈 new_horizoncore:htr_coil_mk1..5 的装配配方在
	//    unbound_basic_assembler_recipes.js 的 TABLE（产出 id 已改指新线圈）。
	// ========================================================

	console.info('[高温加工反应炉] 基础框架配方注册完成（耐热合金/隔热棉/隔热钳；机壳/排气口工作台配方）')

	// --------------------------------------------------------
	// 反应炉本体合成（2026-11-28 用户定稿）：
	// 摆法规则（以后所有配方通用）：四角放主体板材，上下中线放螺栓，
	// 左右中线放功能件，中心放核心件（机壳类中心留空），整体上下/左右对称
	//
	// ① 高温反应机壳 ×1：
	//   复合板   钢螺栓   复合板
	//   下界砖           下界砖
	//   复合板   钢螺栓   复合板
	// ② 主控（unboundmm:htr）×1：
	//   复合板   钢螺栓   复合板
	//   传送带   电路芯片 传送带
	//   复合板   钢螺栓   复合板
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:htr_casing' })
	event.shaped(Item.of('kubejs:htr_casing', 2), ['PBP', 'N N', 'PBP'], {
		P: 'kubejs:composite_alloy_plate',
		B: 'kubejs:steel_bolt',
		N: 'minecraft:nether_bricks'
	})
	console.info('[高温加工反应炉] 高温反应机壳：现代化复合材料板×4 + 下界砖×2 + 钢螺栓×2 → ×2')

	// ② 主控 —— 已迁移：new_horizoncore:htr 工作台合成在 unbound_htr_mbd2.js
	//   （旧 mmcr:htr_controller 随 MMCR HTR 删除）

	// ③ 加热腔核心 kubejs:htr_core（2026-11-28 用户定稿）：
	//   陶瓷隔热垫           陶瓷隔热垫
	//   钢螺栓   热电偶对   钢螺栓
	//   陶瓷隔热垫  高温反应机壳  陶瓷隔热垫
	//   （中心=热电偶对核心件，机壳做底座垫在底部，顶部留空=测温孔）
	// 2026-12-05 用户定案：加热腔核心不再走工作台，改由基础装配机装配，
	//   配方在 unbound_basic_assembler_recipes.js 的 TABLE 里（消耗 5mB 锡）。
	event.remove({ output: 'kubejs:htr_core' })
	console.info('[高温加工反应炉] 加热腔核心：工作台配方已删除 → 基础装配机（需 5mB 锡）')

	// ④ 高温排气口 kubejs:htr_vent（2026-11-28 用户定稿）：
	//   复合板   钢螺栓   复合板
	//   钢栅栏           钢栅栏
	//   复合板   钢螺栓   复合板
	event.remove({ output: 'kubejs:htr_vent' })
	event.shaped('kubejs:htr_vent', ['PBP', 'G G', 'PBP'], {
		P: 'kubejs:composite_alloy_plate',
		B: 'kubejs:steel_bolt',
		G: 'immersiveengineering:steel_fence'
	})
	console.info('[高温加工反应炉] 高温排气口：现代化复合材料板×4 + 钢螺栓×2 + 钢栅栏×2')
})
