// ============================================================
// 真空燃气轮机 运行配方（server，/reload 生效）
//
//   机器：new_horizoncore:vacuum_gas_turbine
//   配方类型：new_horizoncore:vacuum_gas_turbine
//   全维度可用（地球/月球）：燃气在真空腔里靠 氧气/烟气 氧化放热，恒定 1680 FE/t。
//
//   ★ 2026-12-12 修复空转：输入与输出都是 perTick —— MBD 每 tick 校验燃料，
//     没有燃气/辅助气时该 tick 直接不匹配，不会凭空发电。旧版输入只在启动时
//     扣一次、输出却每 tick 写，空输入一旦被绕过就会一路发到能量槽满。
//
//   燃气 = 包内现实中属于「燃气」范畴的气体燃料，共 6 种：
//     ① 硝基苯 kubejs:nitrobenzene      流体 —— 最优燃料（用量最少）
//     ② 苯     kubejs:benzene           流体
//     ③ 甲烷   mekanismelements:methane 化学品（天然气主成分）
//     ④ 氢     mekanism:hydrogen        化学品
//     ⑤ 氨     mekanismelements:ammonia 化学品
//     ⑥ 乙烯   mekanism:ethene          化学品 —— 燃烧效率较低（用量最大）
//   ※ 甲醇已移除（2026-12-12）：mekanismelements:methanol 化学品在本包中从未注册
//     （Mekanism/MekanismElements 均无，仅残留桶贴图与语言文件）。引用它会让 MBD2
//     把整条配方输入解析为空 → 产生"无燃料空转发电"的幽灵配方（空转病因，已修复）。
//
//   输入槽限制：机器有 2 流体槽 + 1 化学品槽。
//     · 流体燃气（硝基苯/苯）→ 燃气占流体槽①，辅助占流体槽② 或 化学品槽
//     · 化学品燃气（甲烷/氢/乙烯/氨/甲醇）→ 燃气占化学品槽，辅助走流体槽
//
//   输出：每 tick 1680 FE + 每 2400t（2 分钟）1 个烟灰 kubejs:soot
//   用量口径（每 tick）：硝基苯 3 最少 → 乙烯 6 最多；烟气按 2/3（省 1/3）
// ============================================================

const VGT_TYPE = 'new_horizoncore:vacuum_gas_turbine'
const VGT_DURATION = 2400            // 2 分钟 @20tps 出一个烟灰
const VGT_FE = 1680                  // 恒定发电功率 FE/t
const VGT_SOOT = 1                   // 每周期烟灰数

ServerEvents.recipes(event => {
	// 先清空本配方类型的全部旧配方，再注册干净清单。
	event.remove({ type: VGT_TYPE })

	// [代号, 形态 fluid|chem, 燃气 id, 每 tick 燃气用量, 每 tick 氧气用量 mB]
	// 梯度：硝基苯最少（最优）→ 乙烯最多（效率较低）
	const GASES = [
		['nitrobenzene', 'fluid', 'kubejs:nitrobenzene',          3,  3],  // 最优燃料
		['benzene',      'fluid', 'kubejs:benzene',               3,  3],
		['methane',      'chem',  'mekanismelements:methane',     4,  4],  // 天然气
		['hydrogen',     'chem',  'mekanism:hydrogen',            4,  4],
		['ammonia',      'chem',  'mekanismelements:ammonia',     5,  5],
		['ethene',       'chem',  'mekanism:ethene',              6,  6]   // 效率较低
	]

	// 烟气利用率比氧气多 50% → 等效辅助量按 2/3 给（省 1/3）
	const flueAmount = o2 => Math.max(1, Math.round(o2 * 2 / 3))

	const sootOut = () => [{ content: { item: 'kubejs:soot', count: VGT_SOOT } }]
	const feOut = () => [{ content: VGT_FE, perTick: true }]
	// 关键：输入全部 perTick —— 每 tick 校验并扣燃料，空槽即不匹配
	const fin = content => ({ content, perTick: true })
	const cin = content => ({ content, perTick: true })

	GASES.forEach(g => {
		const [name, phase, id, fuelAmt, oxygenAmt] = g
		const gasIn = phase === 'fluid'
			? { fluid: id, amount: fuelAmt }
			: { chemical: id, amount: fuelAmt }

		if (phase === 'fluid') {
			// ① 燃气(流体①) + 氧气(流体②)
			event.custom({
				type: VGT_TYPE,
				duration: VGT_DURATION,
				priority: 0,
				inputs: { fluid: [
					fin(gasIn),
					fin({ tag: 'c:oxygen', amount: oxygenAmt })
				] },
				outputs: { forge_energy: feOut(), item: sootOut() }
			}).id('kubejs:vacuum_gas_turbine/' + name + '_oxygen')

			// ② 燃气(流体①) + 烟气(流体②，省 1/3)
			event.custom({
				type: VGT_TYPE,
				duration: VGT_DURATION,
				priority: 1,
				inputs: { fluid: [
					fin(gasIn),
					fin({ fluid: 'kubejs:flue_gas', amount: flueAmount(oxygenAmt) })
				] },
				outputs: { forge_energy: feOut(), item: sootOut() }
			}).id('kubejs:vacuum_gas_turbine/' + name + '_flue')

			// ③ 燃气(流体①) + MEK 化学品氧(化学品槽)
			event.custom({
				type: VGT_TYPE,
				duration: VGT_DURATION,
				priority: 2,
				inputs: {
					fluid: [fin(gasIn)],
					mek_chemical: [cin({ chemical: 'mekanism:oxygen', amount: oxygenAmt })]
				},
				outputs: { forge_energy: feOut(), item: sootOut() }
			}).id('kubejs:vacuum_gas_turbine/' + name + '_chemical_oxygen')
		} else {
			// 燃气占化学品槽，辅助氧走流体槽
			// ① 燃气(化学品) + 氧气(流体)
			event.custom({
				type: VGT_TYPE,
				duration: VGT_DURATION,
				priority: 0,
				inputs: {
					fluid: [fin({ tag: 'c:oxygen', amount: oxygenAmt })],
					mek_chemical: [cin(gasIn)]
				},
				outputs: { forge_energy: feOut(), item: sootOut() }
			}).id('kubejs:vacuum_gas_turbine/' + name + '_oxygen')

			// ② 燃气(化学品) + 烟气(流体，省 1/3)
			event.custom({
				type: VGT_TYPE,
				duration: VGT_DURATION,
				priority: 1,
				inputs: {
					fluid: [fin({ fluid: 'kubejs:flue_gas', amount: flueAmount(oxygenAmt) })],
					mek_chemical: [cin(gasIn)]
				},
				outputs: { forge_energy: feOut(), item: sootOut() }
			}).id('kubejs:vacuum_gas_turbine/' + name + '_flue')
		}
	})

	console.info('[真空燃气轮机] 14 条燃气配方已注册（2 流体燃气×3 + 4 化学品燃气×2，甲醇因包内未注册该化学品而移除），1680 FE/t，2 分钟 1 烟灰')
})
