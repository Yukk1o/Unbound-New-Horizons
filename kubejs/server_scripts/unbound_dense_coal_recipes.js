// ============================================================
// 高密度焦煤 · 配方链（server，/reload 生效）  2026-12-10 20:21
//
//   ① 密实化（焦化机，新增流体输入口）
//        焦煤 immersiveengineering:coal_coke ×1
//      + 煤焦油 kubejs:coal_tar 500mB（粘结剂，焦化机自家副产，闭环）
//      → 高密度焦煤 kubejs:dense_coking_coal ×1
//      600t（30s）/ 2048 FE/t，与普通焦化同档
//
//   ② 粉碎（MEK 粉碎机）
//        高密度焦煤 ×1 → 高密度焦煤粉 ×2
//
//   燃烧值见 data/neoforge/data_maps/item/furnace_fuels.json：
//      焦煤 2000 / 高密度焦煤 3000（1.5 倍）
// ============================================================
ServerEvents.recipes(event => {
	// ---------- ① 焦化机：焦煤 + 煤焦油 → 高密度焦煤 ----------
	event.custom({
		type: 'new_horizoncore:coking',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'immersiveengineering:coal_coke', count: 1 } }
			],
			fluid: [
				{ content: { fluid: 'kubejs:coal_tar', amount: 500 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'kubejs:dense_coking_coal', count: 1 } }
			]
		}
	}).id('kubejs:dense_coal/densification')

	// ---------- ② MEK 粉碎机：高密度焦煤 → 高密度焦煤粉 ×2 ----------
	event.custom({
		type: 'mekanism:crushing',
		input: { count: 1, item: 'kubejs:dense_coking_coal' },
		output: { count: 2, id: 'kubejs:dust_dense_coking_coal' }
	}).id('kubejs:dense_coal/dust_from_coal')

	console.info('[高密度焦煤] 2 条配方：焦煤+煤焦油500mB→高密度焦煤（600t/2048）／粉碎→粉×2')
})
