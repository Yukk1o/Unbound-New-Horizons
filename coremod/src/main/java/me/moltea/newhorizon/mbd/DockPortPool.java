package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.machine.IMultiController;
import com.lowdragmc.mbd2.api.machine.IMultiPart;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.MBDPartMachine;
import com.lowdragmc.mbd2.common.trait.fluid.FluidHandlerList;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemHandlerList;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalHandlerList;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.ArrayList;
import java.util.List;
import mekanism.api.Action;
import mekanism.api.chemical.ChemicalStack;
import mekanism.api.chemical.IChemicalHandler;
import net.minecraft.world.item.ItemStack;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;
import net.neoforged.neoforge.items.IItemHandler;

/**
 * 船坞「进货仓（仓库）/ 卸货区（主控）」的寻址与能力代理工具。
 *
 * <p>2026-12-07 用户定稿的分工：
 * <ul>
 *   <li><b>船坞仓库</b>（{@code drone_dock_warehouse} part）：进货仓，22 格物品 + 4 流体罐 +
 *       4 化学品罐；管道只能进，GUI 里玩家可以进也可以拿回。</li>
 *   <li><b>输入接口</b>（物品 / 流体 / 化学品）：<b>没有自己的容器</b>，插进管道的货直接落进仓库；
 *       它们只提供一排出料口径，能力由本类动态代理。</li>
 *   <li><b>输出接口</b>：同样没有容器，只是把主控卸货区（{@code item_output} 等）在结构侧面
 *       开一排出料口。</li>
 *   <li><b>主控</b>：卸货区，只接收对端送来的货。</li>
 * </ul>
 *
 * <p>因为输入口上不存在暂存，种类上限天然等于仓库的格数（22 种物品 / 4 种流体 / 4 种化学品）：
 * 仓库塞满时 {@code insertStacked} 自己就填不动，管道天然背压，不需要额外判据。
 *
 * <p>所有能力都用<b>动态委托</b>返回（每次调用重新解析 part 列表），
 * 这样「先接管道、后放仓库」或「结构重新成形」都不会把管道手里的 handler 变成死快照。
 */
public final class DockPortPool {

    /** 仓库物品 trait 名（22 格进货仓）。 */
    public static final String WAREHOUSE_ITEM = "item_warehouse";
    /** 仓库流体 trait 名（4 罐）。 */
    public static final String WAREHOUSE_FLUID = "fluid_warehouse";
    /** 仓库化学品 trait 名（4 罐）。 */
    public static final String WAREHOUSE_CHEM = "chemical_warehouse";

    /** 主控卸货区 trait 名（已有定义，勿改）。 */
    public static final String MAIN_ITEM = "item_output";
    public static final String MAIN_FLUID = "fluid_output";
    public static final String MAIN_CHEM = "chemical_output";

    private DockPortPool() {
    }

    // ---------------- 结构寻址 ----------------

    /** 本机所属的多方块主控；未成形 / 本身不是 part 时返回 null。 */
    public static MBDMultiblockMachine controller(MBDMachine self) {
        if (self instanceof MBDMultiblockMachine multi) {
            return multi;
        }
        if (self instanceof MBDPartMachine part) {
            for (IMultiController controller : part.getControllers()) {
                if (controller instanceof MBDMultiblockMachine multi) {
                    return multi;
                }
            }
        }
        return null;
    }

    /** 主控的所有 part（含自身；未成形时只有自身）。 */
    public static List<MBDMachine> parts(MBDMachine self) {
        final List<MBDMachine> out = new ArrayList<>();
        final MBDMultiblockMachine controller = controller(self);
        if (controller != null) {
            for (IMultiPart part : controller.getParts()) {
                if (part instanceof MBDMachine machine) {
                    out.add(machine);
                }
            }
        }
        if (!out.contains(self)) {
            out.add(self);
        }
        return out;
    }

