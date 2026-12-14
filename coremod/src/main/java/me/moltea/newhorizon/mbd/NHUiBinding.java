package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import java.util.List;
import java.util.function.IntSupplier;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 全部 MBD 机器界面的数据绑定分发器（2026-12-11）。
 *
 * <p>{@code createUI} 在服务端与客户端<b>各自</b>执行一遍，本事件两端都会触发；
 * 这里对每台机器做完全相同的绑定动作，同步值的数量与顺序因此天然一致。
 * 模板 id 与各机器页面的常量一一对应（见 {@link MachineUiBuilder} / {@link RegenFuelCellUi}）。
 */
@EventBusSubscriber(modid = "new_horizoncore")
public final class NHUiBinding {

    private NHUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        final MBDMachine machine = event.getMachine();
        if (ui == null || machine == null) {
            return;
        }
        final ResourceLocation id = machine.getDefinition().id();
        if (!"new_horizoncore".equals(id.getNamespace())) {
            return;
        }
        switch (id.getPath()) {
            case "regen_fuel_cell" -> RfcUiBinding.bind(ui, machine);
            case "coking_unit" -> coking(ui, machine);
            case "vacuum_combustor" -> vacuumCombustor(ui, machine);
            case "csp_tank" -> cspTank(ui, machine);
            case "csp_tower" -> cspTower(ui, machine);
            case "csp_turbine" -> cspTurbine(ui, machine);
            case "solar_array" -> solarArray(ui, machine);
            case "advanced_laser_cutter" -> advancedSingleblock(ui, machine, true);
            case "advanced_lathe" -> advancedSingleblock(ui, machine, false);
            case "advanced_press" -> advancedSingleblock(ui, machine, false);
            // 基础系列：trait 名与高级系列一致，绑定逻辑直接复用
            case "basic_laser_cutter" -> advancedSingleblock(ui, machine, true);
            case "basic_lathe" -> advancedSingleblock(ui, machine, false);
            case "basic_press" -> advancedSingleblock(ui, machine, false);
            case "basic_arc_furnace" -> arcFurnace(ui, machine);
            case "advanced_arc_furnace" -> arcFurnace(ui, machine);
            case "advanced_fluid_solidifier" -> fluidSolidifier(ui, machine);
            case "basic_filling_machine", "advanced_filling_machine" -> fillingMachine(ui, machine);
            case "advanced_electrolyzer" -> AdvancedElectrolyzerMachine.bindMachineUi(ui, machine);
            case "advanced_chemical_oxidizer" -> AdvancedChemicalOxidizerMachine.bindMachineUi(ui, machine);
            case "advanced_pressurized_chamber" -> AdvancedPressurizedChamberMachine.bindMachineUi(ui, machine);
            case "vacuum_gas_turbine" -> VacuumGasTurbineMachine.bindMachineUi(ui, machine);
            // 氧气立场发生器（2026-12-13）：能量/氧气/化学品/进度/按钮全部绑定
            case "oxygen_field_generator" -> OxygenFieldMachine.bindMachineUi(ui, machine);
            // 依赖接口的多方块机器（2026-12-14 定稿）：GUI 只显示状态，不画格子
            // 物品/流体全走结构接口吞吐，主控画格子会和接口槽冲突 → 纯状态页
            case "htr", "implosion_compressor", "chemical_reactor",
                 "aluminothermic_reactor", "electron_beam_melter",
                 "tree_cultivation_yard" -> mbdStatus(ui, machine);
            // 月球基地维生舱：氧气罐/燃料罐/能量条/状态行（纯流体，无物品格）
            case "lunar_habitat_core", "lunar_corridor" -> habitat(ui, machine);
            default -> {
            }
        }
    }

    // ═══════════════ 月球基地维生舱（v10 纯流体界面）═══════════════

    /**
     * 维生舱：两个流体进口按坐标排序绑到「氧气槽 / 燃料槽」，两个能量口合计绑能量条，
     * 状态行由配方逻辑状态驱动。FluidSlot 自带 hover 剩余量提示与白色选中框。
     */
    private static void habitat(UI ui, MBDMachine machine) {
        // 能量：两个 MV 能量进口合计（条 + 行）
        List<ForgeEnergyCapabilityTrait> energy =
                UiBind.energyTraits(machine, NHMvPorts.ENERGY_IN);
        UiBind.bindBar(ui, HabitatRecipes.ENERGY_BAR,
                () -> capInt(UiBind.sumStored(energy)),
                () -> capInt(UiBind.sumCapacity(energy)));
        UiBind.bindHoverLines(ui, HabitatRecipes.ENERGY_BAR);
        UiBind.bindRow(ui, HabitatRecipes.ROW_ENERGY, new IntSupplier[]{
                () -> capInt(UiBind.sumStored(energy)),
                () -> capInt(UiBind.sumCapacity(energy)),
        }, v -> Component.translatable("gui.new_horizoncore.row.energy_port",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        // 流体进口：第一个 = 氧气、第二个 = 燃料（每个 MV 流体口 1 罐）
        UiBind.bindFluidSlots(ui, HabitatRecipes.FLUID_SLOT_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_IN));

        // 化学品进口：MEK 气管氧气（MV + LV 化学品口合并）；没放口时槽自动隐藏
        UiBind.bindChemSlots(ui, HabitatRecipes.CHEM_SLOT_PREFIX,
                UiBind.chemTraits(machine, NHMvPorts.CHEM_IN, NHLvPorts.CHEM_IN));

        // 状态行：0 待机 / 1 运行中 / 2 缺料等待（服务端取状态，同步到客户端译码）
        UiBind.bindRow(ui, HabitatRecipes.ROW_STATUS, new IntSupplier[]{
                () -> habitatStatus(machine),
        }, v -> switch (v[0]) {
            case 1 -> Component.translatable("gui.new_horizoncore.habitat.status.working");
            case 2 -> Component.translatable("gui.new_horizoncore.habitat.status.waiting");
            default -> Component.translatable("gui.new_horizoncore.habitat.status.idle");
        });
        UiBind.bindLocalRow(ui, HabitatRecipes.ROW_HINT,
                () -> Component.translatable("gui.new_horizoncore.habitat.hint"));
    }

    private static int habitatStatus(MBDMachine machine) {
        var logic = machine.getRecipeLogic();
        if (logic == null) {
            return 0;
        }
        if (logic.isWorking()) {
            return 1;
        }
        if (logic.isWaiting()) {
            return 2;
        }
        return 0;
    }

    private static int capInt(long v) {
        return (int) Math.min(Integer.MAX_VALUE, v);
    }

    // ═══════════════ 多方块纯状态页（2026-12-14 用户定稿）═══════════════

    /**
     * HTR / 聚爆 / 化学釜 / 铝热炉 / 电子束炉 / 栽培场：这类机器的物料全部走结构接口
     * 吞吐，主控 GUI <b>不再画任何物品 / 流体 / 化学品格子</b>（会与接口槽冲突、且玩家
     * 误以为能在主控取放）。主控只显示三样只读信息：能量条、配方进度、运行状态。
     *
     * <p>状态行两端各自求值：运行中 / 待机 / 缺料等待；电子束熔炼炉额外在非月球维度
     * 把 hint 行改红字警告。
     */
    private static void mbdStatus(UI ui, MBDMachine machine) {
        // 能量口合计（MV + LV 合并计数）：条 + 行
        List<ForgeEnergyCapabilityTrait> energy = UiBind.energyTraits(
                machine, NHMvPorts.ENERGY_IN, NHLvPorts.ENERGY_IN);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(energy)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(energy)));
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(energy)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(energy)),
        }, v -> Component.translatable("gui.new_horizoncore.row.energy_port",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 进度行
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        // 运行状态行（服务端取状态，两端同码译）
        UiBind.bindRow(ui, MachineUiBuilder.ROW_STATUS, new IntSupplier[]{
                () -> mbdRunState(machine),
        }, v -> switch (v[0]) {
            case 1 -> Component.translatable("gui.new_horizoncore.mbd.status.working");
            case 2 -> Component.translatable("gui.new_horizoncore.mbd.status.waiting");
            default -> Component.translatable("gui.new_horizoncore.mbd.status.idle");
        });
        // 电子束熔炼炉：维度硬门槛提示写在 hint 行（非月球红字，月球正常 hint）。
        if (machine.getDefinition().id().equals(ElectronBeamMelterMachine.ID)) {
            UiBind.bindLocalRow(ui, MachineUiBuilder.ROW_HINT, () -> {
                var level = machine.getLevel();
                boolean onMoon = level != null
                        && ElectronBeamEvents.MOON.equals(level.dimension().location());
                return onMoon
                        ? Component.translatable("gui.new_horizoncore.electron_beam_melter.hint")
                        : Component.translatable(ElectronBeamEvents.DENY_HINT_KEY)
                                .withStyle(net.minecraft.ChatFormatting.RED);
            });
        }
    }

    /** 运行态：0 待机 / 1 运行中 / 2 缺料等待。 */
    private static int mbdRunState(MBDMachine machine) {
        RecipeLogic logic = machine.getRecipeLogic();
        if (logic == null) {
            return 0;
        }
        if (logic.isWorking()) {
            return 1;
        }
        if (logic.isWaiting()) {
            return 2;
        }
        return 0;
    }

    // ═══════════════ 多方块通用端口页（旧版，模板已停用）═══════════════

    /**
     * HTR / 聚爆 / 化学釜 / 铝热炉 / 电子束炉 / 栽培场：槽位 = 结构里的实际接口
     * （MV + LV 通用口合并收集，按坐标排序，两端一致）。
     *
     * <p>物品格<b>只读</b>：物品存在接口内部（用户定稿），主控 GUI 只显示不可取——
     * 取出必须走主动输出管道。流体 / 化学品照常展示。
     */
    private static void mbdPorts(UI ui, MBDMachine machine) {
        // 能量口合计（MV + LV 合并计数）：条 + 行
        List<ForgeEnergyCapabilityTrait> energy = UiBind.energyTraits(
                machine, NHMvPorts.ENERGY_IN, NHLvPorts.ENERGY_IN);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(energy)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(energy)));
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(energy)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(energy)),
        }, v -> Component.translatable("gui.new_horizoncore.row.energy_port",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 物品进 / 出（只读展示）
        UiBind.bindItemSlotsReadOnly(ui, MachineUiBuilder.ITEM_IN_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_IN, NHLvPorts.ITEM_IN));
        UiBind.bindItemSlotsReadOnly(ui, MachineUiBuilder.ITEM_OUT_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_OUT, NHLvPorts.ITEM_OUT));
        // 流体进 / 出
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_IN, NHLvPorts.FLUID_IN));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_OUT, NHLvPorts.FLUID_OUT));
        // 化学品进（接口 2 罐）/ 出（LV + MV 合并，化学釜 LV 化学品口也要显示）
        UiBind.bindChemSlots(ui, MachineUiBuilder.CHEM_IN_PREFIX,
                UiBind.chemTraits(machine, NHMvPorts.CHEM_IN, NHLvPorts.CHEM_IN));
        UiBind.bindChemSlots(ui, MachineUiBuilder.CHEM_OUT_PREFIX,
                UiBind.chemTraits(machine, NHMvPorts.CHEM_OUT, NHLvPorts.CHEM_OUT));
        // 进度行
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        // 电子束熔炼炉：维度硬门槛提示写在主控 GUI 的 hint 行（不再走聊天栏）。
        //   bindLocalRow 两端各自求值：非月球维度显示红字警告，月球显示正常 hint。
        if (machine.getDefinition().id().equals(ElectronBeamMelterMachine.ID)) {
            UiBind.bindLocalRow(ui, MachineUiBuilder.ROW_HINT, () -> {
                var level = machine.getLevel();
                boolean onMoon = level != null
                        && ElectronBeamEvents.MOON.equals(level.dimension().location());
                return onMoon
                        ? Component.translatable("gui.new_horizoncore.electron_beam_melter.hint")
                        : Component.translatable(ElectronBeamEvents.DENY_HINT_KEY)
                                .withStyle(net.minecraft.ChatFormatting.RED);
            });
        }
    }

    // ═══════════════ 焦化机 ═══════════════

    private static void coking(UI ui, MBDMachine machine) {
        bindEnergyPorts(ui, machine, NHMvPorts.ENERGY_IN, true);
        UiBind.bindItemSlots(ui, MachineUiBuilder.ITEM_IN_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_IN));
        UiBind.bindItemSlots(ui, MachineUiBuilder.ITEM_OUT_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_OUT));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_IN));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_OUT));
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
    }

    // ═══════════════ 真空加热器 ═══════════════

    private static void vacuumCombustor(UI ui, MBDMachine machine) {
        bindEnergyPorts(ui, machine, NHMvPorts.ENERGY_IN, true);
        // 热量条：主控 csp_heat_out（FE 族 trait 当热量用）
        ForgeEnergyCapabilityTrait heat = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, VacuumCombustorMachine.TRAIT_HEAT);
        UiBind.bindBar(ui, MachineUiBuilder.HEAT_BAR,
                () -> heat == null ? 0 : heat.storage.getEnergyStored(),
                () -> heat == null ? 0 : heat.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.HEAT_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_HEAT, new IntSupplier[]{
                () -> heat == null ? 0 : heat.storage.getEnergyStored(),
                () -> heat == null ? 0 : heat.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.heat",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        UiBind.bindItemSlots(ui, MachineUiBuilder.ITEM_IN_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_IN));
        UiBind.bindItemSlots(ui, MachineUiBuilder.ITEM_OUT_PREFIX,
                UiBind.itemTraits(machine, NHMvPorts.ITEM_OUT));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_IN));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_OUT));
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
    }

    // ═══════════════ CSP 储罐 / 聚热塔 ═══════════════

    private static void cspTank(UI ui, MBDMachine machine) {
        bindSteamTank(ui, machine, CspTankMachine.TRAIT_STEAM);
    }

    private static void cspTower(UI ui, MBDMachine machine) {
        bindSteamTank(ui, machine, CspTowerMachine.TRAIT_STEAM);
        bindEnergyPorts(ui, machine, NHMvPorts.ENERGY_IN, false);
    }

    /** 主控蒸汽罐：条 + 大罐 + 数值行（罐本体点击/悬停提示由 FluidSlot 自带）。 */
    private static void bindSteamTank(UI ui, MBDMachine machine, String traitName) {
        FluidTankCapabilityTrait steam = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, traitName);
        UiBind.bindBar(ui, MachineUiBuilder.STEAM_BAR,
                () -> steam == null ? 0 : (int) Math.min(Integer.MAX_VALUE, steam.storages[0].getFluidAmount()),
                () -> steam == null ? 0 : (int) Math.min(Integer.MAX_VALUE, steam.storages[0].getCapacity()));
        UiBind.bindHoverLines(ui, MachineUiBuilder.STEAM_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_STEAM, new IntSupplier[]{
                () -> steam == null ? 0 : (int) Math.min(Integer.MAX_VALUE, steam.storages[0].getFluidAmount()),
                () -> steam == null ? 0 : (int) Math.min(Integer.MAX_VALUE, steam.storages[0].getCapacity()),
        }, v -> Component.translatable("gui.new_horizoncore.row.steam",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        if (steam != null) {
            UiBind.bindFluidSlots(ui, MachineUiBuilder.STEAM_PREFIX, List.of(steam.storages[0]));
        } else {
            UiBind.bindFluidSlots(ui, MachineUiBuilder.STEAM_PREFIX, List.of());
        }
    }

    // ═══════════════ CSP 汽轮机 ═══════════════

    private static void cspTurbine(UI ui, MBDMachine machine) {
        // 机内发电缓冲
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, CspTurbineMachine.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 蒸汽进口（接口上的罐，可能 2 个：求和展示）
        List<FluidStorage> steam = UiBind.fluidTanks(machine, NHMvPorts.FLUID_IN);
        UiBind.bindFluidSlots(ui, MachineUiBuilder.STEAM_PREFIX, steam);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_STEAM, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, fluidAmount(steam)),
                () -> (int) Math.min(Integer.MAX_VALUE, fluidCapacity(steam)),
        }, v -> Component.translatable("gui.new_horizoncore.row.steam",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 输出口合计
        bindOutRow(ui, machine, NHMvPorts.ENERGY_OUT);
    }

    // ═══════════════ 太阳能阵列 ═══════════════

    private static void solarArray(UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, SolarArrayMachine.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 当前功率：两端都能用本地光照算，不需要同步
        UiBind.bindLocalRow(ui, MachineUiBuilder.ROW_POWER, () ->
                Component.translatable("gui.new_horizoncore.row.power",
                        machine.getLevel() == null ? 0
                                : SolarArrayMachine.fePerTick(machine.getLevel(), machine.getPos())));
        bindOutRow(ui, machine, NHMvPorts.ENERGY_OUT);
        // 旧说明文字保留在最后一行
        UiBind.bindLocalRow(ui, MachineUiBuilder.ROW_HINT, () ->
                Component.translatable("gui.new_horizoncore.solar_array.hint"));
    }

    // ═══════════════ 单方块高级系列 ═══════════════

    /**
     * 高级激光切割器 / 车床 / 冲压机：单方块，槽位全在主控 trait 上。
     *
     * @param withFluidChem 激光切割器才有流体/化学品槽
     */
    private static void advancedSingleblock(UI ui, MBDMachine machine,
                                            boolean withFluidChem) {
        // 能量条 + 行
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 进度行
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        // 物品进/出（主控 trait）
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_ITEMS_IN,
                MachineUiBuilder.ITEM_IN_PREFIX);
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_ITEMS_OUT,
                MachineUiBuilder.ITEM_OUT_PREFIX);
        if (withFluidChem) {
            // 化学品槽（氢氟酸走 Mekanism 通道）
            com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait chem =
                    UiBind.controllerTrait(machine,
                            com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait.class,
                            AdvancedCircuitMachines.TRAIT_CHEM);
            UiBind.bindChemSlots(ui, MachineUiBuilder.CHEM_PREFIX,
                    chem == null ? List.of() : List.of(chem));
            // 流体进/出（主控罐）
            FluidTankCapabilityTrait fin = UiBind.controllerTrait(
                    machine, FluidTankCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_FLUID_IN);
            UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                    fin == null ? List.of() : List.of(fin.storages[0]));
            FluidTankCapabilityTrait fout = UiBind.controllerTrait(
                    machine, FluidTankCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_FLUID_OUT);
            UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX,
                    fout == null ? List.of() : List.of(fout.storages[0]));
        } else {
            UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX, List.of());
            UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX, List.of());
        }
        // 模具槽（冲压机，基础/高级通用）：不消耗，玩家放一次反复用
        String path = machine.getDefinition().id().getPath();
        if ("advanced_press".equals(path) || "basic_press".equals(path)) {
            bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_MOLD,
                    MachineUiBuilder.MOLD_PREFIX);
        } else {
            // 其他两台隐藏多余模板槽位（保持模板一致防止绑定错位）
            UiBind.bindItemSlots(ui, MachineUiBuilder.MOLD_PREFIX, List.of());
        }
    }

    // ═══════════════ 电弧炉（基础/高级，2026-12-11）═══════════════

    /** 电弧炉：物品进×3 + 物品出×3 + 流体格×3（主控单罐 3 格），单方块。 */
    private static void arcFurnace(UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_ITEMS_IN,
                MachineUiBuilder.ITEM_IN_PREFIX);
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_ITEMS_OUT,
                MachineUiBuilder.ITEM_OUT_PREFIX);
        FluidTankCapabilityTrait fin = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_FLUID_IN);
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                fin == null ? List.of() : java.util.Arrays.asList(fin.storages));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX, List.of());
    }

    // ═══════════════ 高级流体固化机（2026-12-11）═══════════════

    /**
     * 高级流体固化机：模具槽 + 产物槽 + 流体/化学品仓（二选一）+ 能量 + 进度。
     * 布局语义对齐基础固化机 Panel（模具 / 产物 / 液量 / 能量 / 状态文字）。
     */
    private static void fluidSolidifier(UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        // 模具槽（GUI 专用，不消耗）+ 产物槽
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_MOLD,
                MachineUiBuilder.MOLD_PREFIX);
        bindControllerItems(ui, machine, AdvancedCircuitMachines.TRAIT_ITEMS_OUT,
                MachineUiBuilder.ITEM_OUT_PREFIX);
        // 流体仓（基础固化机语义：流体 / 化学品同一仓二选一）
        FluidTankCapabilityTrait fin = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, AdvancedCircuitMachines.TRAIT_FLUID_IN);
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                fin == null ? List.of() : List.of(fin.storages[0]));
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_OUT_PREFIX, List.of());
        // 化学品仓（TFE 走 Mekanism 通道）
        com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait chem =
                UiBind.controllerTrait(machine,
                        com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait.class,
                        AdvancedCircuitMachines.TRAIT_CHEM);
        UiBind.bindChemSlots(ui, MachineUiBuilder.CHEM_PREFIX,
                chem == null ? List.of() : List.of(chem));
    }

    /** 灌装器（基础/高级同布局）：能量条 | 流体槽 + 化学品槽 | 物品进 → 箭头 → 物品出。 */
    private static void fillingMachine(UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait fe = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, FillingMachine.TRAIT_ENERGY);
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored());
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> fe == null ? 0 : fe.storage.getEnergyStored(),
                () -> fe == null ? 0 : fe.storage.getMaxEnergyStored(),
        }, v -> Component.translatable("gui.new_horizoncore.row.buffer",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        UiBind.bindRow(ui, MachineUiBuilder.ROW_PROGRESS, new IntSupplier[]{
                () -> progressPercent(machine),
        }, v -> Component.translatable("gui.new_horizoncore.row.progress", v[0]));
        // 物品进 / 出
        bindControllerItems(ui, machine, FillingMachine.TRAIT_ITEM_IN,
                MachineUiBuilder.ITEM_IN_PREFIX);
        bindControllerItems(ui, machine, FillingMachine.TRAIT_ITEM_OUT,
                MachineUiBuilder.ITEM_OUT_PREFIX);
        // 流体槽（氧气两种来路之一）
        FluidTankCapabilityTrait fin = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, FillingMachine.TRAIT_FLUID_IN);
        UiBind.bindFluidSlots(ui, MachineUiBuilder.FLUID_IN_PREFIX,
                fin == null ? List.of() : List.of(fin.storages[0]));
        // 化学品槽（MEK 氧气）
        com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait chem =
                UiBind.controllerTrait(machine,
                        com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait.class,
                        FillingMachine.TRAIT_CHEM_IN);
        UiBind.bindChemSlots(ui, MachineUiBuilder.CHEM_PREFIX,
                chem == null ? List.of() : List.of(chem));
    }

    /** 主控自身物品 trait → 槽位（单方块版，trait 名不同）。 */
    private static void bindControllerItems(UI ui, MBDMachine machine, String traitName,
                                            String prefix) {
        com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait trait =
                UiBind.controllerTrait(machine,
                        com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait.class, traitName);
        UiBind.bindItemSlots(ui, prefix, trait == null ? List.of() : List.of(trait));
    }

    // ═══════════════ 复用小件 ═══════════════

    /** 能量口合计：条（可选）+ 数值行。 */
    private static void bindEnergyPorts(UI ui, MBDMachine machine,
                                        ResourceLocation portId, boolean withBar) {
        List<ForgeEnergyCapabilityTrait> ports = UiBind.energyTraits(machine, portId);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_ENERGY, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(ports)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(ports)),
        }, v -> Component.translatable("gui.new_horizoncore.row.energy_port",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        if (!withBar) {
            return;
        }
        UiBind.bindBar(ui, MachineUiBuilder.ENERGY_BAR,
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(ports)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(ports)));
        UiBind.bindHoverLines(ui, MachineUiBuilder.ENERGY_BAR);
        UiBind.bindTooltip(ui, MachineUiBuilder.ENERGY_BAR, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(ports)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(ports)),
        }, v -> List.of(Component.translatable("gui.new_horizoncore.row.energy_port",
                UiBind.fmt(v[0]), UiBind.fmt(v[1]))));
    }

    /** 输出口合计行（无数值行条）。 */
    private static void bindOutRow(UI ui, MBDMachine machine, ResourceLocation portId) {
        List<ForgeEnergyCapabilityTrait> ports = UiBind.energyTraits(machine, portId);
        UiBind.bindRow(ui, MachineUiBuilder.ROW_OUT, new IntSupplier[]{
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(ports)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(ports)),
        }, v -> v[1] <= 0
                ? Component.translatable("gui.new_horizoncore.row.out.none")
                : Component.translatable("gui.new_horizoncore.row.out",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));
    }

    private static int progressPercent(MBDMachine machine) {
        RecipeLogic logic = machine.getRecipeLogic();
        return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
    }

    private static long fluidAmount(List<FluidStorage> tanks) {
        long sum = 0L;
        for (FluidStorage tank : tanks) {
            sum += tank.getFluidAmount();
        }
        return sum;
    }

    private static long fluidCapacity(List<FluidStorage> tanks) {
        long sum = 0L;
        for (FluidStorage tank : tanks) {
            sum += tank.getCapacity();
        }
        return sum;
    }
}
