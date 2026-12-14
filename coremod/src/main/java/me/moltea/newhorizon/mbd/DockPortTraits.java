package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import mekanism.api.chemical.IChemicalHandler;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;
import net.neoforged.neoforge.items.IItemHandler;

/**
 * 船坞「输入 / 输出接口」的能力代理 trait（2026-12-07 用户定稿）。
 *
 * <p>接口本身<b>不存东西</b>：这些 trait 的容器尺寸是 0，只覆写 {@code getCapContent}，
 * 把外部管道的读写直接转发到：
 * <ul>
 *   <li>输入口（{@link Side#IN}）→ 船坞仓库的进货仓（22 格 / 4 罐 / 4 罐，只进）；</li>
 *   <li>输出口（{@link Side#OUT}）→ 主控的卸货区（22 格 / 4 罐 / 4 罐，只出）。</li>
 * </ul>
 *
 * <p>这样「物料种类上限」天然由仓库容器决定（22 种物品 / 4 种流体 / 4 种化学品），
 * 塞满时 {@code insert} 返回原样 → 管道自动背压，不需要另写判据。
 *
 * <p>能力的解析放在 {@link DockPortPool}，并且是<b>每次调用重新寻址</b>的委托实现，
 * 所以「先接管道、后放仓库」或结构重新成形都不会把管道手里的 handler 变成死快照。
 */
final class DockPortTraits {

    /** 接口方向。 */
    enum Side {
        /** 输入口：只进，落进仓库。 */
        IN,
        /** 输出口：只出，从主控卸货区抽。 */
        OUT
    }

    private DockPortTraits() {
    }

    static ItemSlotCapabilityTraitDefinition item(String name, Side side) {
        return new ItemDefinition(name, side);
    }

    static FluidTankCapabilityTraitDefinition fluid(String name, Side side) {
        return new FluidDefinition(name, side);
    }

    static ChemicalTankCapabilityTraitDefinition chem(String name, Side side) {
        return new ChemDefinition(name, side);
    }

    // ---------------- 物品 ----------------

    private static final class ItemDefinition extends ItemSlotCapabilityTraitDefinition {
        private final Side side;

        ItemDefinition(String name, Side side) {
            this.side = side;
            setName(name);
            setSlotSize(0); // 接口自身没有暂存
            setRecipeHandlerIO(IO.NONE);
            setGuiIO(IO.NONE);
            getCapabilityIO().setAllIO(side == Side.IN ? IO.IN : IO.OUT);
        }

        @Override
        public ItemSlotCapabilityTrait createTrait(MBDMachine machine) {
            return new ItemTrait(machine, this);
        }
    }

    private static final class ItemTrait extends ItemSlotCapabilityTrait {
        ItemTrait(MBDMachine machine, ItemSlotCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public IItemHandler getCapContent(IO capabilityIO) {
            final ItemDefinition definition = (ItemDefinition) getDefinition();
            return definition.side == Side.IN
                    ? DockPortPool.warehouseItems(getMachine())
                    : DockPortPool.unloadItems(getMachine());
        }

        @Override
        public boolean isEmpty() {
            return true;
        }
    }

    // ---------------- 流体 ----------------

    private static final class FluidDefinition extends FluidTankCapabilityTraitDefinition {
        private final Side side;

        FluidDefinition(String name, Side side) {
            this.side = side;
            setName(name);
            setTankSize(1);
            setCapacity(0);
            setRecipeHandlerIO(IO.NONE);
            setGuiIO(IO.NONE);
            getCapabilityIO().setAllIO(side == Side.IN ? IO.IN : IO.OUT);
        }

        @Override
        public FluidTankCapabilityTrait createTrait(MBDMachine machine) {
            return new FluidTrait(machine, this);
        }
    }

    private static final class FluidTrait extends FluidTankCapabilityTrait {
        FluidTrait(MBDMachine machine, FluidTankCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public IFluidHandler getCapContent(IO capabilityIO) {
            final FluidDefinition definition = (FluidDefinition) getDefinition();
            return definition.side == Side.IN
                    ? DockPortPool.warehouseFluids(getMachine())
                    : DockPortPool.unloadFluids(getMachine());
        }
    }

    // ---------------- 化学品 ----------------

    private static final class ChemDefinition extends ChemicalTankCapabilityTraitDefinition {
        private final Side side;

        ChemDefinition(String name, Side side) {
            this.side = side;
            setName(name);
            setTankSize(1);
            setCapacity(0L);
            setRecipeHandlerIO(IO.NONE);
            setGuiIO(IO.NONE);
            getCapabilityIO().setAllIO(side == Side.IN ? IO.IN : IO.OUT);
        }

        @Override
        public ChemicalTankCapabilityTrait createTrait(MBDMachine machine) {
            return new ChemTrait(machine, this);
        }
    }

    private static final class ChemTrait extends ChemicalTankCapabilityTrait {
        ChemTrait(MBDMachine machine, ChemicalTankCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public IChemicalHandler getCapContent(IO capabilityIO) {
            final ChemDefinition definition = (ChemDefinition) getDefinition();
            return definition.side == Side.IN
                    ? DockPortPool.warehouseChems(getMachine())
                    : DockPortPool.unloadChems(getMachine());
        }
    }
}
