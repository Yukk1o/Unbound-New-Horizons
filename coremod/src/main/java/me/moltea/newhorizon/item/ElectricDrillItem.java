package me.moltea.newhorizon.item;

import java.util.List;

import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.ChatFormatting;
import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Mth;
import net.minecraft.world.item.DiggerItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.PickaxeItem;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.level.Level;

/**
 * 电动钻头（2026-12-13 用户定稿）：基础款 + 高级款。
 *
 * <p>电钻有<b>两条耐久</b>：
 * <ol>
 *   <li><b>钻头耐久</b> = 标准 {@code minecraft:damage}（挖矿自然损耗），上限 = Tier.getUses()。
 *       归零 → 工具永久损毁，返还玩家一枚「电动单元」。</li>
 *   <li><b>电量</b> = {@code minecraft:custom_data} 里的整数 {@code Charge}（可挖方块数），
 *       上限 = Tier.chargeUses（基础 3550 / 高级 9800）。挖一个方块扣 1 次；
 *       归零 → 挖不动（由 mixin 把挖掘速度压到 0），但可通过标准 FE 能力充电续用，
 *       <b>不会</b>损毁工具。</li>
 * </ol>
 *
 * <p>充电换率：1 次电量 = 1 FE（{@link #FE_PER_CHARGE}），即每挖 1 方块消耗 1 FE。
 * 满电 = chargeUses FE（基础 3550 / 高级 9800），普通充能设备即可快速充满。
 *
 * <p>物品栏图标上的两条耐久条由客户端 mixin（GuiGraphics.renderItemDecorations）绘制：
 * 上条原生 damage（钻头），下条自定义 charge（电量）。
 */
public class ElectricDrillItem extends PickaxeItem {

    /** 1 次可挖电量换算的 FE：1 次 = 1 FE（满电基础 3550 / 高级 9800 FE）。 */
    public static final int FE_PER_CHARGE = 1;

    private static final String TAG_CHARGE = "Charge";
    /** 单格挖掘模式开关（仅高级钻有意义）：true=只挖中心一格，缺省 false=3×3×3。 */
    private static final String TAG_SINGLE = "SingleMine";

    /** 损毁时返还的电动单元（基础/高级各一枚），由 NHItems 注册后注入。 */
    private final net.minecraft.world.item.Item returnedPowerUnit;

    public ElectricDrillItem(ElectricDrillTier tier, Item.Properties props,
                             net.minecraft.world.item.Item returnedPowerUnit) {
        super(tier, props.attributes(
                DiggerItem.createAttributes(tier, 1.0f, -2.8f)));
        this.returnedPowerUnit = returnedPowerUnit;
    }

    public ElectricDrillTier drillTier() {
        return (ElectricDrillTier) getTier();
    }

    /** 损毁时返还的电动单元物品（给 mixin 缓存用）。 */
    public net.minecraft.world.item.Item refundUnit() {
        return returnedPowerUnit;
    }

    /**
     * 每成功挖掉一个方块扣 1 次可挖电量。
     *
     * <p>注意：{@code ServerPlayerGameMode.destroyBlock} 里只有真正挖掉方块
     * （canHarvest + removeBlock 成功）才走到玩家手持 stack 的 mineBlock，
     * 因此电量只在有效挖掘时消耗，空挥不扣。
     */
    @Override
    public boolean mineBlock(ItemStack stack, Level level,
                             net.minecraft.world.level.block.state.BlockState state,
                             net.minecraft.core.BlockPos pos,
                             net.minecraft.world.entity.LivingEntity entity) {
        boolean result = super.mineBlock(stack, level, state, pos, entity);
        if (!entity.hasInfiniteMaterials()) {
            consumeCharge(stack);
        }

        // 高级电动钻头：3×3×3 范围挖掘（x/y/z 各 ±1，中心已由原版挖掉）。
        // 额外方块同样扣电量；电量耗尽即整体停止。只在服务端执行，避免双端重复。
        if (drillTier() == ElectricDrillTier.ADVANCED && !isSingleMode(stack)
                && !level.isClientSide && entity != null) {
            for (int dy = -1; dy <= 1; dy++) {
                for (int dx = -1; dx <= 1; dx++) {
                    for (int dz = -1; dz <= 1; dz++) {
                        if (dx == 0 && dy == 0 && dz == 0) continue;
                        net.minecraft.core.BlockPos p = pos.offset(dx, dy, dz);
                        net.minecraft.world.level.block.state.BlockState bs = level.getBlockState(p);
                        if (bs.isAir()) continue;
                        // 格雷式立体挖掘：除「原木」外的所有方块都挖，不要求 isCorrectToolForDrops
                        // （土/沙/玻璃/矿石/机器等一律进范围）。木头用 #minecraft:logs 判定。
                        if (bs.is(net.minecraft.tags.BlockTags.LOGS)) continue;
                        // 跳过基岩/屏障类不可破坏方块（硬度 < 0），与 GT 行为一致。
                        if (bs.getDestroySpeed(level, p) < 0f) continue;
                        if (!consumeCharge(stack)) return result;
                        level.destroyBlock(p, true, entity);
                    }
                }
            }
        }
        return result;
    }

