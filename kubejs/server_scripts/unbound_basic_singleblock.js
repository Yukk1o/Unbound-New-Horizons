// ============================================================
// 基础系列单方块机器 · 车床配方（server，/reload 生效）  2026-12-11
//
//   ⚠ 2026-12-11 改版：基础激光切割/冲压/电弧炉的配方镜像迁移到
//   zz_unbound_series_mirror.js（global 捕获版，与 MMCR 池解耦）——
//   删除 MMCR 电弧炉/冲压机后，MMCR 把指向死池的 machine_recipe 全部
//   "unknown recipe pool" 丢弃，旧 forEachRecipe 镜像断粮归零。
//   本文件只保留车床配方（不依赖 MMCR 池）。
//
//   基础车床造棒（④ 2026-12-11 用户定稿）：
//     只要锭进去，统一出来 4 个棒；工时按材料强度 4~20 秒（80~400t）。
//     功率：基础阶级 40 FE/t（对齐冲压机定位）。
//   高级车床造棒（⑤ 2026-12-11 用户要求，对齐钛滚珠惯例）：
//     同一批棒，工时减半，功率 280 FE/t（高级档下限，与钛滚珠一致）。
//
//   四氟乙烯条没有锭形态（流体固化机成型），车床吃它的致密固体
//   「四氟乙烯块」：1 块 ↔ 4 条，与冲压机 4 条→1 块正好互逆不刷材料。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	// ---------- ④⑤ 车床 · 造棒配方（基础 + 高级）----------
	// [产出, 输入(item/tag), 基础工时t, 秒数备注]
	var RODS = [
		['immersiveengineering:stick_iron',       { tag: 'c:ingots/iron' },      80,  '铁 4s'],
		['immersiveengineering:stick_aluminum',   { tag: 'c:ingots/aluminum' },  80,  '铝 4s'],
		['kubejs:tetrafluoroethylene_rod',        { item: 'kubejs:tetrafluoroethylene_block' }, 80, 'TFE 4s（块↔条互逆）'],
		['immersiveengineering:stick_steel',      { tag: 'c:ingots/steel' },     160, '钢 8s'],
		['kubejs:composite_alloy_rod',            { item: 'kubejs:composite_alloy_ingot' }, 200, '复合合金 10s'],
		['kubejs:titanium_rod',                   { tag: 'c:ingots/titanium' },  240, '钛 12s'],
		['kubejs:aerospace_composite_rod',        { item: 'kubejs:aerospace_composite_ingot' }, 320, '航天复合 16s'],
		['immersiveengineering:stick_netherite',  { tag: 'c:ingots/netherite' }, 400, '下界合金 20s']
	]
	RODS.forEach(function (r, i) {
		var input = r[1].tag ? { tag: r[1].tag, count: 1 } : { item: r[1].item, count: 1 }
		// 基础车床：40 FE/t，材料强度工时
		event.custom({
			type: 'new_horizoncore:basic_lathe',
			priority: 0,
			duration: r[2],
			inputs: {
				item: [{ content: input }],
				forge_energy: [{ content: 40, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: r[0], count: 4 } }]
			}
		}).id('kubejs:basic_lathe/rod_' + i)
		// 高级车床：工时减半、280 FE/t（与钛滚珠基础400t/高级200t·280FE 同惯例）
		event.custom({
			type: 'new_horizoncore:advanced_lathe',
			priority: 0,
			duration: Math.round(r[2] / 2),
			inputs: {
				item: [{ content: input }],
				forge_energy: [{ content: 280, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: r[0], count: 4 } }]
			}
		}).id('kubejs:advanced_lathe/rod_' + i)
	})
	console.info('[基础系列] 车床造棒配方：基础 ' + RODS.length + ' 条（40FE/t，4~20s）+ 高级 ' +
		RODS.length + ' 条（280FE/t，工时减半）')
})
