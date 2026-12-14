// ============================================================
// 宇航服四件套：航天级复合合金材料板 → 尼龙布（2026-12-02 用户定稿）
// ------------------------------------------------------------
// 原配方在 unbound 的内嵌数据包 `META-INF/jarjar/unbound_pack.jar` 里，
// 不在 mods 根目录的 jar 里，所以直接改文件会随更新丢失；这里用
// event.remove + 原 pattern 重放，只把 P 这一格的材料换掉，其余不动。
//
//   头盔 spacesuit_helmet     ["PPP","GFG"]        P×3
//   胸甲 spacesuit_chestplate ["P P","PKP","PVP"]  P×5
//   护腿 spacesuit_leggings   ["PWP","P P","P P"]  P×6
//   靴子 spacesuit_boots      ["P P","T T"]        P×2
//   合计 16 块材料板 → 16 块尼龙布
// ============================================================

ServerEvents.recipes(event => {
	var CLOTH = 'kubejs:nylon_cloth'

	;[
		// 头盔：光学玻璃做面窗、空气滤芯做呼吸口
		['unbound:spacesuit_helmet', ['PPP', 'GFG'],
			{ P: CLOTH, G: 'unbound:optical_glass', F: 'unbound:air_filter' }],
		// 胸甲：压缩机做供气、泄压阀做调压
		['unbound:spacesuit_chestplate', ['P P', 'PKP', 'PVP'],
			{ P: CLOTH, K: 'unbound:compressor', V: 'unbound:valve' }],
		// 护腿：一侧走线
		['unbound:spacesuit_leggings', ['PWP', 'P P', 'P P'],
			{ P: CLOTH, W: 'unbound:wiring' }],
		// 靴子：底部两片隔热瓦
		['unbound:spacesuit_boots', ['P P', 'T T'],
			{ P: CLOTH, T: 'unbound:heat_tile' }]
	].forEach(function (r) {
		event.remove({ id: r[0] })
		// 显式钉死 id：KubeJS 默认会给 kubejs:spacesuit_*，
		// 这里统一成 kubejs:spacesuit_*，与 data/unbound/advancement/recipes 里的引用对齐
		event.shaped(r[0], r[1], r[2]).id('kubejs:' + r[0].split(':')[1])
	})

	console.info('[宇航服] 四件套已重写：航天级复合合金材料板 → 尼龙布（共 16 块）')
})
