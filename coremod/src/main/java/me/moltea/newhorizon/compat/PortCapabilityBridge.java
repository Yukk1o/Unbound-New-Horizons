package me.moltea.newhorizon.compat;

import com.lowdragmc.mbd2.api.blockentity.IMachineBlockEntity;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.function.BiFunction;
import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.mbd.IndoorPorts;
import me.moltea.newhorizon.mbd.NHLvPorts;
import me.moltea.newhorizon.mbd.NHMvPorts;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.capabilities.Capabilities;
import net.neoforged.neoforge.capabilities.RegisterCapabilitiesEvent;
import net.neoforged.neoforge.energy.IEnergyStorage;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;
import net.neoforged.neoforge.items.IItemHandler;

/**
 * 端口方块能力桥（2026-12-13 紧急修复）。
 *
 * <p>此前 LV / MV / 通用室内端口只靠 MBD2 自己的 {@code registerBlockEntity} 暴露能力，
 * 实测 Mekanism 线缆 / 流体管无法识别这些端口。这里额外用 NeoForge 的
 * {@code registerBlock} 给同样的方块挂标准能力，直接读取端口机器内部的 trait 容器，
 * 不改变端口 id、配方、外观或 MBD2 的结构插口逻辑。
 *
 * <p>只挂我们自己的端口方块，不碰任何原版 / 其他 mod 的方块。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class PortCapabilityBridge {

    private PortCapabilityBridge() {
    }

    @SubscribeEvent
    public static void register(RegisterCapabilitiesEvent event) {
        // ---- 能量口：LV / MV / T1 变电站 ----
        energy(event, NHLvPorts.ENERGY_IN, IO.IN);
        energy(event, NHLvPorts.ENERGY_OUT, IO.OUT);
        energy(event, NHMvPorts.ENERGY_IN, IO.IN);
        energy(event, NHMvPorts.ENERGY_OUT, IO.OUT);
        energy(event, NHMvPorts.T1_ENERGY_IN, IO.IN);
        energy(event, NHMvPorts.T1_ENERGY_OUT, IO.OUT);

        // ---- 流体口：LV / MV / 通用室内 ----
        fluid(event, NHLvPorts.FLUID_IN, IO.IN);
        fluid(event, NHLvPorts.FLUID_OUT, IO.OUT);
        fluid(event, NHMvPorts.FLUID_IN, IO.IN);
        fluid(event, NHMvPorts.FLUID_OUT, IO.OUT);
        fluid(event, IndoorPorts.FLUID_IN, IO.IN);
        fluid(event, IndoorPorts.FLUID_OUT, IO.OUT);

        // ---- 化学品口：LV / MV / 通用室内 ----
        chemical(event, NHLvPorts.CHEM_IN, IO.IN);
        chemical(event, NHLvPorts.CHEM_OUT, IO.OUT);
        chemical(event, NHMvPorts.CHEM_IN, IO.IN);
        chemical(event, NHMvPorts.CHEM_OUT, IO.OUT);
        chemical(event, IndoorPorts.CHEM_IN, IO.IN);
        chemical(event, IndoorPorts.CHEM_OUT, IO.OUT);

        // ---- 物品口：LV / MV ----
        item(event, NHLvPorts.ITEM_IN, IO.IN);
        item(event, NHLvPorts.ITEM_OUT, IO.OUT);
        item(event, NHMvPorts.ITEM_IN, IO.IN);
        item(event, NHMvPorts.ITEM_OUT, IO.OUT);
    }

    private static void energy(RegisterCapabilitiesEvent event, ResourceLocation id, IO io) {
        bind(event, id, Capabilities.EnergyStorage.BLOCK,
                (machine, side) -> {
                    ForgeEnergyCapabilityTrait trait =
                            machine.getTraitByName(ForgeEnergyCapabilityTrait.class, "port_energy");
                    return trait == null ? null : trait.getCapContent(io);
                });
    }

    private static void fluid(RegisterCapabilitiesEvent event, ResourceLocation id, IO io) {
        bind(event, id, Capabilities.FluidHandler.BLOCK,
                (machine, side) -> {
                    FluidTankCapabilityTrait trait =
                            machine.getTraitByName(FluidTankCapabilityTrait.class, "port_fluid");
                    return trait == null ? null : trait.getCapContent(io);
                });
    }

    private static void chemical(RegisterCapabilitiesEvent event, ResourceLocation id, IO io) {
        bind(event, id, mekanism.common.capabilities.Capabilities.CHEMICAL.block(),
                (machine, side) -> {
                    ChemicalTankCapabilityTrait trait =
                            machine.getTraitByName(ChemicalTankCapabilityTrait.class, "port_chemical");
                    return trait == null ? null : trait.getCapContent(io);
                });
    }

    private static void item(RegisterCapabilitiesEvent event, ResourceLocation id, IO io) {
        bind(event, id, Capabilities.ItemHandler.BLOCK,
                (machine, side) -> {
                    ItemSlotCapabilityTrait trait =
                            machine.getTraitByName(ItemSlotCapabilityTrait.class, "port_items");
                    return trait == null ? null : trait.getCapContent(io);
                });
    }

    private static <T> void bind(RegisterCapabilitiesEvent event, ResourceLocation id,
                                 net.neoforged.neoforge.capabilities.BlockCapability<T, Direction> capability,
                                 BiFunction<MBDMachine, Direction, T> getter) {
        Block block = BuiltInRegistries.BLOCK.get(id);
        if (block == null) {
            NewHorizonCore.LOG.warn("[端口能力桥] 未找到方块 {}，跳过", id);
            return;
        }
        event.registerBlock(capability,
                (Level level, BlockPos pos, BlockState state, BlockEntity be, Direction side) -> {
                    BlockEntity actual = be != null ? be : (level == null ? null : level.getBlockEntity(pos));
                    if (!(actual instanceof IMachineBlockEntity mbe)) {
                        return null;
                    }
                    if (!(mbe.getMetaMachine() instanceof MBDMachine machine)) {
                        return null;
                    }
                    return getter.apply(machine, side);
                },
                block);
        NewHorizonCore.LOG.info("[端口能力桥] {} 已挂标准方块能力", id);
    }
}
