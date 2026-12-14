package me.moltea.newhorizon.item;

import java.util.List;

import net.minecraft.ChatFormatting;
import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Mth;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.level.Level;

/**
 * 移动电池（2026-12-13 用户定稿）：小型 10000 FE / 中型 25000 FE。
 *
 * <p>用途：给电动工具（电钻 / 电链锯）在背包里自动充电。
 * <ol>
 *   <li><b>默认空电池</b>：不带 {@code Energy} 标签即为 0 FE；
 *       创造栏另放满电款（见 NHCreativeTabs）。</li>
 *   <li><b>下蹲 + 右键</b>：切换「放电」开关（{@code Active}）。开启后每 tick 扫描
 *       持有者背包，给缺电的电钻/链锯补 FE；关掉则不放电。</li>
 *   <li><b>无耗电设备不掉电</b>：只有实际把 FE 转进工具才扣电池电量，
 *       背包里没有缺电工具时电池电量原封不动。</li>
 *   <li>也可作为标准 FE 存储被充能设备补电（见 NHCapabilities 的 receiveEnergy）。</li>
 * </ol>
 *
 * <p>电量按整数 FE 存于 {@code minecraft:custom_data} 的 {@code Energy}；
 * 工具侧充电走各自的 {@code receiveFE(stack, amount, simulate)}（1 次=1 FE）。
 */
public class MobileBatteryItem extends Item {

    public static final String TAG_ENERGY = "Energy";
    public static final String TAG_ACTIVE = "Active";

    /** 每个工具每 tick 最多补给的 FE（避免瞬间充满，观感更像电池放电）。 */
    private static final int FE_PER_TICK = 512;

    private final MobileBatteryTier tier;

    public MobileBatteryItem(MobileBatteryTier tier, Properties properties) {
        super(properties.stacksTo(1));
        this.tier = tier;
    }

    public MobileBatteryTier tier() {
        return tier;
    }

    public int capacity() {
        return tier.capacity();
    }

    // ── 数据 ──────────────────────────────────────────────────────────
    private static CompoundTag data(ItemStack stack) {
        return stack.getOrDefault(DataComponents.CUSTOM_DATA, CustomData.EMPTY).copyTag();
    }

    /** 当前电量（FE）。缺省 = 0（空电池）。 */
    public static int getEnergy(ItemStack stack) {
        int cap = stack.getItem() instanceof MobileBatteryItem b
                ? b.capacity() : Integer.MAX_VALUE;
        return Mth.clamp(data(stack).getInt(TAG_ENERGY), 0, cap);
    }

    public static void setEnergy(ItemStack stack, int value) {
        CompoundTag tag = data(stack);
        tag.putInt(TAG_ENERGY, Math.max(0, value));
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    }

    /** 放电开关是否开启。 */
    public static boolean isActive(ItemStack stack) {
        return data(stack).getBoolean(TAG_ACTIVE);
    }

    public static void setActive(ItemStack stack, boolean active) {
        CompoundTag tag = data(stack);
        if (active) {
            tag.putBoolean(TAG_ACTIVE, true);
        } else {
            tag.remove(TAG_ACTIVE);
        }
        stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    }

    /** 充能（外部 FE 设备 → 电池），返回实际接收量。 */
    public static int insert(ItemStack stack, int amount, boolean simulate) {
        if (amount <= 0 || !(stack.getItem() instanceof MobileBatteryItem b)) {
            return 0;
        }
        int stored = getEnergy(stack);
        int accepted = Math.min(amount, b.capacity() - stored);
        if (accepted <= 0) {
            return 0;
        }
        if (!simulate) {
            setEnergy(stack, stored + accepted);
        }
        return accepted;
    }

    /** 放电（电池 → 外部），仅作 capability 暴露；背包自动充电走 {@link #inventoryTick}。 */
    public static int extract(ItemStack stack, int amount, boolean simulate) {
        if (amount <= 0) {
            return 0;
        }
        int stored = getEnergy(stack);
        int taken = Math.min(amount, stored);
        if (taken <= 0) {
            return 0;
        }
        if (!simulate) {
            setEnergy(stack, stored - taken);
        }
        return taken;
    }