    /**
     * 右键：下蹲时切换高级钻的「单格 / 3×3×3」挖掘模式（服务端执行，客户端只回执）。
     * 不消耗物品、不触发原版使用动作。
     */
    @Override
    public net.minecraft.world.InteractionResultHolder<ItemStack> use(
            Level level, net.minecraft.world.entity.player.Player player,
            net.minecraft.world.InteractionHand hand) {
        ItemStack stack = player.getItemInHand(hand);
        if (player.isShiftKeyDown() && toggleModeByShiftRightClick(stack, player)) {
            return net.minecraft.world.InteractionResultHolder.success(stack);
        }
        return super.use(level, player, hand);
    }


    // ── 电量（CustomData Charge）─────────────────────────────────────
    private static CompoundTag data(ItemStack stack) {
        return stack.getOrDefault(DataComponents.CUSTOM_DATA, CustomData.EMPTY).copyTag();
    }

    /**
     * 当前剩余电量（可挖次数）。缺省视为 <b>没电（0）</b>：
     * 配方合成出的电钻不带 Charge 标签，因此天然是没电款，必须先 FE 充能才能挖。
     * 创造栏的「满电款」由 NHCreativeTabs 显式 setCharge(满) 写入标签。
     */
    public static int getCharge(ItemStack stack) {
        CompoundTag tag = data(stack);
        if (!tag.contains(TAG_CHARGE)) {
            return 0;
        }
        int max = stack.getItem() instanceof ElectricDrillItem d
                ? d.drillTier().getChargeUses() : Integer.MAX_VALUE;
        return Mth.clamp(tag.getInt(TAG_CHARGE), 0, max);
    }

    public static void setCharge(ItemStack stack, int value) {
        int max = stack.getItem() instanceof ElectricDrillItem d
                ? d.drillTier().getChargeUses() : value;
        CompoundTag tag = data(stack);
        tag.putInt(TAG_CHARGE, Mth.clamp(value, 0, max));
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    }

    public static int getMaxCharge(ItemStack stack) {
        return stack.getItem() instanceof ElectricDrillItem d
                ? d.drillTier().getChargeUses() : 0;
    }

    // ── 单格 / 3×3×3 模式（CustomData SingleMine）────────────────────
    /** 是否处于单格挖掘模式。缺省 false（高级钻默认 3×3×3）。 */
    public static boolean isSingleMode(ItemStack stack) {
        return data(stack).getBoolean(TAG_SINGLE);
    }

    /** 切换模式，返回切换后的 boolean（true=单格）。 */
    public static boolean toggleSingleMode(ItemStack stack) {
        CompoundTag tag = data(stack);
        boolean next = !tag.getBoolean(TAG_SINGLE);
        tag.putBoolean(TAG_SINGLE, next);
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
        return next;
    }

    /** 消耗 1 次可挖电量，返回是否成功（false = 电量已空，挖不动）。 */
    public static boolean consumeCharge(ItemStack stack) {
        int cur = getCharge(stack);
        if (cur <= 0) {
            return false;
        }
        setCharge(stack, cur - 1);
        return true;
    }

    // ── FE 充电能力（给 NHCapabilities 调用）─────────────────────────
    public static int receiveFE(ItemStack stack, int maxReceive, boolean simulate) {
        int chargeMax = getMaxCharge(stack);
        if (chargeMax <= 0) {
            return 0;
        }
        int capFE = chargeMax * FE_PER_CHARGE;
        int cur = getCharge(stack) * FE_PER_CHARGE;
        int accepted = Math.min(maxReceive, capFE - cur);
        accepted = Math.max(0, accepted);
        // 只接受整笔能凑满 1 次的量（不足 1 次不写入，避免掉电显示抖动）。
        int whole = (accepted / FE_PER_CHARGE) * FE_PER_CHARGE;
        if (!simulate && whole > 0) {
            setCharge(stack, getCharge(stack) + whole / FE_PER_CHARGE);
        }
        return whole;
    }

    public static int extractFE(ItemStack stack, int maxExtract, boolean simulate) {
        return 0; // 工具只进不出
    }

    public static int getFEStored(ItemStack stack) {
        return getCharge(stack) * FE_PER_CHARGE;
    }

    public static int getFECapacity(ItemStack stack) {
        return getMaxCharge(stack) * FE_PER_CHARGE;
    }

    // ── 钻头耐久耗尽 → 损毁返还电动单元 ─────────────────────────────
    // 缓存状态放在本类（普通包），不放 mixin 包——Mixin 框架禁止直接引用 mixin 包内的类。
    private static final ThreadLocal<Boolean> DRILL_WILL_BREAK = ThreadLocal.withInitial(() -> false);
    private static final ThreadLocal<Item> DRILL_REFUND = new ThreadLocal<>();

