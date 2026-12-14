// ============================================================
// 石墨链（S2-3 电极成型机 → S5 线圈发热层）2026-12-10 二轮
//
//   ① 焦炭粉来源：MEK 粉碎机  焦炭 ×1 → 焦炭粉 ×1
//       （用户定：全包无任何 dust_coke 来源，电极成型机永远吃不到料）
//   ② 电极成型机（Java 硬编码）：焦炭粉 ×8 + 杂酚油 500mB + 杆模具 → 石墨电极 ×2
//   ③ 二次加工：石墨电极 ×2 + 焊锡 →(高级装配机)→ 高定向热解石墨锭 ×1
//       （HOPG 是线圈的「唯一发热层」，必须先压成锭才能绕进线圈）
//
//   ⚠ 石墨电极 / HOPG 锭 都是自建物品（kubejs:graphite_electrode / hop_graphite_ingot）
//   ⚠ 电极成型机的工艺在方块实体里，JEI 分类见 NHHardcodedJeiPlugin
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var COKE = 'immersiveengineering:coal_coke'
	var DUST = 'immersiveengineering:dust_coke'
	var ELECTRODE = 'kubejs:graphite_electrode'
	var INGOT = 'kubejs:hop_graphite_ingot'

	// ---------- ① 焦炭 → 焦炭粉（MEK 粉碎机）----------
	event.remove({ type: 'mekanism:crushing', output: DUST })
	event.custom({
		type: 'mekanism:crushing',
		input: { count: 1, item: COKE },
		output: { count: 1, id: DUST }
	}).id('unbound:crushing/coal_coke_to_dust')

	// ---------- ③ 石墨电极 → 高定向热解石墨锭（高级装配机）----------
	event.remove({ type: 'unbound:advanced_assembling', output: INGOT })
	event.custom({
		type: 'unbound:advanced_assembling',
		duration: 120,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: ELECTRODE, count: 2 } }
			],
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 10 } }],
			forge_energy: [{ content: 352, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: INGOT, count: 1 } }]
		}
	}).id('unbound:advanced_assembling/hop_graphite_ingot')

	console.info('[石墨链] 焦炭→焦炭粉（MEK 粉碎）+ 2 电极→1 HOPG 锭（高级装配机）')
})
