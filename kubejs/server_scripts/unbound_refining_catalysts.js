// ============================================================
// 精馏催化剂 · 单独获取配方（server，/reload 热更新）2026-12-16
//
//   两种催化剂在 startup 注册（unbound_refining_catalysts.js），
//   这里给各自一条独立工作台配方——不依附苯/甲苯产线，避免循环依赖。
//
//   ⚠ 2026-12-16 用户定案：苯/甲苯精馏是 LV 阶段工艺，催化剂获取配方
//     【全部材料必须 LV 阶段可获得】，否则卡死工艺链。
//     原用的 氧化铝砖(铌副产物 S4+) / 氧化钠渣(钛精炼) / 铁氧体粉(SoC 半导体链)
//     都是后期材料，已全部替换为 LV 料：
//       · 轻馏分催化剂（苯）：黏土球(分子筛载体·铝硅酸盐) + 铜锭(活性金属) + 石英(硅源)
//       · 重馏分催化剂（甲苯）：黏土球 + IE银板(酸性中心) + 铁锭(扩孔)
//     黏土球/铜/铁/石英/IE银板均为 LV 及以前可及，且两条配方用料不同、互不混淆。
//
//   两条配方只产「催化剂本体」；苯/甲苯精馏对催化剂是 chance:0.0（不消耗），
//   做成 1 个即可永久使用，这里仍给 ×2 作为缓冲。
// ============================================================
ServerEvents.recipes(event => {
	var BENZ = 'kubejs:benzene_catalyst'
	var TOL = 'kubejs:toluene_catalyst'

	event.remove({ output: BENZ })
	event.remove({ output: TOL })

	// 轻馏分精馏催化剂：黏土球(铝硅酸盐分子筛载体) + 铜锭(活性组分) + 石英(硅源)
	event.shaped('2x ' + BENZ, [
		'A B',
		' C ',
		'A B'
	], {
		A: 'minecraft:clay_ball',
		B: 'minecraft:copper_ingot',
		C: 'minecraft:quartz'
	}).id('kubejs:catalyst/benzene')

	// 重馏分精馏催化剂：黏土球 + IE银板(酸性中心) + 铁锭(扩孔骨架)
	event.shaped('2x ' + TOL, [
		'A B',
		' C ',
		'A B'
	], {
		A: 'minecraft:clay_ball',
		B: 'immersiveengineering:plate_silver',
		C: 'minecraft:iron_ingot'
	}).id('kubejs:catalyst/toluene')

	console.info('[精馏催化剂] LV获取配方 ×2：轻馏分(黏土+铜+石英) / 重馏分(黏土+银板+铁)')
})
