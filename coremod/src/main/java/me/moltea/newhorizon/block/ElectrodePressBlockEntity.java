package me.moltea.newhorizon.block;

import javax.annotation.Nullable;

import me.moltea.newhorizon.registry.NHBlockEntities;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.registries.BuiltInRegistries;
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
import net.neoforged.neoforge.energy.EnergyStorage;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.templates.FluidTank;
import net.neoforged.neoforge.items.ItemStackHandler;

/**
 * 电极成型机的方块实体。
 *
 * <p><b>本轮范围</b>：只做「容器 + 能量 + 流体 + 界面」这一层，<b>不做配方</b>
 * （用户 2026-12-09 明确：先把机器和 GUI 做完，产线能连起来再回头做配方）。
 * 所以 {@link #serverTick()} 现在是空的，但字段、数据槽、状态枚举都已经按
 * 「焦炭粉 + 杂酚油 + 杆模具 → 石墨电极」这条工艺预留好，接配方时只改那一个方法。
 *
 * <p><b>槽位</b>：
 * <ul>
 *   <li>0 粉料（焦炭粉 / 针状石墨粉），可插入，机器消耗</li>
 *   <li>1 模具（仅限杆模具：{@code kubejs:rod_mold} / {@code immersiveengineering:mold_rod}），可插入，<b>不消耗、完成时返还</b></li>
 *   <li>2 产出（石墨电极），只能取出，不能手放</li>
 * </ul>
 *
 * <p><b>界面数据</b>：{@link #data()} 是给 {@code AbstractContainerMenu#addDataSlots} 用的
 * {@link ContainerData}，下表下标与 {@code ElectrodePressMenu} / {@code ElectrodePressScreen} 共用。
 */
public class ElectrodePressBlockEntity extends BlockEntity implements MenuProvider {

    // ── 槽位 ────────────────────────────────────────────────────────────────
    public static final int SLOT_POWDER = 0;
    public static final int SLOT_MOLD = 1;
    public static final int SLOT_OUTPUT = 2;
    public static final int SLOT_COUNT = 3;

    /** 杆模具白名单：kubejs 杆模具（原 {@code unbound:molds} 标签收录）与 IE 杆模具（JEI 展示项）。 */
    public static final ResourceLocation ROD_MOLD_ID =
            ResourceLocation.fromNamespaceAndPath("kubejs", "rod_mold");
    public static final ResourceLocation IE_ROD_MOLD_ID =
            ResourceLocation.fromNamespaceAndPath("immersiveengineering", "mold_rod");

    /**
     * 是否为可用于电极成型的杆模具。
     *
     * <p>2026-12-15：原先直接判定 {@code unbound:molds} 标签，但该标签是「所有模具」的合集，
     * 固化机修好后还会补入板模具/握把模具，电极成型机会误把它们当杆模具用。这里收紧为
     * 只认两种杆模具。
     */
    public static boolean isMold(ItemStack stack) {
        if (stack.isEmpty()) {
            return false;
        }
        ResourceLocation id = BuiltInRegistries.ITEM.getKey(stack.getItem());
        return ROD_MOLD_ID.equals(id) || IE_ROD_MOLD_ID.equals(id);
    }

    /** 粘结剂：杂酚油（IE 焦炉副产，本包按 {@code c:creosote} 通用标签收）。 */
    public static final TagKey<net.minecraft.world.level.material.Fluid> CREOSOTE =
            TagKey.create(Registries.FLUID, ResourceLocation.fromNamespaceAndPath("c", "creosote"));

    // ── 容量 ────────────────────────────────────────────────────────────────
    /** 内部储能（FE）。压机是短时大功率设备，容量给得比单次配方需求宽裕。 */
    public static final int ENERGY_CAPACITY = 60_000;
    /** 最大进电（FE/t）。 */
    public static final int ENERGY_RECEIVE = 1_024;
    /** 粘结剂罐容量（mB）。 */
    public static final int TANK_CAPACITY = 8_000;

