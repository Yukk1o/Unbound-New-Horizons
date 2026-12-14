package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「高级系列」三台单方块机器（2026-12-11 用户定稿，MBD2 注册）。
 *
 * <p>三台共用一套骨架（主控即整机、trait 挂主控、六面通能力），都是
 * {@link CombustionEngineMachine} 同款单方块做法；机身材质统一用
 * 高级现代化机器外壳（kubejs:elite_machine_casing）。
 *
 * <ul>
 *   <li><b>高级激光切割器</b> {@code advanced_laser_cutter}：
 *       拥有基础激光雕刻机的全部配方（由 server 脚本运行时镜像），正面窗口
 *       直接沿用激光雕刻机的开窗 + 工作动画；新晶圆（外延/SOI，T3 实装）走这台。
 *       任意角度物品/流体/化学品/FE 输入。</li>
 *   <li><b>高级车床</b> {@code advanced_lathe}：
 *       处理新电路板流程中的牵拉/拉长类配方（直拉单晶等，配方随 T3 添加）。
 *       任意角度物品/FE 输入。</li>
 *   <li><b>高级冲压机</b> {@code advanced_press}：
 *       拥有基础通用冲压机的全部配方（运行时镜像），正面窗口沿用基础冲压机；
 *       带独立<b>模具槽</b>（配方里模具 chance=0：必配但不消耗，官方字段语义已核实）。
 *       任意角度物品/FE 输入。</li>
 * </ul>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class AdvancedCircuitMachines {

    // ── 机器 id ────────────────────────────────────────────────────────────
    public static final ResourceLocation LASER_ID = rl("advanced_laser_cutter");
    public static final ResourceLocation LATHE_ID = rl("advanced_lathe");
    public static final ResourceLocation PRESS_ID = rl("advanced_press");

    // ── 配方类型 ───────────────────────────────────────────────────────────
    public static final ResourceLocation LASER_RECIPE = rl("advanced_laser_cutting");
    public static final ResourceLocation LATHE_RECIPE = rl("advanced_lathe");
    public static final ResourceLocation PRESS_RECIPE = rl("advanced_pressing");

    // ── trait 名（GUI 绑定按名字取）────────────────────────────────────────
    public static final String TRAIT_ITEMS_IN = "items_in";
    public static final String TRAIT_ITEMS_OUT = "items_out";
    public static final String TRAIT_MOLD = "mold";
    public static final String TRAIT_FLUID_IN = "fluid_in";
    public static final String TRAIT_FLUID_OUT = "fluid_out";
    public static final String TRAIT_CHEM = "chemical_in";
    public static final String TRAIT_ENERGY = "energy";

    /** 单方块机内缓冲：对齐高级装配机 150,000 FE（同等级储电量，2026-12-11 定稿）。 */
    public static final int FE_CAPACITY = 150_000;
    /** 外部灌电上限：对齐高级装配机 5120 FE/t。 */
    public static final int FE_MAX_IN = 5120;

    /** 创造页：UNBOUND-新视野：设备。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private AdvancedCircuitMachines() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    // ── 注册 ───────────────────────────────────────────────────────────────

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(laserCutter());
        event.register(lathe());
        event.register(press());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // JEI 页：物品进 + 化学品进 + 流体进出 → 物品出（缺区自动收窄）
        event.register(new MBDRecipeType(LASER_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 1, 1, 0))));
        event.register(new MBDRecipeType(LATHE_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 2, 0, 0, 0, 0))));
        // 模具 chance=0 不消耗，JEI 页只显示成品输出（模具槽在机器 GUI 里）
        event.register(new MBDRecipeType(PRESS_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(2, 1, 0, 0, 0, 0))));
    }

    // ── 公共骨架 ───────────────────────────────────────────────────────────

    /** 单方块机器定义骨架：主控即整机，方块模型 + working 态换工作贴图。（基础系列复用） */
    static MBDMachineDefinition.Builder baseBuilder(ResourceLocation id, String model,
                                                    boolean withWorkingModel,
                                                    String... tooltipKeys) {
        MachineState rootState;
        if (withWorkingModel) {
            rootState = MachineState.baseBuilder()
                    .modelRenderer(rl("block/" + model))
                    .shape(Shapes.block())
                    .lightLevel(0)
                    .child("working", working -> working
                            .modelRenderer(rl("block/" + model + "_active"))
                            .lightLevel(7))
                    .build();
        } else {
            rootState = MachineState.baseBuilder()
                    .modelRenderer(rl("block/" + model))
                    .shape(Shapes.block())
                    .lightLevel(0)
                    .build();
        }

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // 铁律（见内燃机注释）：只允许水平朝向，否则 RelativeDirection 崩
                        .rotationState(RotationState.NON_Y_AXIS)
                        .canOcclude(false)
                        .destroyTime(5.0F)
                        .explosionResistance(10.0F)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .useBlockLight(true)
                        .isGui3d(true)
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(java.util.Arrays.stream(tooltipKeys)
                                .<Component>map(Component::translatable)
                                .toList())
                        .build())
                .machineSettings(() -> settings);
    }

    /** 能量输入 trait：六面任意角度灌电。容量/进电上限按等级传参（基础 100k/2048，高级 150k/5120）。 */
    static ForgeEnergyCapabilityTraitDefinition energyIn(int capacity, int maxIn) {
        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName(TRAIT_ENERGY);
        energy.setCapacity(capacity);
        energy.setMaxReceive(maxIn);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.setGuiIO(IO.NONE);
        energy.getCapabilityIO().setAllIO(IO.IN);
        return energy;
    }

    /** 物品输入 trait：六面任意角度可塞（管道/漏斗都行）。 */
    static ItemSlotCapabilityTraitDefinition itemsIn(int slots) {
        ItemSlotCapabilityTraitDefinition items = new ItemSlotCapabilityTraitDefinition();
        items.setName(TRAIT_ITEMS_IN);
        items.setSlotSize(slots);
        items.setDropItems(true);
        items.setRecipeHandlerIO(IO.IN);
        items.setGuiIO(IO.BOTH);
        items.getCapabilityIO().setAllIO(IO.IN);
        return items;
    }

    /** 物品输出 trait：六面任意角度可抽 + 每 tick 主动外推。 */
    static ItemSlotCapabilityTraitDefinition itemsOut(int slots) {
        ItemSlotCapabilityTraitDefinition items = new ItemSlotCapabilityTraitDefinition();
        items.setName(TRAIT_ITEMS_OUT);
        items.setSlotSize(slots);
        items.setDropItems(true);
        items.setRecipeHandlerIO(IO.OUT);
        items.setGuiIO(IO.BOTH);
        items.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO autoIO = items.getAutoIO();
        autoIO.setAllIO(IO.OUT);
        autoIO.setInterval(1);
        autoIO.setEnable(true);
        return items;
    }

    /** 流体输入 trait：六面任意角度。 */
    static FluidTankCapabilityTraitDefinition fluidIn(int tanks) {
        FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName(TRAIT_FLUID_IN);
        fluid.setTankSize(tanks);
        fluid.setCapacity(8_000);
        fluid.setRecipeHandlerIO(IO.IN);
        fluid.setGuiIO(IO.BOTH);
        fluid.getCapabilityIO().setAllIO(IO.IN);
        return fluid;
    }

    /** 流体输出 trait：六面任意角度 + 主动外推。 */
    static FluidTankCapabilityTraitDefinition fluidOut(int tanks) {
        FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName(TRAIT_FLUID_OUT);
        fluid.setTankSize(tanks);
        fluid.setCapacity(8_000);
        fluid.setRecipeHandlerIO(IO.OUT);
        fluid.setGuiIO(IO.BOTH);
        fluid.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO autoIO = fluid.getAutoIO();
        autoIO.setAllIO(IO.OUT);
        autoIO.setInterval(1);
        autoIO.setEnable(true);
        return fluid;
    }

    /** 化学品输入 trait（Mekanism 通道，如氢氟酸）：六面任意角度。 */
    static ChemicalTankCapabilityTraitDefinition chemIn() {
        ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
        chem.setName(TRAIT_CHEM);
        chem.setTankSize(1);
        chem.setCapacity(16_000L);
        chem.setRecipeHandlerIO(IO.IN);
        chem.setGuiIO(IO.BOTH);
        chem.getCapabilityIO().setAllIO(IO.IN);
        return chem;
    }

    static ConfigRecipeLogicSettings recipeLogic(ResourceLocation type) {
        return ConfigRecipeLogicSettings.builder()
                .recipeType(type)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();
    }

    // ── 1. 高级激光切割器 ──────────────────────────────────────────────────

    private static MBDMachineDefinition laserCutter() {
        MBDMachineDefinition.Builder builder = baseBuilder(LASER_ID, "advanced_laser_cutter",
                true,
                "tooltip.new_horizoncore.advanced_laser_cutter.line1",
                "tooltip.new_horizoncore.advanced_laser_cutter.line2",
                "tooltip.new_horizoncore.advanced_laser_cutter.line3",
                "tooltip.new_horizoncore.advanced_laser_cutter.line4",
                "tooltip.new_horizoncore.advanced_laser_cutter.line5");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.advancedLaserCutter())
                .build();
        settings.addTraitDefinition(itemsIn(3));
        settings.addTraitDefinition(itemsOut(3));
        settings.addTraitDefinition(fluidIn(1));
        settings.addTraitDefinition(fluidOut(1));
        settings.addTraitDefinition(chemIn());
        settings.addTraitDefinition(energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic(LASER_RECIPE));
        return builder.build();
    }

    // ── 2. 高级车床 ────────────────────────────────────────────────────────

    private static MBDMachineDefinition lathe() {
        MBDMachineDefinition.Builder builder = baseBuilder(LATHE_ID, "advanced_lathe",
                true,
                "tooltip.new_horizoncore.advanced_lathe.line1",
                "tooltip.new_horizoncore.advanced_lathe.line2",
                "tooltip.new_horizoncore.advanced_lathe.line3");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.advancedLathe())
                .build();
        settings.addTraitDefinition(itemsIn(3));
        settings.addTraitDefinition(itemsOut(3));
        settings.addTraitDefinition(energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic(LATHE_RECIPE));
        return builder.build();
    }

    // ── 3. 高级冲压机 ──────────────────────────────────────────────────────

    private static MBDMachineDefinition press() {
        MBDMachineDefinition.Builder builder = baseBuilder(PRESS_ID, "advanced_press",
                true,
                "tooltip.new_horizoncore.advanced_press.line1",
                "tooltip.new_horizoncore.advanced_press.line2",
                "tooltip.new_horizoncore.advanced_press.line3",
                "tooltip.new_horizoncore.advanced_press.line4");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.advancedPress())
                .build();
        settings.addTraitDefinition(itemsIn(3));
        settings.addTraitDefinition(moldSlot());
        settings.addTraitDefinition(itemsOut(3));
        settings.addTraitDefinition(energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic(PRESS_RECIPE));
        return builder.build();
    }

    /**
     * 模具槽：仅 GUI 可放入取出（对外能力全关，管道/漏斗碰不到）；
     * 配方侧当输入用（模具 chance=0 不消耗，见 server 脚本镜像逻辑）。
     */
    static ItemSlotCapabilityTraitDefinition moldSlot() {
        ItemSlotCapabilityTraitDefinition mold = new ItemSlotCapabilityTraitDefinition();
        mold.setName(TRAIT_MOLD);
        mold.setSlotSize(1);
        mold.setDropItems(true);
        mold.setRecipeHandlerIO(IO.IN);
        mold.setGuiIO(IO.BOTH);
        mold.getCapabilityIO().setAllIO(IO.NONE);
        return mold;
    }
}
