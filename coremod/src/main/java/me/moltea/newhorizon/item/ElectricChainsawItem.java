package me.moltea.newhorizon.item;

import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.ChatFormatting;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.tags.BlockTags;
import net.minecraft.util.Mth;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.AxeItem;
import net.minecraft.world.item.DiggerItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 电动链锯（2026-12-13 用户定稿）：基础款 + 高级款，数据设计与电动钻头一致，
 * 基准工具改为「钻石斧」（见 {@link ElectricChainsawTier}）。
 *
 * <p><b>两条耐久</b>（与电钻相同）：
 * <ol>
 *   <li>锯头耐久 = 标准 damage，归零 → 工具永久损毁，返还一枚链锯电动单元。</li>
 *   <li>电量 = CustomData 里的整数 {@code Charge}（可挖次数），上限 3550 / 9800；
 *       归零 → 挖不动（mixin 把速度压 0），可标准 FE 充电续用，不会损毁工具。</li>
 * </ol>
 * 换率 1 次 = 1 FE。双耐久条由客户端 mixin 绘制。
 *
 * <p><b>高级款整树砍伐</b>（区别于电钻的 3×3×3 无差别范围）：
 * 砍中一格原木时，只把与它<b>物理连通</b>的整棵树原木（{@code #minecraft:logs}）破坏掉落；
 * 旁边那棵树若与原木不连通，绝不会被波及。单格模式下只挖中心一格。
 */
public class ElectricChainsawItem extends AxeItem {

    /** 1 次可挖电量换算的 FE：1 次 = 1 FE（满电基础 3550 / 高级 9800 FE）。 */
    public static final int FE_PER_CHARGE = 1;
    /** 整树泛洪的方块上限，防止极端情况（巨型结构/恶意连线）卡死。 */
    private static final int MAX_TREE_LOGS = 512;

    private static final String TAG_CHARGE = "Charge";
    /** 单格模式开关（仅高级链锯有意义）：true=只挖一格，缺省 false=整树砍伐。 */
    private static final String TAG_SINGLE = "SingleMine";

    /** 损毁时返还的链锯电动单元，由 NHItems 注册后注入。 */
    private final net.minecraft.world.item.Item returnedPowerUnit;

    public ElectricChainsawItem(ElectricChainsawTier tier, Item.Properties props,
                                net.minecraft.world.item.Item returnedPowerUnit) {
        super(tier, props.attributes(
                DiggerItem.createAttributes(tier, 1.0f, -2.8f)));
        this.returnedPowerUnit = returnedPowerUnit;
    }

    public ElectricChainsawTier sawTier() {
        return (ElectricChainsawTier) getTier();
    }

    /** 损毁时返还的电动单元物品（给 mixin 缓存用）。 */
    public net.minecraft.world.item.Item refundUnit() {
        return returnedPowerUnit;
    }

    @Override
    public boolean mineBlock(ItemStack stack, Level level,
                             net.minecraft.world.level.block.state.BlockState state,
                             net.minecraft.core.BlockPos pos,
                             net.minecraft.world.entity.LivingEntity entity) {
        boolean result = super.mineBlock(stack, level, state, pos, entity);
        if (!entity.hasInfiniteMaterials()) {
            consumeCharge(stack);
        }

        // 高级链锯：整树砍伐（只挖与原木连通的 logs，不伤旁树）。
        if (sawTier() == ElectricChainsawTier.ADVANCED && !isSingleMode(stack)
                && !level.isClientSide && entity != null) {
            fellTree(level, pos, stack, entity);
        }
        return result;
    }

    /**
     * 从被砍中的原木出发，泛洪所有<b>与之连通的原木</b>并破坏掉落。
     *
     * <p>判定要点：
     * <ul>
     *   <li>中心若不是原木（logs 标签），直接返回——非金属/非树木方块不做整树处理。</li>
     *   <li>只沿 {@code #minecraft:logs} 的 6 邻域连通扩散；<b>不</b>按 3×3×3 坐标范围破坏，
     *       因此旁边那棵树只要原木不相连就不会被砍。</li>
     *   <li>每破坏一个额外原木扣 1 次电量；电量耗尽立即停止，剩余原木保留。</li>
     *   <li>中心那格由原版挖掘流程已挖掉，这里跳过，避免重复扣电/重复掉落。</li>
     * </ul>
     */
    private void fellTree(Level level, BlockPos origin, ItemStack stack, LivingEntity entity) {
        if (!level.getBlockState(origin).is(BlockTags.LOGS)) {
            return;
        }

        Set<BlockPos> visited = new HashSet<>();
        ArrayDeque<BlockPos> queue = new ArrayDeque<>();
        visited.add(origin);
        queue.add(origin);

        // 6 邻域：上下 + 四方向，保持原木连通性
        final int[][] dirs = {
                {1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}
        };
        while (!queue.isEmpty() && visited.size() < MAX_TREE_LOGS) {
            BlockPos cur = queue.poll();
            for (int[] d : dirs) {
                BlockPos nb = cur.offset(d[0], d[1], d[2]);
                if (visited.contains(nb)) {
                    continue;
                }
                BlockState bs = level.getBlockState(nb);
                if (!bs.is(BlockTags.LOGS)) {
                    continue;
                }
                visited.add(nb);
                queue.add(nb);
                if (visited.size() >= MAX_TREE_LOGS) {
                    break;
                }
            }
        }

        // 破坏额外原木：跳过中心（原版已挖），每格扣 1 电量，耗尽即停。
        for (BlockPos p : visited) {
            if (p.equals(origin)) {
                continue;
            }
            if (!consumeCharge(stack)) {
                break;
            }
            if (level.getBlockState(p).is(BlockTags.LOGS)) {
                level.destroyBlock(p, true, entity);
            }
        }
    }

    /**
     * 右键：下蹲时切换高级链锯的「单格 / 整树」模式（服务端执行）。
     */
    @Override
    public InteractionResultHolder<ItemStack> use(
            Level level, net.minecraft.world.entity.player.Player player,
            net.minecraft.world.InteractionHand hand) {
        ItemStack stack = player.getItemInHand(hand);
        if (player.isShiftKeyDown() && toggleModeByShiftRightClick(stack, player)) {
            return InteractionResultHolder.success(stack);
        }
        return super.use(level, player, hand);
    }


    // ── 电量（CustomData Charge）─────────────────────────────────────
    private static CompoundTag data(ItemStack stack) {
        return stack.getOrDefault(DataComponents.CUSTOM_DATA, CustomData.EMPTY).copyTag();
    }

    /** 当前剩余电量。缺省 0（没电）：配方合成出的链锯天然没电，需 FE 充能。 */
    public static int getCharge(ItemStack stack) {
        CompoundTag tag = data(stack);
        if (!tag.contains(TAG_CHARGE)) {
            return 0;
        }
        int max = stack.getItem() instanceof ElectricChainsawItem d
                ? d.sawTier().getChargeUses() : Integer.MAX_VALUE;
        return Mth.clamp(tag.getInt(TAG_CHARGE), 0, max);
    }

    public static void setCharge(ItemStack stack, int value) {
        int max = stack.getItem() instanceof ElectricChainsawItem d
                ? d.sawTier().getChargeUses() : value;
        CompoundTag tag = data(stack);
        tag.putInt(TAG_CHARGE, Mth.clamp(value, 0, max));
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    }

    public static int getMaxCharge(ItemStack stack) {
        return stack.getItem() instanceof ElectricChainsawItem d
                ? d.sawTier().getChargeUses() : 0;
    }

    // ── 单格 / 整树 模式（CustomData SingleMine）──────────────────────
    /** 是否单格模式。缺省 false（高级链锯默认整树）。 */
    public static boolean isSingleMode(ItemStack stack) {
        return data(stack).getBoolean(TAG_SINGLE);
    }

    public static boolean toggleSingleMode(ItemStack stack) {
        CompoundTag tag = data(stack);
        boolean next = !tag.getBoolean(TAG_SINGLE);
        tag.putBoolean(TAG_SINGLE, next);
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
        return next;
    }

    /** 消耗 1 次电量，返回是否成功（false = 没电）。 */
    public static boolean consumeCharge(ItemStack stack) {
        int cur = getCharge(stack);
        if (cur <= 0) {
            return false;
        }
        setCharge(stack, cur - 1);
        return true;
    }

    // ── FE 能力 ──────────────────────────────────────────────────────
    public static int receiveFE(ItemStack stack, int maxReceive, boolean simulate) {
        int chargeMax = getMaxCharge(stack);
        if (chargeMax <= 0) {
            return 0;
        }
        int capFE = chargeMax * FE_PER_CHARGE;
        int cur = getCharge(stack) * FE_PER_CHARGE;
        int accepted = Math.max(0, Math.min(maxReceive, capFE - cur));
        int whole = (accepted / FE_PER_CHARGE) * FE_PER_CHARGE;
        if (!simulate && whole > 0) {
            setCharge(stack, getCharge(stack) + whole / FE_PER_CHARGE);
        }
        return whole;
    }

    public static int extractFE(ItemStack stack, int maxExtract, boolean simulate) {
        return 0;
    }

    public static int getFEStored(ItemStack stack) {
        return getCharge(stack) * FE_PER_CHARGE;
    }

    public static int getFECapacity(ItemStack stack) {
        return getMaxCharge(stack) * FE_PER_CHARGE;
    }

    // ── 锯头耐久耗尽 → 返还电动单元 ─────────────────────────────────
    /**
     * 由 mixin 在 {@code ItemStack.hurtAndBreak} 真正损坏分支（shrink 前）调用，
     * 使用原版已判定的确切 Item，附魔影响也不漏返。
     */
    public static void refundOnRealBreak(Item brokenItem,
                                         net.minecraft.world.entity.LivingEntity holder) {
        if (!(brokenItem instanceof ElectricChainsawItem saw) || holder == null) {
            return;
        }
        Item unit = saw.refundUnit();
        if (unit == null || unit == net.minecraft.world.item.Items.AIR) {
            return;
        }
        ItemStack refund = new ItemStack(unit);
        if (holder instanceof net.minecraft.world.entity.player.Player player) {
            if (!player.getInventory().add(refund)) {
                player.drop(refund, false);
            }
        } else {
            holder.spawnAtLocation(refund);
        }
        NewHorizonCore.LOG.info("[UB-CHAINSAW-REFUND] 链锯 {} 耐久耗尽，已返还电动单元 {} 给 {}",
                net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(brokenItem),
                net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(unit),
                holder.getName().getString());
    }

    /** 下蹲+右键切换单格/整树模式（仅高级链锯），返回是否消费本次交互。 */
    public boolean toggleModeByShiftRightClick(ItemStack stack, Player player) {
        if (sawTier() != ElectricChainsawTier.ADVANCED) {
            return false;
        }
        boolean single = toggleSingleMode(stack);
        player.displayClientMessage(Component.translatable(
                single ? "message.new_horizoncore.chainsaw.mode_single"
                       : "message.new_horizoncore.chainsaw.mode_tree").withStyle(ChatFormatting.AQUA), true);
        return true;
    }

    // ── tooltip ──────────────────────────────────────────────────────
    @Override
    public void appendHoverText(ItemStack stack, Item.TooltipContext context,
                                List<Component> tooltip, TooltipFlag flag) {
        int charge = getCharge(stack);
        int max = getMaxCharge(stack);
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_chainsaw.head",
                stack.getMaxDamage() - stack.getDamageValue(), stack.getMaxDamage())
                .withStyle(ChatFormatting.GRAY));
        ChatFormatting cc = charge > max * 0.5f ? ChatFormatting.AQUA
                : (charge > max * 0.2f ? ChatFormatting.YELLOW : ChatFormatting.RED);
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_chainsaw.charge",
                charge, max).withStyle(cc));
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_chainsaw.recharge",
                FE_PER_CHARGE, max * FE_PER_CHARGE).withStyle(ChatFormatting.DARK_GRAY));
        if (sawTier() == ElectricChainsawTier.ADVANCED) {
            tooltip.add(Component.translatable(
                    isSingleMode(stack)
                            ? "tooltip.new_horizoncore.electric_chainsaw.mode_single"
                            : "tooltip.new_horizoncore.electric_chainsaw.mode_tree")
                    .withStyle(ChatFormatting.GOLD));
            tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_chainsaw.mode_hint")
                    .withStyle(ChatFormatting.DARK_GRAY));
        }
    }

    /** 给 mixin 判定：电量是否耗尽。 */
    public static boolean isDepleted(ItemStack stack) {
        return stack.getItem() instanceof ElectricChainsawItem && getCharge(stack) <= 0;
    }

    /** 给电量条渲染读取比例（0..1）。 */
    public static float chargeRatio(ItemStack stack) {
        int max = getMaxCharge(stack);
        return max > 0 ? Mth.clamp(getCharge(stack) / (float) max, 0f, 1f) : 0f;
    }
}
