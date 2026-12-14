// ============================================================================
// Unbound | 电动钻头 组装配方（2026-12-13 用户定稿）
// ────────────────────────────────────────────────────────────────────────────
// 结构：钻头头(drill_head) + 电动单元(power_unit) → 完整电钻(electric_drill)
//   · 基础电动钻头 = 基础钻头（复合合金配色）+ 基础电动单元（LV）→ 工作台无序
//   · 高级电动钻头 = 高级钻头（原色）+ 高级电动单元（MV）→ 工作台无序
//
// 拆卸/返还：钻头耐久归零损毁时，由 COREMOD 的 ElectricDrillItemStackMixin
//           自动把对应电动单元返还给玩家（见 Java 层，不在此脚本）。
// 电量：合成出的电钻是「没电」状态（不带 Charge 标签 = 0，见 ElectricDrillItem.getCharge），
//       需先 FE 充能；创造栏另放满电款供直接取用（见 NHCreativeTabs）。
// ============================================================================

ServerEvents.recipes(event => {
  // 基础电动钻头
  event.shapeless('new_horizoncore:basic_electric_drill', [
    'new_horizoncore:basic_drill_head',
    'new_horizoncore:basic_power_unit'
  ]).id('new_horizoncore:electric_drill/basic_assemble')

  // 高级电动钻头
  event.shapeless('new_horizoncore:advanced_electric_drill', [
    'new_horizoncore:advanced_drill_head',
    'new_horizoncore:advanced_power_unit'
  ]).id('new_horizoncore:electric_drill/advanced_assemble')
})
