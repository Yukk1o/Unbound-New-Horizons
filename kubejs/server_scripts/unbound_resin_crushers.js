// ============================================================
// 树脂来源扩充（2026-11-24 用户定稿）
//   「树脂的获取方式在所有粉碎机里都加一遍」
//   原状：只有 EIO 半自磨机（SAG）吃原木 → 60% 树脂 + 40% 木炭
//   新增（输入统一 #minecraft:logs，含去皮原木/菌柄）：
//     · unbound 粉碎机 Mk1~4   unbound:crushing         原木 → 树脂 ×1
//     · IE 粉碎机              immersiveengineering:crusher  原木 → 树脂 ×1 + 40% 木炭
//     · ltxi 粉碎机            ltxi:grinding            原木 → 树脂 ×1 + 25% 木炭
//     · Mekanism 粉碎机        mekanism:crushing        原木 → 树脂 ×1
//   不动的：
//     · EIO SAG 保持原样（0.6 树脂 + 0.4 木炭，T1 的"便宜但有概率"）
//     · EU 粉碎机 / Abyssia 破碎机：本包已退役（本体配方删、配方表清空、JEI 隐藏）
//     · 锯木机不是粉碎机（原木 → 6 木板 + 锯末），未改
//     · Create 未安装；spaceploitation 没有独立粉碎机（只有星体模拟器的研磨展示类）
// ⚠ Rhino：条件块内一律 var
// ============================================================
ServerEvents.recipes(event => {

	var LOGS = 'minecraft:logs'
	var RESIN = 'kubejs:resin'

	// ---------- 1) unbound 粉碎机 Mk1~4 ----------
	if (Platform.mods['unbound'] != null) {
		event.custom({
			type: 'unbound:crushing',
			ingredient: { tag: LOGS },
			result: { id: RESIN, count: 1 }
		})
	}

	// ---------- 2) IE 粉碎机（T2）：树脂 + 木炭副产 ----------
	if (Platform.mods['immersiveengineering'] != null) {
		event.custom({
			type: 'immersiveengineering:crusher',
			energy: 2400,
			input: { tag: LOGS },
			result: { id: RESIN, count: 1 },
			secondaries: [
				{ chance: 0.4, output: { item: 'minecraft:charcoal' } }
			]
		})
	}

	// ---------- 3) ltxi 粉碎机（T3） ----------
	if (Platform.mods['ltxi'] != null) {
		event.custom({
			type: 'ltxi:grinding',
			ingredients: [{ count: 1, tag: LOGS }],
			item_results: [
				{ count: 1, id: RESIN },
				{ chance: 0.25, count: 1, id: 'minecraft:charcoal' }
			]
		})
	}

	// ---------- 4) Mekanism 粉碎机（中后期，单产出） ----------
	if (Platform.mods['mekanism'] != null) {
		event.custom({
			type: 'mekanism:crushing',
			input: { count: 1, tag: LOGS },
			output: { count: 1, id: RESIN }
		})

		// 甘蔗 → 含树脂生物质 ×1（2026-12-11 复刻 ltxi:grinding/grind_sugar_cane）
		//   原配方：甘蔗×1 → 含树脂生物质×1 + 糖×2；MEK 粉碎单产出，糖副产无法保留
		event.custom({
			type: 'mekanism:crushing',
			input: { count: 1, tag: 'c:crops/sugar_cane' },
			output: { count: 1, id: 'ltxi:resinous_biomass' }
		}).id('kubejs:resin_crush/sugar_cane_mek')

		// 竹子 → 含树脂生物质 ×1（复刻 ltxi:grinding/grind_bamboo）
		event.custom({
			type: 'mekanism:crushing',
			input: { count: 1, item: 'minecraft:bamboo' },
			output: { count: 1, id: 'ltxi:resinous_biomass' }
		}).id('kubejs:resin_crush/bamboo_mek')
	}

	console.info('[树脂来源] 已写入 unbound / IE / ltxi / Mek 粉碎机（SAG 保持 60% 原样）')
})
