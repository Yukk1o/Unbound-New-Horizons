// ============================================================
// 火箭燃料 → 煤油 (RP-1) 产线重构
// 考据：人类第一种载人火箭 = 苏联东方一号 Vostok 1（1961-04-12，加加林），
//       由 Vostok-K 8K72K 发射，三级均用液氧/煤油（LOX / RP-1，苏牌 T-1）。
//       故"对应的燃料名字"= 煤油 / RP-1。
// 产物流体真实 ID = unbound:rocket_fuel（包内燃气轮机配方已在用）；
//       unbound:chemical 只是 lang 内部别名，不能当流体 ID。
// 删除：燃料厂配方 + 火箭燃料罐两条工作台配方；方块/物品/硬编码逻辑均保留。
// 新增：MMCR 化学反应釜产煤油（煤焦油深度加氢，主世界自给路线）。
// ============================================================

ServerEvents.recipes(event => {
	// ---------- ① 删除旧配方（只删配方，不动方块/物品/机器逻辑）----------
	event.remove({ id: 'unbound:refinery' })                       // 燃料厂合成配方
	event.remove({ id: 'unbound:fuel_canister_from_hydrogen' })     // 燃料罐（氢电池路线）
	event.remove({ id: 'unbound:fuel_canister_from_methane' })      // 燃料罐（甲烷晶体路线）

	// ---------- ② 新增煤油产线：MMCR 化学反应釜 ----------
	// 煤焦油 600mB + 氢 1500mB → 煤油 600mB（400t / 64FE/t）
	// 氢量用 1500 而非 1000：尼龙链②B 是「煤焦油600+氢1000→加氢焦油600」，
	//   若完全同输入会与反应釜配方匹配冲突；1500 对应更深加氢，考据上合理。
	// 2026-12-16 防串方（CL #29）：与「加氢焦油=氢1000+焦油600」部分重叠。
	//   MBD2 按 priority 升序取首个匹配，故高阶（氢1500）煤油给 priority=-1 优先：
	//     投 1500 氢 → 煤油优先命中；投 1000~1499 氢 → 只匹配加氢焦油。
	global.UB_CHEM_REACTOR(event, 400, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:coal_tar' }, amount: 600 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrogen', amount: 1500 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'unbound:rocket_fuel', amount: 600 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		], 'unboundmm:chem_reactor/kerosene_from_coal_tar', -1)

	console.info('[煤油产线] 已删燃料厂/燃料罐3条旧配方；新增 煤焦油600+氢1500 → 煤油600（MMCR反应釜 400t/64FE）')
})
