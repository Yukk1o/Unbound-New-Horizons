// ============================================================
// 研磨机统一 v1（2026-11-23 用户定稿）
//
// 定案：
//   T1  EIO 半自磨机     enderio:sag_mill            （前期主力：矿石富集 + 园艺/杂项）
//   T2  IE 粉碎机        immersiveengineering:crusher（矿石直接出粉；银从这里才开始，镍已放开）
//   T3  ltxi 粉碎机      ltxi:grinder                （钛/铌/板岩钢，保持不动）
//
// 退役（本体配方删除 + JEI 隐藏）：
//   · EU 粉碎机      excessive_utilities:crusher
//   · Abyssia 破碎机 abyssia:crusher
//
// 材料上限（2026-12-16 重写）：
//   【锭→粉】主世界基础矿物全放开：铁/铜/金/银/镍/锡/铅/铝/铀/锇 的锭都能在
//           T1 SAG（含 EVO 基础磨粉机，共用 enderio:sag_milling 表）磨成对应粉，
//           输出统一走 c:dusts/*（MEK/IE 标准粉）。
//           ⚠ 铁/铜/金/铅/铀/铝/锇 原是被 ore_chain 删除的 EIO 原生配方，本脚本重发。
//   银矿/原银 富集仍保持抬档（只能走 IE T2），节奏不变。
//   T1 仍可处理：煤/钻石/绿宝石/红石/青金石/石英等杂项矿物
//
// 产出倍率：全部保持原值，本脚本只做"搬运"，不改任何现有倍率
//   SAG  矿石 1 原矿 + 33% 副产（磨珠可再放大）
//   IE   矿石 2 粉 + 10% 副产粉
//   ltxi 3 矿粒 + 35% 原矿
//
// 搬运说明（EU 47 条配方的去向）：
//   · 矿石类 12 条（煤/铁/金/钻石/绿宝石/红石/青金石/石英/沙/沙砾/骨/烈焰）
//     → SAG 与 IE 的原生配方本来就更好（例：EU 煤矿 4 煤；SAG 3 煤+60% 煤粉+0.5% 钻石），
//       不搬，直接随 EU 一起消失
//   · 花 → 染料   → 搬到 SAG（本篇 1 段）
//   · 地毯 → 线   → 搬到 SAG（本篇 2 段）
//   · 凋灵玫瑰    → 合并进 SAG 原有配方（本篇 1 段末）
//   · 仙人掌 → 绿色染料：原版熔炉就能烧，不需要搬
// ============================================================

