package me.moltea.newhorizon.item;

import java.util.ArrayList;
import java.util.List;

import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.Tier;
import net.minecraft.world.item.Tiers;
import net.minecraft.world.item.component.Tool;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.level.block.Block;

/**
 * 四质感机械扳手的挖掘等级（Tier）—— 2026-12-12 用户定稿。
 *
 * <p>扳手是真·镐类工具（{@code PickaxeItem}），不是纯物品。耐久按用户给的倍率：
 * <ul>
 *   <li>铜：石镐 131 × 1.20 = 157</li>
 *   <li>钢：铁镐 250 × 1.30 = 325</li>
 *   <li>复合合金：铁镐 250 × 1.45 = 363</li>
 *   <li>钛：钻石镐 1561 × 1.10 = 1717</li>
 * </ul>
 *
 * <p>挖掘等级 / 速度 / 伤害 / 附魔值 / 修复材料全部继承对应母版 Tier
 * （铜→石、钢→铁、复合→铁、钛→钻），只覆盖耐久 {@link #getUses()}。
 * 挖掘范围（可挖方块标签）用户说后面再定，此处先完全沿用母版。
 */
public enum WrenchTier implements Tier {
    COPPER(Tiers.STONE, 157, 1),
    STEEL(Tiers.IRON, 325, 2),
    COMPOSITE_ALLOY(Tiers.IRON, 363, 3),
    TITANIUM(Tiers.DIAMOND, 1717, 4);

    /**
     * 扳手「正确工具」等级标签 t1~t4。KubeJS（unbound_wrench_dismantle.js 末尾的
     * ServerEvents.tags）按 tierRequired 给每个机器方块打上对应等级的一个标签：
     * t1=铜级机器、t2=钢级、t3=复合级、t4=钛级。
     *
     * <p>每把扳手只把「自己等级及以下」的标签登记为 minesAndDrops 规则：
     * <ul>
     *   <li>铜(1)：认 t1</li>
     *   <li>钢(2)：认 t1+t2</li>
     *   <li>复合(3)：认 t1+t2+t3</li>
     *   <li>钛(4)：认 t1+t2+t3+t4（通吃）</li>
     * </ul>
     * 命中 = 正确工具（绿色进度条 + 正常掉落 + 高速）；不命中（低级扳手挖高级机器、
     * 镐子/徒手挖机器、扳手挖矿）= 错误工具（红色进度条 + 不掉落），但方块都能挖掉——
     * 完全交给原版机制，不再用事件 cancel 硬拦截。
     */
    public static final TagKey<Block> WRENCH_MINEABLE_T1 = levelTag(1);
    public static final TagKey<Block> WRENCH_MINEABLE_T2 = levelTag(2);
    public static final TagKey<Block> WRENCH_MINEABLE_T3 = levelTag(3);
    public static final TagKey<Block> WRENCH_MINEABLE_T4 = levelTag(4);

    private static TagKey<Block> levelTag(int level) {
        return TagKey.create(Registries.BLOCK,
                ResourceLocation.parse("new_horizoncore:wrench_mineable_t" + level));
    }

    /** 拆机器速度：24.0f，远高于机器硬度所需，解决「高级扳手拆对应机器太慢」。 */
    private static final float MACHINE_MINE_SPEED = 24.0f;

    private final Tier base;
    private final int uses;
    private final int rank;

    WrenchTier(Tier base, int uses, int rank) {
        this.base = base;
        this.uses = uses;
        this.rank = rank;
    }

    @Override
    public int getUses() {
        return uses;
    }

    @Override
    public float getSpeed() {
        // 机器方块硬度多为 4~5，母版石镐 4.0 太慢（进度条几乎不动）。
        // 统一提到 8.0（钻石镐级），拆机器手感正常；耐久仍按用户倍率，不受影响。
        return 8.0f;
    }

    @Override
    public float getAttackDamageBonus() {
        return base.getAttackDamageBonus();
    }

