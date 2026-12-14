package me.moltea.newhorizon.item;

import java.util.List;

import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.Tier;
import net.minecraft.world.item.Tiers;
import net.minecraft.world.item.component.Tool;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.level.block.Block;

/**
 * 电动钻头工具等级（2026-12-13 用户定稿）。
 *
 * <p>两个档次都以「钻石镐」为母版：挖掘等级 = 钻石（能挖钻石镐能挖的一切）。
 * 差别只在钻头耐久与挖掘速度，按用户给的倍率：
 * <ul>
 *   <li>基础电动钻头：耐久 = 钻石镐(1561) × 1.10 ≈ 1717；速度 = 钻石(8.0) × 1.10 = 8.8</li>
 *   <li>高级电动钻头：耐久 = 钻石镐(1561) × 1.30 ≈ 2029；速度 = 钻石(8.0) × 1.20 = 9.6</li>
 * </ul>
 *
 * <p>电量（可挖次数）不在这里——它存在 {@link ElectricDrillItem} 的 CustomData 里：
 * 基础 3550 次（=3550 FE），高级 9800 次（=9800 FE）（2026-12-13 用户上调）。
 * 电量是「可挖方块数」计数器，归零后挖不动，但可通过标准 FE 能力充电续用；
 * 钻头耐久（本 Tier 的 uses）归零才是真正的永久损毁。
 *
 * <p>挖掘权限：普通镐规则 mineable/pickaxe，速度用本档 SPEED（覆盖 1.21 的 Tool 组件）。
 */
public enum ElectricDrillTier implements Tier {
    BASIC(Tiers.DIAMOND, 1717, 8.8f, 3550),
    ADVANCED(Tiers.DIAMOND, 2029, 9.6f, 9800);

    /** 电量 = 可挖次数上限（CustomData 里的 Charge 值域 0..chargeUses）。 */
    private final int chargeUses;
    private final Tier base;
    private final int uses;
    private final float speed;

    ElectricDrillTier(Tier base, int uses, float speed, int chargeUses) {
        this.base = base;
        this.uses = uses;
        this.speed = speed;
        this.chargeUses = chargeUses;
    }

    public int getChargeUses() {
        return chargeUses;
    }

    @Override
    public int getUses() {
        return uses;
    }

    @Override
    public float getSpeed() {
        // 1.21 起挖掘速度看 Tool 组件（createToolProperties），这里仅作属性展示一致。
        return speed;
    }

    @Override
    public float getAttackDamageBonus() {
        return base.getAttackDamageBonus();
    }

    @Override
    public int getEnchantmentValue() {
        return base.getEnchantmentValue();
    }

    @Override
    public Ingredient getRepairIngredient() {
        return base.getRepairIngredient();
    }

    @Override
    public TagKey<Block> getIncorrectBlocksForDrops() {
        return base.getIncorrectBlocksForDrops();
    }

    /** 普通镐挖掘规则：与原版 Tier 默认实现完全一致，只是速度用本档值。 */
    @Override
    public Tool createToolProperties(TagKey<Block> defaultMineableTag) {
        return new Tool(
                List.of(
                        Tool.Rule.deniesDrops(getIncorrectBlocksForDrops()),
                        Tool.Rule.minesAndDrops(defaultMineableTag, speed)
                ),
                1.0f,
                1
        );
    }
}