    // ── 状态（数据槽同步给界面） ─────────────────────────────────────────────
    public static final int STATE_IDLE = 0;
    public static final int STATE_WORKING = 1;
    public static final int STATE_NO_POWER = 2;
    public static final int STATE_NO_INPUT = 3;
    public static final int STATE_NO_MOLD = 4;
    public static final int STATE_OUTPUT_FULL = 5;

    // ── 配方（2026-12-10 接入）─────────────────────────────────────────────
    /** 粉料：焦炭粉（IE dust_coke，挂 c:dusts/coal_coke）。 */
    // 2026-12-10 20:21 用户拍板：骨料换成高密度焦煤粉（焦煤+煤焦油密实化后再粉碎）
    public static final String POWDER_ID = "kubejs:dust_dense_coking_coal";
    /** 单次成型消耗的焦炭粉量。 */
    public static final int POWDER_PER_CRAFT = 8;
    /** 粘结剂：杂酚油消耗量（mB）。 */
    public static final int CREOSOTE_PER_CRAFT = 500;
    /** 产物：石墨电极（自建物品 kubejs:graphite_electrode；二次加工成 HOPG 石墨锭）。 */
    public static final String OUTPUT_ID = "kubejs:graphite_electrode";
    /** 单次成型产出的电极数（2026-12-10 二轮：用户定 2 根/次）。 */
    public static final int OUTPUT_PER_CRAFT = 2;
    /** 成型工时（tick，10 秒）。 */
    public static final int CRAFT_TICKS = 200;
    /** 每 tick 耗电（FE/t）。 */
    public static final int FE_PER_TICK = 1_024;

    // ── 数据槽下标（Menu / Screen 共用，改这里就够） ──────────────────────────
    public static final int DATA_ENERGY = 0;
    public static final int DATA_ENERGY_CAP = 1;
    public static final int DATA_FLUID = 2;
    public static final int DATA_FLUID_CAP = 3;
    public static final int DATA_PROGRESS = 4;
    public static final int DATA_MAX_PROGRESS = 5;
    public static final int DATA_STATE = 6;
    public static final int DATA_SIZE = 7;

    // ── 状态字段 ────────────────────────────────────────────────────────────
    private final ItemStackHandler items = new ItemStackHandler(SLOT_COUNT) {
        @Override
        protected void onContentsChanged(int slot) {
            setChanged();
        }

        @Override
        public boolean isItemValid(int slot, ItemStack stack) {
            return switch (slot) {
                case SLOT_POWDER -> isCokePowder(stack);
                case SLOT_MOLD -> isMold(stack);
                default -> false;                       // 产出槽不接受手动放入
            };
        }

        @Override
        public int getSlotLimit(int slot) {
            return slot == SLOT_OUTPUT ? 64 : 64;
        }
    };

    private final Buffer energy = new Buffer(ENERGY_CAPACITY, ENERGY_RECEIVE);

    private final FluidTank tank = new FluidTank(TANK_CAPACITY, stack -> stack.is(CREOSOTE)) {
        @Override
        protected void onContentsChanged() {
            fluidAmount = getFluidAmount();
            setChanged();
        }
    };

    /** 杂酚油量的镜像：服务端由罐子写，客户端由数据槽写（客户端没有真罐子内容）。 */
    private int fluidAmount;

    /** 当前进度（tick）。配方接入前恒为 0。 */
    private int progress;
    /** 当前配方总时长（tick）。配方接入前恒为 0。 */
    private int maxProgress;
    /** 状态枚举，见 {@code STATE_*}。 */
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
            // 客户端收到同步值：写回同一批字段，界面直接读 get()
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

    public ElectrodePressBlockEntity(BlockPos pos, BlockState state) {
        super(NHBlockEntities.ELECTRODE_PRESS.get(), pos, state);
    }

    // ── 对外暴露（capability / 菜单） ────────────────────────────────────────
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

