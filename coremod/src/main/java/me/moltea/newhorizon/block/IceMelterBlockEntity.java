package me.moltea.newhorizon.block;

import javax.annotation.Nullable;

import me.moltea.newhorizon.registry.NHBlockEntities;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;
import net.minecraft.world.MenuProvider;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ContainerData;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.Fluids;
import net.neoforged.neoforge.energy.EnergyStorage;
import net.neoforged.neoforge.fluids.capability.templates.FluidTank;
import net.neoforged.neoforge.items.ItemStackHandler;

/**
 * 水冰熔水器 {@code ice_melter} 的方块实体（S2-4）。
 *
 * <p><b>配方形状</b>：水冰（方块物品）+ FE → <b>水（流体输出）</b>。
 * 没有物品产出，所以只有一个输入槽；水罐既是机器的缓冲，也是「产出位置」
 * （界面里罐子画在箭头右边，管道从罐子抽水）。
 *
 * <p><b>本轮范围</b>：容器 + 能量 + 流体 + 界面，<b>不做配方</b>
 * （用户 2026-12-09：机器与界面先做完，产线连起来再回头做配方）。
 * {@link #serverTick()} 现在只做状态兜底复位。
 */
public class IceMelterBlockEntity extends BlockEntity implements MenuProvider {

    // ── 槽位 ────────────────────────────────────────────────────────────────
    /** 水冰输入（{@code new_horizoncore:water_ice} 标签：表层 / 中层 / 深层三种水冰）。 */
    public static final int SLOT_INPUT = 0;
    public static final int SLOT_COUNT = 1;

    /** 水冰标签：三种水冰方块物品都收（表层 water_ice / 中层 mid_water_ice / 深层 deep_water_ice）。 */
    public static final TagKey<net.minecraft.world.item.Item> WATER_ICE =
            TagKey.create(Registries.ITEM,
                    ResourceLocation.fromNamespaceAndPath("new_horizoncore", "water_ice"));

    // ── 容量 ────────────────────────────────────────────────────────────────
    /** 储能（FE）。熔冰是持续小功率负载。 */
    public static final int ENERGY_CAPACITY = 40_000;
    /** 最大进电（FE/t）。 */
    public static final int ENERGY_RECEIVE = 512;
    /** 出水罐容量（mB）。 */
    public static final int TANK_CAPACITY = 8_000;

    // ── 状态 ────────────────────────────────────────────────────────────────
    public static final int STATE_IDLE = 0;
    public static final int STATE_WORKING = 1;
    public static final int STATE_NO_POWER = 2;
    public static final int STATE_NO_INPUT = 3;
    public static final int STATE_OUTPUT_FULL = 4;      // 水罐满

    // ── 配方（2026-12-10 接入）─────────────────────────────────────────────
    /** 每块水冰的熔解工时（tick，5 秒）。 */
    public static final int MELT_TICKS = 100;
    /** 每 tick 耗电（FE/t）。 */
    public static final int FE_PER_TICK = 512;
    /** 表层水冰出水量（mB）。 */
    public static final int WATER_SURFACE = 1000;
    /** 中层水冰出水量（mB）。 */
    public static final int WATER_MID = 1500;
    /** 深层水冰出水量（mB）。 */
    public static final int WATER_DEEP = 2000;

    /** 三种水冰方块物品 id → 出水量（mB）。 */
    private static final java.util.Map<String, Integer> WATER_YIELD = java.util.Map.of(
            "kubejs:water_ice", WATER_SURFACE,
            "kubejs:mid_water_ice", WATER_MID,
            "kubejs:deep_water_ice", WATER_DEEP);

    // ── 数据槽下标（Menu / Screen 共用） ──────────────────────────────────────
    public static final int DATA_ENERGY = 0;
    public static final int DATA_ENERGY_CAP = 1;
    public static final int DATA_FLUID = 2;
    public static final int DATA_FLUID_CAP = 3;
    public static final int DATA_PROGRESS = 4;
    public static final int DATA_MAX_PROGRESS = 5;
    public static final int DATA_STATE = 6;
    public static final int DATA_SIZE = 7;

    private final ItemStackHandler items = new ItemStackHandler(SLOT_COUNT) {
        @Override
        protected void onContentsChanged(int slot) {
            setChanged();
        }

        @Override
        public boolean isItemValid(int slot, ItemStack stack) {
            return stack.is(WATER_ICE);
        }
    };

    private final Buffer energy = new Buffer(ENERGY_CAPACITY, ENERGY_RECEIVE);

    private final FluidTank tank = new FluidTank(TANK_CAPACITY, stack -> stack.is(Fluids.WATER)) {
        @Override
        protected void onContentsChanged() {
            fluidAmount = getFluidAmount();
            setChanged();
        }
    };

    private int fluidAmount;
    private int progress;
    private int maxProgress;
    private int state = STATE_IDLE;