    /** 结构里所有「船坞仓库」part。 */
    public static List<MBDMachine> warehouses(MBDMachine self) {
        final List<MBDMachine> out = new ArrayList<>();
        for (MBDMachine machine : parts(self)) {
            if (machine.getTraitByName(ItemSlotCapabilityTrait.class, WAREHOUSE_ITEM) != null) {
                out.add(machine);
            }
        }
        return out;
    }

    public static boolean hasWarehouse(MBDMachine self) {
        return !warehouses(self).isEmpty();
    }

    /** 接口统计（主控 Jade TIPS 用）：输入口 / 输出口 / 能量口 / 仓库 各几个。 */
    public record PortCounts(int inputs, int outputs, int energy, int warehouses) {
    }

    /**
     * 按 part 的定义 id 归类统计。比逐个查 trait 便宜，也不依赖 trait 类。
     *
     * <p>结构里 H/I 位共 80 个（L2 的 80 个机身位，其余层另有 H 位），没插接口的位就是机身，
     * 不参与统计 —— 所以这里只数「真的插了接口 part」的数量。
     */
    public static PortCounts counts(MBDMachine self) {
        int inputs = 0;
        int outputs = 0;
        int energy = 0;
        int warehouses = 0;
        for (MBDMachine machine : parts(self)) {
            final String path = machine.getDefinition().id().getPath();
            switch (path) {
                case "drone_dock_item_port", "drone_dock_fluid_port", "drone_dock_chem_port" -> inputs++;
                case "drone_dock_item_out_port", "drone_dock_fluid_out_port",
                        "drone_dock_chem_out_port" -> outputs++;
                case "drone_dock_energy_port" -> energy++;
                case "drone_dock_warehouse" -> warehouses++;
                default -> {
                }
            }
        }
        return new PortCounts(inputs, outputs, energy, warehouses);
    }


    // ---------------- 动态能力：输入口 → 仓库（只进） ----------------

    /** 输入口物品能力：直接落到仓库；仓库不存在时是 0 格空 handler。 */
    public static IItemHandler warehouseItems(MBDMachine self) {
        return new InItems(self);
    }

    /** 输入口流体能力：直接落到仓库（只进）。 */
    public static IFluidHandler warehouseFluids(MBDMachine self) {
        return new InFluids(self);
    }

    /** 输入口化学品能力：直接落到仓库（只进）。 */
    public static IChemicalHandler warehouseChems(MBDMachine self) {
        return new InChems(self);
    }

    // ---------------- 动态能力：输出口 → 主控卸货区（只出） ----------------

    /** 输出口物品能力：直接读主控卸货区（只出）。 */
    public static IItemHandler unloadItems(MBDMachine self) {
        return new OutItems(self);
    }

    public static IFluidHandler unloadFluids(MBDMachine self) {
        return new OutFluids(self);
    }

    public static IChemicalHandler unloadChems(MBDMachine self) {
        return new OutChems(self);
    }

    // ---------------- 内部：快照合并 ----------------

    private static IItemHandler snapshotItems(MBDMachine self, IO io) {
        final List<IItemHandler> handlers = new ArrayList<>();
        for (MBDMachine machine : warehouses(self)) {
            final ItemSlotCapabilityTrait trait =
                    machine.getTraitByName(ItemSlotCapabilityTrait.class, WAREHOUSE_ITEM);
            if (trait != null) {
                handlers.add(trait.getCapContent(io));
            }
        }
        return handlers.isEmpty() ? new ItemHandlerList(new IItemHandler[0])
                : (handlers.size() == 1 ? handlers.get(0) : new ItemHandlerList(handlers.toArray(new IItemHandler[0])));
    }

    private static IFluidHandler snapshotFluids(MBDMachine self) {
        final List<IFluidHandler> handlers = new ArrayList<>();
        for (MBDMachine machine : warehouses(self)) {
            final FluidTankCapabilityTrait trait =
                    machine.getTraitByName(FluidTankCapabilityTrait.class, WAREHOUSE_FLUID);
            if (trait != null) {
                handlers.add(trait.getCapContent(IO.IN));
            }
        }
        return handlers.isEmpty() ? new FluidHandlerList(new IFluidHandler[0])
                : (handlers.size() == 1 ? handlers.get(0) : new FluidHandlerList(handlers.toArray(new IFluidHandler[0])));
    }

