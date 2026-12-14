// 【2026-12-04 停用】用户要求全部配方仅支持化学品；已无任何配方调用 mmcrDual()。
// 以下工具函数保留作备份，不再参与配方注册。
// ============================================================
// MMCR · MEK 双形态物质通用层（server 脚本，/reload 生效）  2026-12-03
// ============================================================
// 【事实】Mekanism 10.7 / MC 1.21.1 里，同一物质被登记进两个互不相通的注册表，
//   ID 完全一样，中文名只差"液态"两个字：
//     Chemical 注册表  mekanism:hydrofluoric_acid  → "氢氟酸"     气体，MEK 化学管道/化学储罐
//     Fluid    注册表  mekanism:hydrofluoric_acid  → "液态氢氟酸"  桶/流体管道/IE 管
//   （MEK 自己的机器靠"旋转冷凝器"在两形态间互转，MMCR 多方块没有这层自动兼容：
//     化学端口只认 ChemicalStack，流体端口只认 FluidStack。）
//
//   同构的一共 14 种（外加蒸汽/盐水/重水/营养糊剂也是同构，一起收进来）：
//     氯 chlorine / 乙烯 ethene / 氢氟酸 hydrofluoric_acid / 氢 hydrogen /
//     氯化氢 hydrogen_chloride / 锂 lithium / 氧 oxygen / 钠 sodium /
//     二氧化硫 sulfur_dioxide / 三氧化硫 sulfur_trioxide / 硫酸 sulfuric_acid /
//     过热钠 superheated_sodium / 六氟化铀 uranium_hexafluoride / 氧化铀 uranium_oxide
//
// 【为什么不能一条配方吃两种】
//   MMCR 的 requirements 是 AND 语义（全部满足才开工），没有 OR 分支，
//   所以数据层做不到"这条配方既吃气又吃液"。
//
// 【本文件的解法】
//   同一产物并列注册两条配方：原配方（chemical）+ 镜像配方（fluid）。
//   机器按实际装了哪种接口自动命中其中一条；两条完全等价（同时长/同电耗/同产出）。
//   镜像配方不写死具体流体 id，而是用 c: 通用标签：
//     - 一次覆盖 still / flowing 两个变体（mekanism:xxx 与 mekanism:flowing_xxx）
//     - 别的模组注册进同一标签的同名流体（例如 IE 的蒸汽也在 c:steam）也一并可用
//
// 【用法】
//   原来：event.custom({ type:'mmcr:machine_recipe', ... })
//   现在：mmcrDual(event, { type:'mmcr:machine_recipe', ... })
//   没有可替换项时（纯物品/纯 kubejs 流体配方）只注册原配方，行为不变。
// ============================================================

var MMCR_DUAL_FLUID_TAG = {
	'mekanism:brine': 'c:brine',
	'mekanism:chlorine': 'c:chlorine',
	'mekanism:ethene': 'c:ethene',
	'mekanism:heavy_water': 'c:heavy_water',
	'mekanism:hydrofluoric_acid': 'c:hydrofluoric_acid',
	'mekanism:hydrogen': 'c:hydrogen',
	'mekanism:hydrogen_chloride': 'c:hydrogen_chloride',
	'mekanism:lithium': 'c:lithium',
	'mekanism:nutritional_paste': 'c:nutritional_paste',
	'mekanism:oxygen': 'c:oxygen',
	'mekanism:sodium': 'c:sodium',
	'mekanism:steam': 'c:steam',
	'mekanism:sulfur_dioxide': 'c:sulfur_dioxide',
	'mekanism:sulfur_trioxide': 'c:sulfur_trioxide',
	'mekanism:sulfuric_acid': 'c:sulfuric_acid',
	'mekanism:superheated_sodium': 'c:superheated_sodium',
	'mekanism:uranium_hexafluoride': 'c:uranium_hexafluoride',
	'mekanism:uranium_oxide': 'c:uranium_oxide'
}

/**
 * 把一条 MMCR 配方的 requirements 里的 chemical 输入换成同物质的 c: 流体标签输入。
 * 返回 { requirements, replaced }；replaced = 被替换的条目数（0 表示无需镜像）。
 */
function mmcrFluidizeRequirements(requirements) {
	var out = []
	var replaced = 0
	for (var i = 0; i < requirements.length; i++) {
		var r = requirements[i]
		var tag = (r != null && r.type === 'mekanism:chemical' && r.io !== 'output')
			? MMCR_DUAL_FLUID_TAG[r.id]
			: null
		if (tag != null) {
			out.push({
				type: 'minecraft:fluid',
				io: 'input',
				fluid: { tag: tag },
				amount: r.amount
			})
			replaced++
		} else {
			out.push(r)
		}
	}
	return { requirements: out, replaced: replaced }
}

/**
 * 注册一条 MMCR 配方，并在需要时追加一份"流体形态"镜像配方。
 *
 * @param event  ServerEvents.recipes 的 event
 * @param recipe mmcr:machine_recipe 的完整定义（JS 对象）
 * @return       原配方注册后的 KubeRecipe（保持链式 .id() 可用）
 */
function mmcrDual(event, recipe) {
	var primary = event.custom(recipe)
	var reqs = recipe.requirements
	if (reqs == null || !Array.isArray(reqs)) return primary

	var res = mmcrFluidizeRequirements(reqs)
	if (res.replaced <= 0) return primary

	// 深拷贝一份，只换 requirements；其余（tick_time / parallelized / 输出 / 能量）原样沿用
	var mirror = JSON.parse(JSON.stringify(recipe))
	mirror.requirements = res.requirements
	event.custom(mirror)
	return primary
}