    @Override
    public TagKey<Block> getIncorrectBlocksForDrops() {
        // 扳手专用于拆机器：绝不能因挖掘等级不足被判为「错误工具」导致挖不动。
        // 用最高级标签（下界合金级的"错误工具"表，几乎不含方块），确保任意机器方块
        // 都能被扳手正常挖掘。普通矿石/方块"不能挖"由 KubeJS broken 事件拦截，不靠这里。
        return BlockTags.INCORRECT_FOR_NETHERITE_TOOL;
    }

    @Override
    public int getEnchantmentValue() {
        return base.getEnchantmentValue();
    }

    @Override
    public Ingredient getRepairIngredient() {
        return base.getRepairIngredient();
    }

    /**
     * 1.21.1 挖掘速度的真正来源（2026-12-13 修复）。
     *
     * <p>1.21 起挖掘速度不再走 {@code getSpeed()} 直接计算，而是由 ItemStack 上的
     * {@code minecraft:tool} 数据组件决定：{@link Tool#getMiningSpeed} 只在方块匹配
     * 某条带 speed 的 rule 时才返回该速度，否则回落到 {@code defaultMiningSpeed}。
     * 原版 {@link Tier#createToolProperties} 生成的 Tool 只对带 mineable/pickaxe
     * 标签的方块给速度、defaultMiningSpeed=1.0，导致扳手挖机器（不带该标签）时
     * 速度恒为 1 → 进度条红色挖不穿 → BlockEvents.broken 根本不触发 → 拆卸失效。
     *
     * <p>这里自定义 Tool 的 rule 集合（按扳手等级累进）：
     * <ol>
     *   <li>{@code minesAndDrops(t1..tRank, 24)} —— 本等级及以下的机器标签，命中即
     *       「正确工具」：绿色进度条 + 掉落 + 高速。钛(rank4)通吃全部四档。</li>
     *   <li>{@code deniesDrops(getIncorrectBlocksForDrops())} —— 沿用原版错误工具禁掉落。</li>
     *   <li>{@code minesAndDrops(mineable/pickaxe, 8)} —— 原版镐标签语义。</li>
     * </ol>
     * defaultMiningSpeed = 0（基岩式拦截）：不带任何登记标签的方块（普通方块、矿石、
     * 低级扳手挖高级机器）匹配不到 minesAndDrops 规则 → getMiningSpeed 回落 0 →
     * getDestroyProgress = 0 → 进度条纹丝不动、方块挖不掉，与镐子挖基岩完全一致。
     * 没有「挖掉瞬间撤回」动画，也没有红字提示；授权机器仍命中 t1~tRank 正常挖。
     * KubeJS 的 broken 事件 cancel 硬拦截已删除，不再需要。
     */
    @Override
    public Tool createToolProperties(TagKey<Block> defaultMineableTag) {
        TagKey<Block>[] levelTags = new TagKey[]{
                WRENCH_MINEABLE_T1, WRENCH_MINEABLE_T2,
                WRENCH_MINEABLE_T3, WRENCH_MINEABLE_T4
        };
        List<Tool.Rule> rules = new ArrayList<>();
        // 本等级及以下全部登记为正确工具（累进兼容：高级通吃低级）
        for (int i = 0; i < rank; i++) {
            rules.add(Tool.Rule.minesAndDrops(levelTags[i], MACHINE_MINE_SPEED));
        }
        rules.add(Tool.Rule.deniesDrops(getIncorrectBlocksForDrops()));
        // 不再登记 mineable/pickaxe 规则：普通方块/矿石不命中任何 minesAndDrops。
        // defaultMiningSpeed = 0 → getDestroyProgress = 0/硬度/N = 0 → 进度条纹丝不动，
        // 与「镐子挖基岩」完全一致的拦截手感：方块挖不掉、无撤回动画、无红字提示。
        // 授权机器仍命中上面的 t1~tRank 规则拿到 24 速度 + 正确工具 + 掉落。
        // KubeJS 的 broken 硬拦截已删除，不再需要事件层 cancel。
        return new Tool(rules, 0.0f, 1); // defaultMiningSpeed = 0（基岩式拦截）
    }
}