    private static IChemicalHandler snapshotChems(MBDMachine self) {
        final List<IChemicalHandler> handlers = new ArrayList<>();
        for (MBDMachine machine : warehouses(self)) {
            final ChemicalTankCapabilityTrait trait =
                    machine.getTraitByName(ChemicalTankCapabilityTrait.class, WAREHOUSE_CHEM);
            if (trait != null) {
                handlers.add(trait.getCapContent(IO.IN));
            }
        }
        return handlers.isEmpty() ? new ChemicalHandlerList(new IChemicalHandler[0])
                : (handlers.size() == 1 ? handlers.get(0) : new ChemicalHandlerList(handlers.toArray(new IChemicalHandler[0])));
    }

    private static IItemHandler mainItems(MBDMachine self) {
        final MBDMultiblockMachine controller = controller(self);
        final MBDMachine target = controller == null ? self : controller;
        final ItemSlotCapabilityTrait trait = target.getTraitByName(ItemSlotCapabilityTrait.class, MAIN_ITEM);
        return trait == null ? new ItemHandlerList(new IItemHandler[0]) : trait.getCapContent(IO.OUT);
    }

    private static IFluidHandler mainFluids(MBDMachine self) {
        final MBDMultiblockMachine controller = controller(self);
        final MBDMachine target = controller == null ? self : controller;
        final FluidTankCapabilityTrait trait = target.getTraitByName(FluidTankCapabilityTrait.class, MAIN_FLUID);
        return trait == null ? new FluidHandlerList(new IFluidHandler[0]) : trait.getCapContent(IO.OUT);
    }

    private static IChemicalHandler mainChems(MBDMachine self) {
        final MBDMultiblockMachine controller = controller(self);
        final MBDMachine target = controller == null ? self : controller;
        final ChemicalTankCapabilityTrait trait = target.getTraitByName(ChemicalTankCapabilityTrait.class, MAIN_CHEM);
        return trait == null ? new ChemicalHandlerList(new IChemicalHandler[0]) : trait.getCapContent(IO.OUT);
    }

    // ---------------- 动态委托 handler ----------------

    private record InItems(MBDMachine self) implements IItemHandler {
        @Override
        public int getSlots() {
            return snapshotItems(self, IO.IN).getSlots();
        }

        @Override
        public ItemStack getStackInSlot(int slot) {
            return snapshotItems(self, IO.IN).getStackInSlot(slot);
        }

        @Override
        public ItemStack insertItem(int slot, ItemStack stack, boolean simulate) {
            return snapshotItems(self, IO.IN).insertItem(slot, stack, simulate);
        }

        @Override
        public ItemStack extractItem(int slot, int amount, boolean simulate) {
            return ItemStack.EMPTY; // 输入口只进不出
        }

        @Override
        public int getSlotLimit(int slot) {
            return snapshotItems(self, IO.IN).getSlotLimit(slot);
        }

        @Override
        public boolean isItemValid(int slot, ItemStack stack) {
            return snapshotItems(self, IO.IN).isItemValid(slot, stack);
        }
    }

    private record OutItems(MBDMachine self) implements IItemHandler {
        @Override
        public int getSlots() {
            return mainItems(self).getSlots();
        }

        @Override
        public ItemStack getStackInSlot(int slot) {
            return mainItems(self).getStackInSlot(slot);
        }

        @Override
        public ItemStack insertItem(int slot, ItemStack stack, boolean simulate) {
            return stack; // 输出口只出不进
        }

        @Override
        public ItemStack extractItem(int slot, int amount, boolean simulate) {
            return mainItems(self).extractItem(slot, amount, simulate);
        }

        @Override
        public int getSlotLimit(int slot) {
            return mainItems(self).getSlotLimit(slot);
        }

        @Override
        public boolean isItemValid(int slot, ItemStack stack) {
            return false;
        }
    }

