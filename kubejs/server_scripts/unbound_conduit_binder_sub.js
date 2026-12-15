// ============================================================
// EIO 线缆配方 · 涂胶树脂替代粘合剂（2026-12-06 用户指令）
//
//   所有产物为 enderio:conduit 的线缆配方（原版 enderio %d 条 +
//   enderio_evolution %d 条）各生成一条替代配方：导管粘合剂 → 涂胶树脂
//   (kubejs:coated_resin)。原粘合剂版本保留不动，两版并存 JEI 都能查。
//   生成器：tmp_tex/gen_conduit_binder_sub.py（读 jar 内 JSON 原样转换）
//
//   ⚠ 排除清单（重生成时勿再加回）：
//   · conduit/construction_alloy_energy_conduit —— 2026-12-06 21:11 工作台配方
//     全退役，改走装配机（unbound_rubber.js：4超高压线圈+200mB液态橡胶→×8）
//   · conduit/crude_energy_conduit 的 I 位已手动改为 仅铜锭（2026-12-15，
//     原铜/铁二选一会与极速物品导管同形同料冲突），重生成后须再改回仅铜
// ============================================================
ServerEvents.recipes(event => {
	// ender_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_energy"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/ender_energy_conduit')
	// ender_energy_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:enhanced_energy"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_energy"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/ender_energy_conduit_upgrade')
	// ender_fluid
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"G":{"tag":"c:glass_blocks/fused_quartz"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","IGI","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_fluid"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/ender_fluid')
	// ender_fluid_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:pressurized_fluid"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_fluid"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/ender_fluid_conduit_upgrade')
	// energetic_item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"A":{"tag":"c:ingots/pulsating_alloy"},"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","IAI","BBB"],"result":{"components":{"enderio:conduit":"enderio:enhanced_item"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/energetic_item_conduit')
	// energetic_item_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:item"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:enhanced_item"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/energetic_item_conduit_upgrade')
	// energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/conductive_alloy"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio:energy"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/energy_conduit')
	// enhanced_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio:enhanced_energy"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/enhanced_energy_conduit')
	// enhanced_energy_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:energy"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:enhanced_energy"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/enhanced_energy_conduit_upgrade')
	// fluid_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"tag":"c:ingots/conductive_alloy"},"G":{"tag":"c:glass_blocks/clear"}},"pattern":["BBB","CGC","BBB"],"result":{"components":{"enderio:conduit":"enderio:fluid"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/fluid_conduit')
	// item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"tag":"c:ingots/conductive_alloy"},"I":{"tag":"c:ingots/pulsating_alloy"}},"pattern":["BBB","CIC","BBB"],"result":{"components":{"enderio:conduit":"enderio:item"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/item_conduit')
	// pressurized_fluid_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"G":{"tag":"c:glass_blocks/fused_quartz"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","IGI","BBB"],"result":{"components":{"enderio:conduit":"enderio:pressurized_fluid"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/pressurized_fluid_conduit')
	// pressurized_fluid_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:fluid"},"I":{"tag":"c:ingots/energetic_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:pressurized_fluid"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/pressurized_fluid_conduit_upgrade')
	// redstone_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/redstone_alloy"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio:redstone"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/redstone_conduit')
	// vibrant_item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"A":{"tag":"c:ingots/pulsating_alloy"},"B":{"item":"kubejs:coated_resin"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","IAI","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_item"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/vibrant_item_conduit')
	// vibrant_item_conduit_upgrade
	event.custom({"type":"minecraft:crafting_shaped","category":"building","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:enhanced_item"},"I":{"tag":"c:ingots/vibrant_alloy"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio:ender_item"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/vibrant_item_conduit_upgrade')
	// conduit/construction_alloy_energy_conduit —— 已移除（2026-12-06 21:11 用户指令：
	//   高强度铁合金能量导管/超高压能量导管工作台配方全部退役，改走装配机，
	//   见 unbound_rubber.js；remove 删不掉同 reload 的 custom，必须从源码移除）
	// conduit/crude_energy_conduit（2026-12-15：I 位由 铜/铁二选一 改为 仅铜锭，
	//   否则用铁锭时与 极速物品导管(speedy_item_conduit, BBB/III/BBB, I=铁锭) 同形同料冲突）
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"I":{"item":"minecraft:copper_ingot"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:crude_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_crude_energy_conduit')
	// conduit/crystalline_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:energetic_silver_energy_conduit"},"I":{"item":"enderio_evolution:crystalline_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:crystalline_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_crystalline_energy_conduit')
	// conduit/crystalline_pink_slime_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:crystalline_energy_conduit"},"I":{"item":"enderio_evolution:crystalline_pink_slime_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:crystalline_pink_slime_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_crystalline_pink_slime_energy_conduit')
	// conduit/energetic_silver_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:construction_alloy_energy_conduit"},"I":{"item":"enderio_evolution:energetic_silver_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:energetic_silver_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_energetic_silver_energy_conduit')
	// conduit/energetic_silver_energy_conduit_from_diamond
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"item":"minecraft:diamond"},"I":{"item":"enderio_evolution:energetic_silver_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:energetic_silver_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_energetic_silver_energy_conduit_from_diamond')
	// conduit/gold_crude_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:crude_energy_conduit"},"I":{"item":"enderio_evolution:crude_steel_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:gold_crude_energy_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_gold_crude_energy_conduit')
	// conduit/melodic_chemical_conduit
	event.custom({"neoforge:conditions":[{"type":"neoforge:mod_loaded","modid":"mekanism"}],"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:ender_chemical"},"I":{"item":"enderio_evolution:melodic_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:melodic_chemical_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_melodic_chemical_conduit')
	// conduit/melodic_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:crystalline_pink_slime_energy_conduit"},"I":{"item":"enderio_evolution:melodic_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:melodic_energy_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_melodic_energy_conduit')
	// conduit/melodic_fluid_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:ender_fluid"},"I":{"item":"enderio_evolution:melodic_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:melodic_fluid_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_melodic_fluid_conduit')
	// conduit/melodic_item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio:ender_item"},"I":{"item":"enderio_evolution:melodic_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:melodic_item_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_melodic_item_conduit')
	// conduit/speedy_item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"I":{"item":"minecraft:iron_ingot"}},"pattern":["BBB","III","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:speedy_item_conduit"},"count":8,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_speedy_item_conduit')
	// conduit/stellar_chemical_conduit
	event.custom({"neoforge:conditions":[{"type":"neoforge:mod_loaded","modid":"mekanism"}],"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:melodic_chemical_conduit"},"I":{"item":"enderio_evolution:stellar_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:stellar_chemical_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_stellar_chemical_conduit')
	// conduit/stellar_energy_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:melodic_energy_conduit"},"I":{"item":"enderio_evolution:stellar_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:stellar_energy_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_stellar_energy_conduit')
	// conduit/stellar_fluid_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:melodic_fluid_conduit"},"I":{"item":"enderio_evolution:stellar_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:stellar_fluid_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_stellar_fluid_conduit')
	// conduit/stellar_item_conduit
	event.custom({"type":"minecraft:crafting_shaped","category":"misc","key":{"B":{"item":"kubejs:coated_resin"},"C":{"type":"enderio:conduit","conduit_type":"enderio_evolution:melodic_item_conduit"},"I":{"item":"enderio_evolution:stellar_alloy_ingot"}},"pattern":["BBB","ICI","BBB"],"result":{"components":{"enderio:conduit":"enderio_evolution:stellar_item_conduit"},"count":6,"id":"enderio:conduit"}}).id('kubejs:conduit_alt/conduit_stellar_item_conduit')
	console.info('[EIO线缆] 涂胶树脂替代配方已注册：EIO 16 条 + EVO 16 条' )
})
