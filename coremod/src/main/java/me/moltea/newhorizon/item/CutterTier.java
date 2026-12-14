package me.moltea.newhorizon.item;

import java.util.ArrayList;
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
 * 四质感剪线钳的工具等级（Tier）—— 2026-12-13 用户定稿。
 *
 * <p>剪线钳是真·镐类工具（{@code PickaxeItem}），但用途与机械扳手相同：
 * <b>只用来剪电线，不能挖方块</b>。级别按电网档位划分，耐久按用户给的倍率链：
 * <ul>
 *   <li>铜（ULV）：157 — 基数（同铜扳手）</li>
 *   <li>钢（LV）：157 × 1.50 = 236</li>
 *   <li>复合合金（LV）：236 × 1.30 = 307</li>
 *   <li>钛（MV）：307 × 1.40 = 430</li>
 * </ul>
 *
 * <p>注意：钢与复合同为 LV（能力相同，仅耐久不同），故 rank 都是 2；
 * 等级与耐久不再一一对应，因此把 {@code rank} 与母版 {@code base}/{@code uses} 分开存。
 *
 * <p><b>等级 = 电网档位（不是原版挖掘等级）</b>：
 * <ul>
 *   <li>rank 1 = ULV（铜）</li>
 *   <li>rank 2 = LV（钢、复合）</li>
 *   <li>rank 3 = MV（钛）</li>
 * </ul>
 * 累进兼容：高级通吃低级——钛(rank3)认 t1+t2+t3 全部电线，
 * 钢/复合(rank2)认 t1+t2，铜(rank1)只认 t1。
 */
public enum CutterTier implements Tier {
    COPPER(Tiers.STONE, 157, 1),
    STEEL(Tiers.IRON, 236, 2),
    COMPOSITE_ALLOY(Tiers.IRON, 307, 2),
    TITANIUM(Tiers.DIAMOND, 430, 3);

    /**
     * 剪线钳「正确工具」等级标签 t1~t3，对应电网 ULV/LV/MV。
     * KubeJS（unbound_wire_cutter.js）按热导线档位给电线方块打标签：
     * t1=ULV 电线、t2=LV 电线（MEK 基础热导线）、t3=MV 电线（MEK 高级热导线）。
     * 每把剪线钳把「自己等级及以下」的标签登记为 minesAndDrops 规则（累进兼容）。
     */
    public static final TagKey<Block> CUTTER_MINEABLE_T1 = levelTag(1);
    public static final TagKey<Block> CUTTER_MINEABLE_T2 = levelTag(2);
    public static final TagKey<Block> CUTTER_MINEABLE_T3 = levelTag(3);

    private static TagKey<Block> levelTag(int level) {
        return TagKey.create(Registries.BLOCK,
                ResourceLocation.parse("new_horizoncore:cutter_mineable_t" + level));
    }

    /**
     * EIO/EVO 能量导管锚点：全部导管共用方块 {@code enderio:conduit}，内部组件分档，
     * 方块标签无法按档位区分。EIO 官方给该方块挂了 {@code c:relocation_not_supported}
     * （实测仅含 conduit 一个方块），借它做精确锚点，让四把剪线钳都能剪 EIO 导管。
     * 不改 EIO 方块本身，只扩大本工具的可剪范围（用户 2026-12-13 指令）。
     */
    private static final TagKey<Block> EIO_CONDUIT =
            TagKey.create(Registries.BLOCK, ResourceLocation.parse("c:relocation_not_supported"));

    /** 剪线速度：24.0f，与扳手拆机器同档，剪断电线手感干脆。 */
    private static final float WIRE_CUT_SPEED = 24.0f;

    private final Tier base;
    private final int uses;
    private final int rank;

    CutterTier(Tier base, int uses, int rank) {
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
        // 与扳手一致：不靠 getSpeed 决定挖掘速度（1.21 起看 Tool 组件），
        // 这里给 8.0 仅为属性展示一致；实际剪线速度由 WIRE_CUT_SPEED 决定。
        return 8.0f;
    }

    @Override
    public float getAttackDamageBonus() {
        return base.getAttackDamageBonus();
    }

    @Override
    public TagKey<Block> getIncorrectBlocksForDrops() {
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
     * 1.21.1 挖掘机制（与扳手完全相同，2026-12-13）：
 * 只有命中 minesAndDrops(t1..tRank) 规则的电线方块、或 EIO 导管锚点方块才是
 * 「正确工具」（绿条 + 掉落 + 24 高速）；其它一切方块（普通矿石、机器、地面）
 * 都匹配不到任何 minesAndDrops 规则，defaultMiningSpeed = 0 → getDestroyProgress = 0
     * → 进度条纹丝不动、方块挖不掉，与镐子挖基岩完全一致（无撤回动画、无红字）。
     */
    @Override
    public Tool createToolProperties(TagKey<Block> defaultMineableTag) {
        TagKey<Block>[] levelTags = new TagKey[]{
                CUTTER_MINEABLE_T1, CUTTER_MINEABLE_T2, CUTTER_MINEABLE_T3
        };
        List<Tool.Rule> rules = new ArrayList<>();
        // 本等级及以下全部登记为正确工具（累进兼容：高级通吃低级）
        for (int i = 0; i < rank; i++) {
            rules.add(Tool.Rule.minesAndDrops(levelTags[i], WIRE_CUT_SPEED));
        }
        // EIO/EVO 能量导管：不分档，四把钳全部可剪（用户 2026-12-13 指令，只改工具权限）
        rules.add(Tool.Rule.minesAndDrops(EIO_CONDUIT, WIRE_CUT_SPEED));
        rules.add(Tool.Rule.deniesDrops(getIncorrectBlocksForDrops()));
        // 不登记 mineable/pickaxe：普通方块不命中任何 minesAndDrops，速度回落 0。
        return new Tool(rules, 0.0f, 1); // defaultMiningSpeed = 0（基岩式拦截）
    }
}
