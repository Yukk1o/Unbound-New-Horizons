// ============================================================
// 船坞控制台配方移植（KubeJS server，/reload 热更新）
//
// 用户定案（2026-11-22）：
//   1) 巨构·装配厂新增 unbound 全部 26 个船型的"建造配方"
//      —— 数据来源：unbound_pack.jar 内 assets/unbound/ships.json
//         （船坞控制台 ShipyardScreen 的建造材料表 nodes，原样移植）
//   2) 移植配方统一 15 秒（tick_time = 300），能量 192 FE/t
//   3) 产物 = 星舰本体（unbound:ship_<船型>，如 ship_swift——船坞造好的那艘船的物品）
//   4) 仅出现在巨构·装配厂，LT 小装配机不放这批配方；产出 ×1
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	// [船型id, [[材料, 数量], ...]]（ships.json 原文 nodes）
	var SHIPS = [
		['swift',            [['ship_frame', 2], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['bumblebee',        [['ship_frame', 6], ['ship_drive', 4], ['ship_cockpit', 1], ['ship_core', 1]]],
		['albatross',        [['ship_frame', 4], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['hornet',           [['ship_frame', 4], ['ship_drive', 3], ['ship_cockpit', 1], ['ship_core', 1]]],
		['lens',             [['ship_frame', 3], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1], ['moonstone', 8], ['selenite_shard', 8]]],
		['crown_sail',       [['ship_frame', 3], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1], ['helium_pearl', 8], ['tholin_amber', 4]]],
		['moth',             [['ship_frame', 2], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['comb',             [['ship_frame', 6], ['ship_drive', 4], ['ship_cockpit', 1], ['ship_core', 1]]],
		['prism',            [['ship_frame', 4], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['thorn',            [['ship_frame', 4], ['ship_drive', 3], ['ship_cockpit', 1], ['ship_core', 1]]],
		['lash',             [['ship_frame', 3], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1], ['lens_crystal', 8], ['iris_pigment', 8]]],
		['salamander',       [['ship_frame', 2], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['anvil',            [['ship_frame', 6], ['ship_drive', 4], ['ship_cockpit', 1], ['ship_core', 1]]],
		['lantern',          [['ship_frame', 4], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1]]],
		['hammer',           [['ship_frame', 4], ['ship_drive', 3], ['ship_cockpit', 1], ['ship_core', 1]]],
		['tear',             [['ship_frame', 3], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1], ['sorrow_quartz', 8], ['dense_ingot', 4]]],
		['wayfarer',         [['ship_frame', 3], ['ship_drive', 2], ['ship_cockpit', 1], ['ship_core', 1], ['threshold_key', 1], ['spindle', 1], ['last_ember', 1], ['swallowed_star', 1]]],
		['trophy_shell_space',   [['ship_drive', 1], ['hull_plate', 6], ['stardust', 8], ['drifter_tally', 3]]],
		['trophy_shell_rift',    [['ship_drive', 1], ['hull_plate', 6], ['void_shard', 8], ['drifter_tally', 3]]],
		['trophy_shell_vent',    [['ship_drive', 1], ['hull_plate', 6], ['deep_ember', 8], ['drifter_tally', 3]]],
		['trophy_patcher_space', [['ship_frame', 1], ['ship_drive', 1], ['hull_plate', 10], ['stardust', 12], ['drifter_tally', 4]]],
		['trophy_patcher_rift',  [['ship_frame', 1], ['ship_drive', 1], ['hull_plate', 10], ['void_shard', 12], ['drifter_tally', 4]]],
		['trophy_patcher_vent',  [['ship_frame', 1], ['ship_drive', 1], ['hull_plate', 10], ['deep_ember', 12], ['drifter_tally', 4]]],
		['trophy_tug_space',     [['ship_frame', 2], ['ship_drive', 1], ['hull_plate', 12], ['stardust', 16], ['drifter_tally', 5]]],
		['trophy_tug_rift',      [['ship_frame', 2], ['ship_drive', 1], ['hull_plate', 12], ['void_shard', 16], ['drifter_tally', 5]]],
		['trophy_tug_vent',      [['ship_frame', 2], ['ship_drive', 1], ['hull_plate', 12], ['deep_ember', 16], ['drifter_tally', 5]]]
	]

	var count = 0
	for (var i = 0; i < SHIPS.length; i++) {
		var s = SHIPS[i]
		var req = []
		for (var j = 0; j < s[1].length; j++) {
			req.push({
				type: 'minecraft:item', io: 'input',
				item: { item: 'unbound:' + s[1][j][0] },
				count: s[1][j][1]
			})
		}
		req.push({
			type: 'minecraft:item', io: 'output',
			stack: { id: 'unbound:ship_' + s[0], count: 1 }
		})
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: 300, // 15 秒
			parallelized: true,
			requirements: req
		})
		count++
	}
	console.info('[船坞移植] 装配厂新增星舰本体配方：' + count + ' 条（每条 15 秒，产物=ship_<船型>，仅在装配厂）')
})
