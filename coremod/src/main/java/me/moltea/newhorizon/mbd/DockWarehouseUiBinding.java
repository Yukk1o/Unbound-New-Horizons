package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.SupplierDataSource;
import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.List;
import mekanism.api.chemical.IChemicalHandler;
import net.minecraft.network.chat.Component;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;
import net.neoforged.neoforge.items.IItemHandlerModifiable;

/**
 * 「船坞仓库（进货仓）」界面的运行期绑定：显示进货暂存量 / 种类占用 / 是否已满。
 *
 * <p>2026-12-07 用户定稿：输入接口没有暂存，货直接落进本仓库的 22 格 + 4 流体 + 4 化学品；
 * 因此「22 种物品 / 4 种流体 / 4 种化学品」的上限就是容器本身的形状，
 * 这里只负责把占用情况读出来给玩家看（塞满时上游管道会自己背压）。
 */
@EventBusSubscriber(modid = "new_horizoncore")
public final class DockWarehouseUiBinding {

    public static final String STATUS_ID = "ui:warehouse_status";
    public static final String HINT_ID = "ui:warehouse_hint";

    private DockWarehouseUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        final MBDMachine machine = event.getMachine();
        if (ui == null || machine == null) {
            return;
        }
        final List<Label> statuses = ui.selectId(STATUS_ID, Label.class).toList();
        final List<Label> hints = ui.selectId(HINT_ID, Label.class).toList();
        if (statuses.isEmpty() && hints.isEmpty()) {
            return; // 不是仓库界面
        }
        for (Label label : statuses) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> status(machine)));
        }
        for (Label label : hints) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> hint(machine)));
        }
    }

    private static Component status(MBDMachine machine) {
        final int slots = totalSlots(machine);
        final int slotTotal = slots + totalTanks(machine);
        return Component.translatable("gui.unbound.drone_dock.warehouse_status",
                usedSlots(machine), slots, kinds(machine), slotTotal);
    }

    private static Component hint(MBDMachine machine) {
        return Component.translatable(full(machine)
                ? "gui.unbound.drone_dock.warehouse_hint_full"
                : "gui.unbound.drone_dock.warehouse_hint");
    }

    private static int usedSlots(MBDMachine machine) {
        final IItemHandlerModifiable items = items(machine);
        if (items == null) {
            return 0;
        }
        int used = 0;
        for (int i = 0; i < items.getSlots(); i++) {
            if (!items.getStackInSlot(i).isEmpty()) {
                used++;
            }
        }
        return used;
    }

    private static int totalSlots(MBDMachine machine) {
        final IItemHandlerModifiable items = items(machine);
        return items == null ? 0 : items.getSlots();
    }

    /** 已占用的「种类」数 = 物品格 + 流体罐 + 化学品罐里非空的个数。 */
    private static int kinds(MBDMachine machine) {
        return usedSlots(machine) + usedFluids(machine) + usedChems(machine);
    }

    private static int usedFluids(MBDMachine machine) {
        final IFluidHandler fluids = fluids(machine);
        if (fluids == null) {
            return 0;
        }
        int used = 0;
        for (int i = 0; i < fluids.getTanks(); i++) {
            if (!fluids.getFluidInTank(i).isEmpty()) {
                used++;
            }
        }
        return used;
    }

    private static int usedChems(MBDMachine machine) {
        final IChemicalHandler chems = chems(machine);
        if (chems == null) {
            return 0;
        }
        int used = 0;
        for (int i = 0; i < chems.getChemicalTanks(); i++) {
            if (!chems.getChemicalInTank(i).isEmpty()) {
                used++;
            }
        }
        return used;
    }

    private static int totalTanks(MBDMachine machine) {
        final IFluidHandler fluids = fluids(machine);
        final IChemicalHandler chems = chems(machine);
        return (fluids == null ? 0 : fluids.getTanks()) + (chems == null ? 0 : chems.getChemicalTanks());
    }

    /** 22 格 + 8 罐全部占满 = 进货仓已满，输入口塞不进新种类。 */
    private static boolean full(MBDMachine machine) {
        return totalSlots(machine) + totalTanks(machine) > 0
                && kinds(machine) >= totalSlots(machine) + totalTanks(machine);
    }

    private static IItemHandlerModifiable items(MBDMachine machine) {
        final ItemSlotCapabilityTrait trait =
                machine.getTraitByName(ItemSlotCapabilityTrait.class, DockPortPool.WAREHOUSE_ITEM);
        return trait == null ? null : (IItemHandlerModifiable) trait.getCapContent(IO.BOTH);
    }

    private static IFluidHandler fluids(MBDMachine machine) {
        final FluidTankCapabilityTrait trait =
                machine.getTraitByName(FluidTankCapabilityTrait.class, DockPortPool.WAREHOUSE_FLUID);
        return trait == null ? null : trait.getCapContent(IO.BOTH);
    }

    private static IChemicalHandler chems(MBDMachine machine) {
        final ChemicalTankCapabilityTrait trait =
                machine.getTraitByName(ChemicalTankCapabilityTrait.class, DockPortPool.WAREHOUSE_CHEM);
        return trait == null ? null : trait.getCapContent(IO.BOTH);
    }
}
