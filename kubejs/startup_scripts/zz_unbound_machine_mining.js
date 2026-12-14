// ============================================================
// 新增机器的挖掘等级统一 = 铁镐
//   问题：MMCR 控制器方块本身没有 requiresCorrectToolForDrops，
//         KubeJS 自建方块默认也没开 → 徒手就能挖掉（还很快）
//   做法：
//     1) 本脚本用 BlockEvents.modification 在注册后改写方块状态：
//        requiresTool = true（徒手/木石镐挖不掉战利品）+ 硬度 5 + 抗爆 8
//     2) 同时配数据包标签（铁镐等级 + 可被镐加速）：
//        kubejs/data/minecraft/tags/block/mineable/pickaxe.json
//        kubejs/data/minecraft/tags/block/needs_iron_tool.json
//   ⚠ 改动需要重启游戏（startup 脚本 + 数据包标签）
// ============================================================

const UNBOUND_MACHINE_BLOCKS = [
	// —— MMCR 机器控制器（HTR/电弧炉/冲压机 已迁 MBD2 或删除）——
	'mmcr:assembly_foundry_controller',
	'mmcr:thermal_generator_controller',
	'mmcr:void_miner_controller',
	'mmcr:vacuum_freezer_controller',
	// —— 聚爆压缩机 MBD2 主控（2026-12-11 迁移）——
	'new_horizoncore:implosion_compressor',
	// —— BD2 机器控制器（化学反应釜，2026-12-10 移植）——
	'new_horizoncore:chemical_reactor',
	// —— HTR MBD2 主控 + 线圈（2026-12-11 迁移）——
	'new_horizoncore:htr',
	'new_horizoncore:htr_coil_mk1',
	'new_horizoncore:htr_coil_mk2',
	'new_horizoncore:htr_coil_mk3',
	'new_horizoncore:htr_coil_mk4',
	'new_horizoncore:htr_coil_mk5',
	// —— 自建机器结构方块 ——
	'kubejs:plate_roller_casing',
	'kubejs:fluid_reaction_core',
	'kubejs:exhaust_vent',
	'kubejs:assembly_machinery',
	'kubejs:void_miner_casing',
	'kubejs:transfer_hose',
	'kubejs:pressure_pump',
	// —— 高温加工反应炉（结构方块沿用；旧线圈 kubejs:coil_mkN 已删除）——
	'kubejs:htr_casing',
	'kubejs:htr_core',
	'kubejs:htr_vent',
	// —— 真空冷冻机 ——
	'kubejs:freezer_casing'
]

BlockEvents.modification(event => {
	UNBOUND_MACHINE_BLOCKS.forEach(id => {
		event.modify(id, block => {
			block.setRequiresTool(true)
			block.setDestroySpeed(5.0)
			block.setExplosionResistance(8.0)
		})
	})
})
