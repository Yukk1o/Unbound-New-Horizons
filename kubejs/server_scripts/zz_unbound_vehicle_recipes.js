// ============================================================
// 载具 / 机械改料 · server（/kubejs reload 热更新）
//   用户定稿 2026-12-13：
//     ① IM 盾构机 immersive_machinery:tunnel_digger
//        两个铜锭 → IE 基础逻辑电路；铁轨 → IE 传送带
//     ② MOMP 猩红双翼机 man_of_many_planes:scarlet_biplane
//        4 个铁锭：2 个 → IE 基础逻辑电路，2 个 → IE 轻型工程块
//     ③ IA 机身 immersive_aircraft:hull
//        铁锭×3 → 高强度铁合金锭
//   仅替换材料，保持原工作台合成；每个配方先精确删原 id 再注册，绝不重复。
// ============================================================
ServerEvents.recipes(event => {
	const LOGIC = 'immersiveengineering:component_electronic_adv' // IE 基础逻辑电路（注意：非 logic_circuit 逻辑电路板）
	const CONVEYOR = 'immersiveengineering:conveyor_basic'       // IE 传送带
	const LIGHT_ENG = 'immersiveengineering:light_engineering'   // IE 轻型工程块
	const HS_INGOT = 'enderio_evolution:construction_alloy_ingot' // 高强度铁合金锭

	// ① 盾构机  CGC / IED / RRR   C=铜锭→逻辑电路  R=铁轨→传送带
	if (Platform.mods['immersive_machinery'] != null) {
		event.remove({ id: 'immersive_machinery:tunnel_digger' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'immersive_machinery:tunnel_digger' })
		event.shaped('immersive_machinery:tunnel_digger', ['CGC', 'IED', 'RRR'], {
			C: LOGIC,
			G: 'immersive_aircraft:industrial_gears',
			I: 'minecraft:iron_block',
			E: 'immersive_aircraft:engine',
			D: 'immersive_machinery:iron_drill',
			R: CONVEYOR
		})
	}

	// ② 猩红双翼机  AHA / PBH / LHL
	//    原 IHI/PBH/IHI 的四角铁锭：上两角 A=逻辑电路，下两角 L=轻型工程块
	if (Platform.mods['man_of_many_planes'] != null) {
		event.remove({ id: 'man_of_many_planes:scarlet_biplane' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'man_of_many_planes:scarlet_biplane' })
		event.shaped('man_of_many_planes:scarlet_biplane', ['AHA', 'PBH', 'LHL'], {
			A: LOGIC,
			L: LIGHT_ENG,
			H: 'immersive_aircraft:hull',
			P: 'immersive_aircraft:propeller',
			B: 'immersive_aircraft:biplane'
		})
	}

	// ③ 机身  LLL / III / LLL   I=铁锭→高强度铁合金锭  L=原木不变
	if (Platform.mods['immersive_aircraft'] != null) {
		event.remove({ id: 'immersive_aircraft:hull' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'immersive_aircraft:hull' })
		event.shaped('immersive_aircraft:hull', ['LLL', 'III', 'LLL'], {
			L: '#minecraft:logs',
			I: HS_INGOT
		})
	}

	console.info('[载具改料] 盾构机=逻辑电路×2+传送带×3；猩红双翼机=逻辑电路×2+轻型工程块×2；机身=高强度铁合金锭×3')
})