    private record InFluids(MBDMachine self) implements IFluidHandler {
        @Override
        public int getTanks() {
            return snapshotFluids(self).getTanks();
        }

        @Override
        public FluidStack getFluidInTank(int tank) {
            return snapshotFluids(self).getFluidInTank(tank);
        }

        @Override
        public int getTankCapacity(int tank) {
            return snapshotFluids(self).getTankCapacity(tank);
        }

        @Override
        public boolean isFluidValid(int tank, FluidStack stack) {
            return snapshotFluids(self).isFluidValid(tank, stack);
        }

        @Override
        public int fill(FluidStack resource, FluidAction action) {
            return snapshotFluids(self).fill(resource, action);
        }

        @Override
        public FluidStack drain(FluidStack resource, FluidAction action) {
            return FluidStack.EMPTY; // 输入口只进不出
        }

        @Override
        public FluidStack drain(int maxDrain, FluidAction action) {
            return FluidStack.EMPTY;
        }
    }

    private record OutFluids(MBDMachine self) implements IFluidHandler {
        @Override
        public int getTanks() {
            return mainFluids(self).getTanks();
        }

        @Override
        public FluidStack getFluidInTank(int tank) {
            return mainFluids(self).getFluidInTank(tank);
        }

        @Override
        public int getTankCapacity(int tank) {
            return mainFluids(self).getTankCapacity(tank);
        }

        @Override
        public boolean isFluidValid(int tank, FluidStack stack) {
            return false;
        }

        @Override
        public int fill(FluidStack resource, FluidAction action) {
            return 0; // 输出口只出不进
        }

        @Override
        public FluidStack drain(FluidStack resource, FluidAction action) {
            return mainFluids(self).drain(resource, action);
        }

        @Override
        public FluidStack drain(int maxDrain, FluidAction action) {
            return mainFluids(self).drain(maxDrain, action);
        }
    }

    private record InChems(MBDMachine self) implements IChemicalHandler {
        @Override
        public int getChemicalTanks() {
            return snapshotChems(self).getChemicalTanks();
        }

        @Override
        public ChemicalStack getChemicalInTank(int tank) {
            return snapshotChems(self).getChemicalInTank(tank);
        }

        @Override
        public void setChemicalInTank(int tank, ChemicalStack stack) {
            snapshotChems(self).setChemicalInTank(tank, stack);
        }

        @Override
        public long getChemicalTankCapacity(int tank) {
            return snapshotChems(self).getChemicalTankCapacity(tank);
        }

        @Override
        public boolean isValid(int tank, ChemicalStack stack) {
            return snapshotChems(self).isValid(tank, stack);
        }

        @Override
        public ChemicalStack insertChemical(int tank, ChemicalStack stack, Action action) {
            return snapshotChems(self).insertChemical(tank, stack, action);
        }

        @Override
        public ChemicalStack extractChemical(int tank, long amount, Action action) {
            return ChemicalStack.EMPTY; // 输入口只进不出
        }
    }

    private record OutChems(MBDMachine self) implements IChemicalHandler {
        @Override
        public int getChemicalTanks() {
            return mainChems(self).getChemicalTanks();
        }

        @Override
        public ChemicalStack getChemicalInTank(int tank) {
            return mainChems(self).getChemicalInTank(tank);
        }

        @Override
        public void setChemicalInTank(int tank, ChemicalStack stack) {
            mainChems(self).setChemicalInTank(tank, stack);
        }

        @Override
        public long getChemicalTankCapacity(int tank) {
            return mainChems(self).getChemicalTankCapacity(tank);
        }

        @Override
        public boolean isValid(int tank, ChemicalStack stack) {
            return false;
        }

        @Override
        public ChemicalStack insertChemical(int tank, ChemicalStack stack, Action action) {
            return stack; // 输出口只出不进
        }

        @Override
        public ChemicalStack extractChemical(int tank, long amount, Action action) {
            return mainChems(self).extractChemical(tank, amount, action);
        }
    }
}