ServerEvents.recipes(event => {

	const hasEIO = Platform.mods['enderio'] != null
	const hasIE = Platform.mods['immersiveengineering'] != null
	const hasEU = Platform.mods['excessive_utilities'] != null
	const hasAbyssia = Platform.mods['abyssia'] != null

	// --------------------------------------------------------
	// 0) 退役两台粉碎机
	//    EU：本体合成删掉，47 条配方按类型整批清空（有用的已在下面搬到 SAG）
	//    Abyssia：本体合成删掉；它没有数据驱动配方（运行时抄原版合成表/高炉表），
	//             无配方可搬，其星球矿早已在 recipes.js 里挂到 SAG
	// --------------------------------------------------------
	if (hasEU) {
		event.remove({ id: 'excessive_utilities:crusher' })
		event.remove({ type: 'excessive_utilities:crusher' })
	}
	if (hasAbyssia) {
		event.remove({ id: 'abyssia:crusher' })
	}

	// --------------------------------------------------------
	// 1) 花 → 染料（EU 原有 17 条里 SAG 缺的 7 条 + 凋灵玫瑰合并）
	//    SAG 原生已有：allium/azure_bluet/blue_orchid/dandelion/orange_tulip/
	//                  oxeye_daisy/peony/pink_tulip/poppy/red_tulip/rose_bush/
	//                  sunflower/white_tulip（走 0.8/0.6/0.3 三段概率）
	//    产出按 EU 原值给足（2~4 个，概率 100%），另加 10% 植物纤维保留 SAG 风味
	// --------------------------------------------------------
	if (hasEIO) {
		;[
			['minecraft:cornflower', 'minecraft:blue_dye', 2],
			['minecraft:lily_of_the_valley', 'minecraft:white_dye', 2],
			['minecraft:lilac', 'minecraft:magenta_dye', 4],
			['minecraft:pitcher_plant', 'minecraft:cyan_dye', 4],
			['minecraft:torchflower', 'minecraft:orange_dye', 2],
			['minecraft:beetroot', 'minecraft:red_dye', 2],
			['minecraft:cocoa_beans', 'minecraft:brown_dye', 2]
		].forEach(f => {
			event.custom({
				type: 'enderio:sag_milling',
				energy: 2400,
				input: { item: f[0] },
				outputs: [
					{ item: { count: f[2], id: f[1] } },
					{ chance: 0.1, item: { count: 1, id: 'enderio:plant_matter_green' } }
				]
			})
		})

		// 凋灵玫瑰：SAG 原配方只出 40% 凋零粉，EU 是 2 黑染料
		// → 整条重写（同输入只能有一条配方，写进去会顶掉原配方），两边都保留
		event.custom({
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { item: 'minecraft:wither_rose' },
			outputs: [
				{ item: { count: 2, id: 'minecraft:black_dye' } },
				{ chance: 0.4, item: { count: 1, id: 'enderio:withering_powder' } }
			]
		})
	}

	// --------------------------------------------------------
	// 2) 地毯 → 线（EU 原有 16 条）
	//    ⚠ 产出从 EU 的「3 线」降到「1 线」：
	//      2 羊毛 = 3 地毯，若 1 地毯 = 3 线，则 2 羊毛→9 线，而羊毛直接研磨只有 4 线，
	//      形成无限增殖（线→羊毛→地毯→更多线）。1 线/地毯 时 2 羊毛→3 线 < 4 线，闭环断掉。
	//    颜色染料作为 10% 副产保留（EU 原本就有）
	// --------------------------------------------------------
	if (hasEIO) {
		;['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
			'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'
		].forEach(c => {
			event.custom({
				type: 'enderio:sag_milling',
				energy: 2400,
				input: { item: 'minecraft:' + c + '_carpet' },
				outputs: [
					{ item: { count: 1, id: 'minecraft:string' } },
					{ chance: 0.1, item: { count: 1, id: 'minecraft:' + c + '_dye' } }
				]
			})
		})
	}

	// --------------------------------------------------------
	// 3) 银 / 镍 研磨（原 2026-11-24 分级：镍放开、银抬档）
	//    2026-12-16 用户定稿覆盖旧设定：主世界基础矿物的【锭→粉】
	//    EIO 半自磨机(sag_mill) 与 EVO 基础磨粉机(basic_sag_mill) 都要能做。
	//    两者共用 enderio:sag_milling 配方表，所以补两条配方即同时生效。
	//    现有 SAG 已有 铁/铜/金/锡/铅/铝/锇/铀 锭→粉，本次只补缺的 银、镍。
	//    ⚠ 只放开「锭→粉」：银矿/原矿 富集仍保持抬档删除（节奏不变），不会死锁。
	// --------------------------------------------------------
	if (hasEIO) {
		// 镍：矿石 → 粗矿（原料搬运，不增产出；沿用原配方）
		event.custom({
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'c:ores/nickel' },
			outputs: [
				{ item: { count: 1, id: 'immersiveengineering:raw_nickel' } },
				{ chance: 0.33, item: { count: 1, id: 'immersiveengineering:raw_nickel' } },
				{ chance: 0.15, item: { count: 1, id: 'minecraft:cobblestone' } }
			]
		})

		// 2026-12-16 新增：银锭 / 镍锭 → 对应粉（2400FE，与其它锭→粉同规格）
		//   粉输出走 c:dusts/* 标签（包内 IE 粉），与 IE 粉碎机锭→粉一致。
		event.custom({
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'c:ingots/silver' },
			outputs: [{ item: { count: 1, tag: 'c:dusts/silver' } }]
		})
		event.custom({
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'c:ingots/nickel' },
			outputs: [{ item: { count: 1, tag: 'c:dusts/nickel' } }]
		})

		// 2026-12-16 补全：主世界其余基础矿物【锭→粉】。
		//   背景：unbound_ore_chain.js 的 METALS.forEach 用
		//     event.remove({ id: 'enderio:sag_milling/${k}' })
		//   把 EIO 原生自带的 铁/铜/金/铅/铀/铝/锇 锭→粉全删了（注释「EIO 粉已退役」），
		//   而 unbound_dust_unify.js 又把 EIO 的 powdered_* 断源隐藏 —— 于是这些
		//   锭在 SAG/基础磨粉机里彻底磨不出粉。此处按「锭→统一粉」重发。
		//   输出用 c:dusts/* 标签：dust_unify 后每标签只剩 MEK/IE 标准粉，正是要的粉。
		//   本段配方 id 走 KubeJS 自动生成（kubejs:...），不会撞 ore_chain 删的 enderio:* id。
		//   锡(tin)原生未被删，一并覆盖成标签输出，全系口径一致。
		;[
			'iron', 'copper', 'gold', 'lead', 'uranium', 'aluminum', 'osmium', 'tin'
		].forEach(function (m) {
			event.custom({
				type: 'enderio:sag_milling',
				energy: 2400,
				input: { tag: 'c:ingots/' + m },
				outputs: [{ item: { count: 1, tag: 'c:dusts/' + m } }]
			}).id('kubejs:sag_milling/ingot_to_dust/' + m)
		})

		// 银护栏：仍拦 银矿/原银 富集（保留节奏），但放行银锭→粉
		;[
			'enderio_evolution:sag_milling/silver_ore',
			'enderio:sag_milling/silver_ore',
			'enderio:sag_milling/raw_silver'
		].forEach(id => event.remove({ id: id }))
	}

	// --------------------------------------------------------
	// 5) EnderIO Evolution 处理机器分级封顶：只留 1 级（基础）+ 2 级（生动）
	//    EVO 把「磨粉机 / 强化合金炉 / 浸泡桶」各做了 5 级升级链：
	//      basic(1) → vivid 生动(2) → crystalline 晶化(3) → melodic 旋律(4) → stellar 恒星(5)
	//    后三级只是更快/更省电，功能与 1~2 级完全重复，且把 EIO 的
	//    "初级机器"定位顶到中后期 → 按用户定稿删 3~5 级的成形配方
	//    ⚠ 双保险删除：id + 输出过滤
	//      EVO 的机器配方路径是 recipe/machine/xxx.json，id = enderio_evolution:machine/xxx
	//      只写 enderio_evolution:xxx 会漏（之前 simple_stirling_generator 那条就是这么漏的）
	// --------------------------------------------------------
	if (Platform.mods['enderio_evolution'] != null) {
		// 注意：Rhino 下 if 块里的 const 在 /reload 二次执行会报 redeclaration，必须用 var
		var EVO_CAPPED_TIERS = ['crystalline', 'melodic', 'stellar']
		var EVO_PROCESSORS = ['alloy_sag_mill', 'alloy_smelter', 'alloy_vat']
		EVO_CAPPED_TIERS.forEach(function (tier) {
			EVO_PROCESSORS.forEach(function (fam) {
				// 双保险：id（recipe/machine/xxx.json → enderio_evolution:machine/xxx）
				event.remove({ id: 'enderio_evolution:machine/' + tier + '_' + fam })
				// 输出过滤（自定义 type 若 getResultItem 可用，这条最稳）
				event.remove({
					type: 'enderio_evolution:machine_upgrade',
					output: 'enderio_evolution:' + tier + '_' + fam
				})
			})
		})
	}

	// --------------------------------------------------------
	// 6) 自检
	// --------------------------------------------------------
	console.info('[Unbound/研磨] 退役 EU 粉碎机=' + hasEU + ' Abyssia 破碎机=' + hasAbyssia +
		'；SAG(T1) 新增花 7 + 凋灵玫瑰 1 + 地毯 16；2026-12-16 放开银锭/镍锭→粉（基础矿物锭→粉齐全，银矿富集仍走 IE T2）；' +
		'EVO 处理机器封顶到 2 级（生动）')
})

// 两台退役机器隐藏出 JEI（本体配方删掉后，配方查看器里仍会列出机器本体）
ServerEvents.tags('item', event => {
	event.add('c:hidden_from_recipe_viewers', 'excessive_utilities:crusher')
	event.add('c:hidden_from_recipe_viewers', 'abyssia:crusher')

	// EVO 3~5 级处理机器：配方已删，本体一并隐藏，避免 JEI 里出现"做不出来的机器"
	;['crystalline', 'melodic', 'stellar'].forEach(function (tier) {
		;['alloy_sag_mill', 'alloy_smelter', 'alloy_vat'].forEach(function (fam) {
			event.add('c:hidden_from_recipe_viewers', 'enderio_evolution:' + tier + '_' + fam)
		})
	})
})