    // ── 每 tick ─────────────────────────────────────────────────────────────
    /**
     * 服务端 tick —— 电极成型配方（2026-12-10 接入）。
     *
     * <p>流程：粉料槽有焦炭粉×8 + 模具槽有杆模具（{@link #isMold(ItemStack)}）+ 杂酚油罐足量
     * + 输出槽能容纳针状石墨锭 → 扣电推进；完成时消耗焦炭粉与杂酚油、模具不消耗、产针状石墨锭。
     */
    public void serverTick() {
        if (level == null || level.isClientSide) {
            return;
        }
        ItemStack powder = items.getStackInSlot(SLOT_POWDER);
        ItemStack mold = items.getStackInSlot(SLOT_MOLD);
        // 缺模具
        if (mold.isEmpty() || !isMold(mold)) {
            state = STATE_NO_MOLD;
            progress = 0;
            return;
        }
        // 缺粉料（量不足也视为缺料）
        if (powder.isEmpty() || !isCokePowder(powder) || powder.getCount() < POWDER_PER_CRAFT) {
            state = STATE_NO_INPUT;
            progress = 0;
            return;
        }
        // 缺杂酚油
        if (tank.getFluidAmount() < CREOSOTE_PER_CRAFT) {
            state = STATE_NO_INPUT;
            progress = 0;
            return;
        }
        // 输出槽能否容纳产物
        ItemStack out = items.getStackInSlot(SLOT_OUTPUT);
        ItemStack result = stackOf(OUTPUT_ID);
        if (result.isEmpty()) {
            state = STATE_IDLE;
            return;
        }
        if (!out.isEmpty() && (out.getCount() + OUTPUT_PER_CRAFT > out.getMaxStackSize()
                || !ItemStack.isSameItemSameComponents(out, result))) {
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
        if (progress >= CRAFT_TICKS) {
            // 完成：消耗焦炭粉 + 杂酚油，模具不消耗，产石墨电极 ×2
            powder.shrink(POWDER_PER_CRAFT);
            tank.drain(CREOSOTE_PER_CRAFT, net.neoforged.neoforge.fluids.capability.IFluidHandler.FluidAction.EXECUTE);
            if (out.isEmpty()) {
                ItemStack produced = result.copy();
                produced.setCount(OUTPUT_PER_CRAFT);
                items.setStackInSlot(SLOT_OUTPUT, produced);
            } else {
                out.grow(OUTPUT_PER_CRAFT);
            }
            progress = 0;
            state = STATE_IDLE;
        }
    }

    /** 判断是否是焦炭粉（按 id 精确匹配，避免误收其它粉尘）。 */
    private static boolean isCokePowder(ItemStack stack) {
        return net.minecraft.core.registries.BuiltInRegistries.ITEM
                .getKey(stack.getItem()).toString().equals(POWDER_ID);
    }

    /** 按 id 取产物 ItemStack；id 不存在返回 EMPTY（理论不会发生，做兜底）。 */
    private static ItemStack stackOf(String id) {
        net.minecraft.world.item.Item item = net.minecraft.core.registries.BuiltInRegistries.ITEM
                .get(net.minecraft.resources.ResourceLocation.parse(id));
        if (item == null || item == net.minecraft.world.item.Items.AIR) {
            return ItemStack.EMPTY;
        }
        return new ItemStack(item);
    }

    /** 拆方块时把槽位里的东西吐出来。 */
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
        return Component.translatable("block.new_horizoncore.electrode_press");
    }

    @Nullable
    @Override
    public AbstractContainerMenu createMenu(int containerId, Inventory inventory, Player player) {
        return new me.moltea.newhorizon.menu.ElectrodePressMenu(containerId, inventory, worldPosition);
    }

    // ── 小工具 ──────────────────────────────────────────────────────────────
    /**
     * 带「直接写值」的储能：{@link EnergyStorage} 只有收/放，没有 setter，
     * 而客户端要从数据槽把服务端的数值镜像回来。
     */
    private static final class Buffer extends EnergyStorage {
        Buffer(int capacity, int maxReceive) {
            super(capacity, maxReceive, 0, 0);
        }

        void setStored(int value) {
            this.energy = Math.max(0, Math.min(this.capacity, value));
        }
    }

    /** 给界面判断「罐里是不是杂酚油」用（客户端只看得到量，类型恒为杂酚油）。 */
    public FluidStack fluid() {
        return tank.getFluid();
    }
}