    // ── 下蹲 + 右键：切换放电开关 ──────────────────────────────────────
    @Override
    public InteractionResultHolder<ItemStack> use(Level level, Player player,
                                                  net.minecraft.world.InteractionHand hand) {
        ItemStack stack = player.getItemInHand(hand);
        if (player.isShiftKeyDown()) {
            if (!level.isClientSide) {
                boolean active = !isActive(stack);
                setActive(stack, active);
                player.displayClientMessage(Component.translatable(
                        active ? "message.new_horizoncore.mobile_battery.on"
                               : "message.new_horizoncore.mobile_battery.off"
                ).withStyle(active ? ChatFormatting.AQUA : ChatFormatting.GRAY), true);
            }
            return InteractionResultHolder.success(stack);
        }
        return super.use(level, player, hand);
    }

    // ── 每 tick：背包自动给缺电工具充电 ────────────────────────────────
    @Override
    public void inventoryTick(ItemStack stack, Level level, Entity entity,
                              int slotId, boolean isSelected) {
        if (level.isClientSide || !(entity instanceof Player player)) {
            return;
        }
        if (!isActive(stack) || getEnergy(stack) <= 0) {
            return;
        }

        int budget = Math.min(FE_PER_TICK, getEnergy(stack));
        int spent = 0;

        // 遍历背包（含手持栏）：给所有缺电的电动钻 / 电链锯补 FE。
        var inv = player.getInventory();
        int size = inv.getContainerSize();
        for (int i = 0; i < size && spent < budget; i++) {
            ItemStack target = inv.getItem(i);
            if (target.isEmpty()) {
                continue;
            }
            int give = Math.min(budget - spent, FE_PER_TICK);
            if (target.getItem() instanceof ElectricDrillItem) {
                spent += chargeOne(target, give, true);
            } else if (target.getItem() instanceof ElectricChainsawItem) {
                spent += chargeOne(target, give, false);
            }
        }

        if (spent > 0) {
            setEnergy(stack, getEnergy(stack) - spent);
        }
    }

    /** 给单件工具补 FE，返回实际转入量（充满即停，不会多扣电池）。 */
    private static int chargeOne(ItemStack tool, int maxGive, boolean drill) {
        int stored = drill ? ElectricDrillItem.getFEStored(tool)
                           : ElectricChainsawItem.getFEStored(tool);
        int cap = drill ? ElectricDrillItem.getFECapacity(tool)
                        : ElectricChainsawItem.getFECapacity(tool);
        int room = cap - stored;
        if (room <= 0) {
            return 0;
        }
        int want = Math.min(maxGive, room);
        int given = drill ? ElectricDrillItem.receiveFE(tool, want, false)
                          : ElectricChainsawItem.receiveFE(tool, want, false);
        return Math.max(0, given);
    }

    // ── 电量条 + tooltip ───────────────────────────────────────────────
    @Override
    public boolean isBarVisible(ItemStack stack) {
        int e = getEnergy(stack);
        return e > 0 && e < capacity();
    }

    @Override
    public int getBarWidth(ItemStack stack) {
        return Math.round(13.0F * getEnergy(stack) / (float) capacity());
    }

    @Override
    public int getBarColor(ItemStack stack) {
        float ratio = getEnergy(stack) / (float) capacity();
        if (ratio > 0.5F) {
            return 0xFF3ECFDC;
        }
        if (ratio > 0.2F) {
            return 0xFFE0A93C;
        }
        return 0xFFD9534F;
    }

    @Override
    public void appendHoverText(ItemStack stack, TooltipContext context,
                                List<Component> tooltip, TooltipFlag flag) {
        ChatFormatting cc = isActive(stack) ? ChatFormatting.AQUA : ChatFormatting.GRAY;
        tooltip.add(Component.translatable(
                "tooltip.new_horizoncore.mobile_battery.energy",
                String.format("%,d", getEnergy(stack)),
                String.format("%,d", capacity())
        ).withStyle(cc));
        tooltip.add(Component.translatable(
                isActive(stack)
                        ? "tooltip.new_horizoncore.mobile_battery.active"
                        : "tooltip.new_horizoncore.mobile_battery.idle"
        ).withStyle(isActive(stack) ? ChatFormatting.GOLD : ChatFormatting.DARK_GRAY));
        tooltip.add(Component.translatable("tooltip.new_horizoncore.mobile_battery.hint")
                .withStyle(ChatFormatting.DARK_GRAY));
    }
}
