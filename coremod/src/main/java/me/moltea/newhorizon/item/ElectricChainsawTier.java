package me.moltea.newhorizon.item;

import java.util.List;

import net.minecraft.tags.BlockTags;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.Tier;
import net.minecraft.world.item.Tiers;
import net.minecraft.world.item.component.Tool;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.level.block.Block;

/**
 * 电动链锯工具等级（2026-12-13 用户定稿）。
 *
 * <p>数据设计沿用电动钻头，唯一差别是<b>基准工具 = 钻石斧</b>（而不是电钻的钻石镐）：
 * 挖掘等级 = 钻石，工具标签 = {@code mineable/axe}（由 {@link net.minecraft.world.item.AxeItem}
 * 构造时传入本 Tier 的 {@code createToolProperties}），因此能正确砍伐木头/原木。
 *
 * <ul>
 *   <li>基础电动链锯：耐久 = 钻石斧(1561) × 1.10 ≈ 1717；速度 = 钻石(8.0) × 1.10 = 8.8</li>
 *   <li>高级电动链锯：耐久 = 钻石斧(1561) × 1.30 ≈ 2029；速度 = 钻石(8.0) × 1.20 = 9.6</li>
 * </ul>
 *
 * <p>电量（可挖次数）存在 {@link ElectricChainsawItem} 的 CustomData 里：
 * 基础 3550 次（=3550 FE），高级 9800 次（=9800 FE），换率 1 次 = 1 FE。
 * 电量归零挖不动，可标准 FE 充电续用；耐久归零才永久损毁并返还电动单元。
 */
public enum ElectricChainsawTier implements Tier {
    BASIC(Tiers.DIAMOND, 1717, 8.8f, 3550),
    ADVANCED(Tiers.DIAMOND, 2029, 9.6f, 9800);

    private final int chargeUses;
    private final Tier base;
    private final int uses;
    private final float speed;

    ElectricChainsawTier(Tier base, int uses, float speed, int chargeUses) {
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

    /** 普通斧挖掘规则：与原版 Tier 默认实现完全一致，只是速度用本档值。
     *  defaultMineableTag 由 AxeItem 构造时传入 mineable/axe。 */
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