    private final ContainerData data = new ContainerData() {
        @Override
        public int get(int index) {
            return switch (index) {
                case DATA_ENERGY -> energy.getEnergyStored();
                case DATA_ENERGY_CAP -> energy.getMaxEnergyStored();
                case DATA_FLUID -> fluidAmount;
                case DATA_FLUID_CAP -> tank.getCapacity();
                case DATA_PROGRESS -> progress;
                case DATA_MAX_PROGRESS -> maxProgress;
                case DATA_STATE -> state;
                default -> 0;
            };
        }

        @Override
        public void set(int index, int value) {
            switch (index) {
                case DATA_ENERGY -> energy.setStored(value);
                case DATA_FLUID -> fluidAmount = value;
                case DATA_PROGRESS -> progress = value;
                case DATA_MAX_PROGRESS -> maxProgress = value;
                case DATA_STATE -> state = value;
                default -> {
                }
            }
        }

        @Override
        public int getCount() {
            return DATA_SIZE;
        }
    };

    public IceMelterBlockEntity(BlockPos pos, BlockState state) {
        super(NHBlockEntities.ICE_MELTER.get(), pos, state);
    }

    // ── 对外暴露 ────────────────────────────────────────────────────────────
    public ItemStackHandler items() {
        return items;
    }

    public EnergyStorage energy() {
        return energy;
    }

    public FluidTank tank() {
        return tank;
    }

    public ContainerData data() {
        return data;
    }

    /**
     * 服务端 tick —— 水冰 → 水配方（2026-12-10 接入）。
     *
     * <p>流程：输入槽有「三种水冰之一」且水罐能容纳对应出水量 → 扣电推进进度；
     * 完成时消耗一个水冰、按档位灌水、回到待机。水冰是方块物品（挖掉落自身），
     * 三种按致密程度给不同出水量（表层 1000 / 中层 1500 / 深层 2000 mB）。
     */
    public void serverTick() {
        if (level == null || level.isClientSide) {
            return;
        }
        ItemStack input = items.getStackInSlot(SLOT_INPUT);
        if (input.isEmpty()) {
            state = STATE_NO_INPUT;
            progress = 0;
            maxProgress = MELT_TICKS;
            return;
        }
        String id = net.minecraft.core.registries.BuiltInRegistries.ITEM
                .getKey(input.getItem()).toString();
        Integer yield = WATER_YIELD.get(id);
        if (yield == null) {
            // 槽里不是水冰（理论上 isItemValid 已拦），清进度待机
            state = STATE_IDLE;
            progress = 0;
            return;
        }
        // 检查水罐能否容纳本次出水量
        if (tank.getCapacity() - tank.getFluidAmount() < yield) {
            state = STATE_OUTPUT_FULL;
            return;
        }
        // 扣电推进
        int extracted = energy.extractEnergy(FE_PER_TICK, false);
        if (extracted < FE_PER_TICK) {
            state = STATE_NO_POWER;
            return;
        }
        state = STATE_WORKING;
        progress++;
        if (progress >= MELT_TICKS) {
            // 完成：消耗一个水冰，灌水
            input.shrink(1);
            if (input.isEmpty()) {
                items.setStackInSlot(SLOT_INPUT, ItemStack.EMPTY);
            }
            tank.fill(new net.neoforged.neoforge.fluids.FluidStack(Fluids.WATER, yield),
                    net.neoforged.neoforge.fluids.capability.IFluidHandler.FluidAction.EXECUTE);
            progress = 0;
            state = STATE_IDLE;
        }
    }

    public void dropContents() {
        if (level == null) {
            return;
        }
        for (int i = 0; i < items.getSlots(); i++) {
            ItemStack stack = items.getStackInSlot(i);
            if (!stack.isEmpty()) {
                Block.popResource(level, worldPosition, stack);
                items.setStackInSlot(i, ItemStack.EMPTY);
            }
        }
    }

    // ── 存档 ────────────────────────────────────────────────────────────────
    @Override
    protected void saveAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.saveAdditional(tag, registries);
        tag.put("Items", items.serializeNBT(registries));
        tag.put("Energy", energy.serializeNBT(registries));
        tag.put("Tank", tank.writeToNBT(registries, new CompoundTag()));
        tag.putInt("Progress", progress);
        tag.putInt("MaxProgress", maxProgress);
        tag.putInt("State", state);
    }

    @Override
    protected void loadAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.loadAdditional(tag, registries);
        if (tag.contains("Items")) {
            items.deserializeNBT(registries, tag.getCompound("Items"));
        }
        if (tag.contains("Energy")) {
            energy.deserializeNBT(registries, tag.get("Energy"));
        }
        if (tag.contains("Tank")) {
            tank.readFromNBT(registries, tag.getCompound("Tank"));
        }
        fluidAmount = tank.getFluidAmount();
        progress = tag.getInt("Progress");
        maxProgress = tag.getInt("MaxProgress");
        state = tag.getInt("State");
    }

    // ── 菜单 ────────────────────────────────────────────────────────────────
    @Override
    public Component getDisplayName() {
        return Component.translatable("block.new_horizoncore.ice_melter");
    }

    @Nullable
    @Override
    public AbstractContainerMenu createMenu(int containerId, Inventory inventory, Player player) {
        return new me.moltea.newhorizon.menu.IceMelterMenu(containerId, inventory, worldPosition);
    }

    /** 带直接写值的储能（客户端从数据槽镜像服务端数值）。 */
    private static final class Buffer extends EnergyStorage {
        Buffer(int capacity, int maxReceive) {
            super(capacity, maxReceive, 0, 0);
        }

        void setStored(int value) {
            this.energy = Math.max(0, Math.min(this.capacity, value));
        }
    }
}