    /**
     * 由 mixin 在 {@code ItemStack.hurtAndBreak} 的 HEAD 阶段调用：
     * 损毁后 stack 会 shrink 成 AIR，所以这里先把「本次是否会损坏」和「返还物」缓存下来。
     */
    public static void cacheDrillBreak(ItemStack stack, int amount,
                                       net.minecraft.world.entity.LivingEntity entity) {
        boolean willBreak = false;
        Item refund = null;
        if (stack.getItem() instanceof ElectricDrillItem drill
                && entity != null && !entity.hasInfiniteMaterials()
                && stack.getDamageValue() + amount >= stack.getMaxDamage()) {
            willBreak = true;
            refund = drill.refundUnit();
        }
        DRILL_WILL_BREAK.set(willBreak);
        DRILL_REFUND.set(refund);
    }

    /**
     * 可靠返还路径：由 mixin 在 {@code ItemStack.hurtAndBreak} 真正执行损坏分支时调用，
     * 直接传入{@code shrink(1)} 之前捕获的确切 {@code brokenItem}。
     * <p>相比旧的「HEAD 用 amount 预测」方案，这里使用的是原版已经判定的损坏事实，
     * 不受附魔（耐久）改变实际扣减值的影响，因此只要工具真的碎了就<b>一定</b>返还。
     */
    public static void refundOnRealBreak(Item brokenItem,
                                         net.minecraft.world.entity.LivingEntity holder) {
        if (!(brokenItem instanceof ElectricDrillItem drill) || holder == null) {
            return;
        }
        Item unit = drill.refundUnit();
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
        net.minecraft.server.level.ServerLevel sl = holder.level() instanceof net.minecraft.server.level.ServerLevel s
                ? s : null;
        NewHorizonCore.LOG.info("[UB-DRILL-REFUND] 钻头 {} 耐久耗尽，已返还电动单元 {} 给 {}",
                net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(brokenItem),
                net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(unit),
                holder.getName().getString());
    }

    /**
     * 旧路径（HEAD 预测 + TAIL 返还），保留兼容；实际返还已改走 {@link #refundOnRealBreak}。
     */
    public static void onDrillBroken(net.minecraft.world.entity.LivingEntity holder) {
        try {
            if (!DRILL_WILL_BREAK.get()) {
                return;
            }
            Item unit = DRILL_REFUND.get();
            if (unit == null || unit == net.minecraft.world.item.Items.AIR) {
                return;
            }
            ItemStack refund = new ItemStack(unit);
            if (holder instanceof net.minecraft.world.entity.player.Player player) {
                if (!player.getInventory().add(refund)) {
                    player.drop(refund, false);
                }
            } else if (holder != null) {
                holder.spawnAtLocation(refund);
            }
        } finally {
            DRILL_WILL_BREAK.remove();
            DRILL_REFUND.remove();
        }
    }

    /** 下蹲+右键切换单格/范围模式（仅高级钻），返回是否消费了这次交互。 */
    public boolean toggleModeByShiftRightClick(ItemStack stack,
                                               net.minecraft.world.entity.player.Player player) {
        if (drillTier() != ElectricDrillTier.ADVANCED) {
            return false;
        }
        boolean single = toggleSingleMode(stack);
        player.displayClientMessage(Component.translatable(
                single ? "message.new_horizoncore.drill.mode_single"
                       : "message.new_horizoncore.drill.mode_area").withStyle(ChatFormatting.AQUA), true);
        return true;
    }

    // ── 物品栏：电量 tooltip（钻头耐久条由原版 damage 条显示）─────────
    @Override
    public void appendHoverText(ItemStack stack, Item.TooltipContext context,
                                List<Component> tooltip, TooltipFlag flag) {
        int charge = getCharge(stack);
        int max = getMaxCharge(stack);
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_drill.head",
                stack.getMaxDamage() - stack.getDamageValue(), stack.getMaxDamage())
                .withStyle(ChatFormatting.GRAY));
        ChatFormatting cc = charge > max * 0.5f ? ChatFormatting.AQUA
                : (charge > max * 0.2f ? ChatFormatting.YELLOW : ChatFormatting.RED);
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_drill.charge",
                charge, max).withStyle(cc));
        tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_drill.recharge",
                FE_PER_CHARGE, max * FE_PER_CHARGE)
                .withStyle(ChatFormatting.DARK_GRAY));
        if (drillTier() == ElectricDrillTier.ADVANCED) {
            tooltip.add(Component.translatable(
                    isSingleMode(stack)
                            ? "tooltip.new_horizoncore.electric_drill.mode_single"
                            : "tooltip.new_horizoncore.electric_drill.mode_area")
                    .withStyle(ChatFormatting.GOLD));
            tooltip.add(Component.translatable("tooltip.new_horizoncore.electric_drill.mode_hint")
                    .withStyle(ChatFormatting.DARK_GRAY));
        }
    }

    /** 给 mixin 判定用：电量是否耗尽。 */
    public static boolean isDepleted(ItemStack stack) {
        return stack.getItem() instanceof ElectricDrillItem && getCharge(stack) <= 0;
    }

    /** 给电量条渲染读取比例（0..1）。 */
    public static float chargeRatio(ItemStack stack) {
        int max = getMaxCharge(stack);
        return max > 0 ? Mth.clamp(getCharge(stack) / (float) max, 0f, 1f) : 0f;
    }
}
