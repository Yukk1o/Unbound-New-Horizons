package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigPartSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import java.util.function.Consumer;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * LV 通用接口族（2026-12-11 用户定稿）：性能 = MV 接口族的 <b>一半</b>，
 * 服务 LV 阶段的多方块机器（HTR 迁移等）。
 *
 * <p><b>架构铁律</b>（同 {@link NHMvPorts}）：LV 多方块一律复用这一套，
 * 不许单独注册自己的接口。
 *
 * <p>8 个方块（容量全部 = MV ÷ 2）：
 * <ul>
 *   <li>{@code lv_item_port_in} / {@code lv_item_port_out} —— 物品，各 <b>4 格</b>（单格 32）</li>
 *   <li>{@code lv_fluid_port_in} / {@code lv_fluid_port_out} —— 流体，各 <b>8B</b>（8000mB）</li>
 *   <li>{@code lv_energy_port_in} / {@code lv_energy_port_out} —— FE，各 <b>0.5M FE</b>（4096/t）</li>
 *   <li>{@code lv_chemical_port_in} / {@code lv_chemical_port_out} —— Mek 气体，
 *       各 <b>2 罐 × 1200mB</b></li>
 * </ul>
 *
 * <p><b>外观</b>（2026-12-11 用户定稿）：机体 = 现代化机器外壳材质；
 * 接口面板 = GT 原版透明叠加层（gtceu overlay/machine）——
 * 物品=橙色括号（overlay_item_hatch_input/output）、流体=蓝色括号
 * （overlay_fluid_hatch_input/output）、能量=绿框/红框（overlay_energy_1a_in/out）；
 * 化学品 GT 没有，沿用我们自制的浅绿括号+蓝/红芯设计（从 MV 化学口提取）。
 *
 * <p><b>能量口自动流转</b>与 MV 相同：内部 autoIO 一律 OUT（主动推给相邻），
 * 对外 capabilityIO 保持 io；见 {@link NHMvPorts} 注释（字节码已核实）。
 *
 * <p><b>朝向铁律</b>：{@code NON_Y_AXIS}（NONE 会让结构校验抛异常，方块消失）。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class NHLvPorts {

    /** 物品输入口（4 格 × 32）。 */
    public static final ResourceLocation ITEM_IN = rl("lv_item_port_in");
    /** 物品输出口（4 格 × 32）。 */
    public static final ResourceLocation ITEM_OUT = rl("lv_item_port_out");
    /** 流体输入口（8B）。 */
    public static final ResourceLocation FLUID_IN = rl("lv_fluid_port_in");
    /** 流体输出口（8B）。 */
    public static final ResourceLocation FLUID_OUT = rl("lv_fluid_port_out");
    /** 电源输入口（0.5M FE）。 */
    public static final ResourceLocation ENERGY_IN = rl("lv_energy_port_in");
    /** 电源输出口（0.5M FE）。 */
    public static final ResourceLocation ENERGY_OUT = rl("lv_energy_port_out");
    /** 化学品输入口（Mek 气体，2 罐）。 */
    public static final ResourceLocation CHEM_IN = rl("lv_chemical_port_in");
    /** 化学品输出口（Mek 气体，2 罐）。 */
    public static final ResourceLocation CHEM_OUT = rl("lv_chemical_port_out");

    /** 物品格数：LV 定稿 4 格（MV 为 6 格）。 */
    public static final int ITEM_SLOTS = 4;
    /** 单格堆叠上限：MV 64 的一半。 */
    public static final int SLOT_LIMIT = 32;
    /** 流体容量 8B = 8000mB（MV 16B 的一半）。 */
    public static final int FLUID_CAPACITY = 8_000;
    /** 能量容量 0.5M FE（MV 1M 的一半）。 */
    public static final int ENERGY_CAPACITY = 500_000;
    /** 能量口每 tick 传输上限：MV 8192 的一半。 */
    public static final int ENERGY_RATE = 4_096;
    /** 化学品口罐数：与 MV 相同 2 罐。 */
    public static final int CHEM_TANKS = 2;
    /** 单罐容量：MV 2400mB 的一半。 */
    public static final long CHEM_CAPACITY = 1_200L;

    /** 目标创造页：unbound 自带的「UNBOUND-新视野：设备」。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private NHLvPorts() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(itemPort(ITEM_IN, IO.IN));
        event.register(itemPort(ITEM_OUT, IO.OUT));
        event.register(fluidPort(FLUID_IN, IO.IN));
        event.register(fluidPort(FLUID_OUT, IO.OUT));
        event.register(energyPort(ENERGY_IN, IO.IN));
        event.register(energyPort(ENERGY_OUT, IO.OUT));
        event.register(chemicalPort(CHEM_IN, IO.IN));
        event.register(chemicalPort(CHEM_OUT, IO.OUT));
    }

    // ---------------- 三种接口（骨架与 NHMvPorts 一致，容量减半） ----------------

    /** 物品接口：4 格 × 32。 */
    private static MBDMachineDefinition itemPort(ResourceLocation id, IO io) {
        return machine(id, settings -> {
            ItemSlotCapabilityTraitDefinition items = new ItemSlotCapabilityTraitDefinition();
            items.setName("port_items");
            items.setSlotSize(ITEM_SLOTS);
            items.setSlotLimit(SLOT_LIMIT);
            items.setRecipeHandlerIO(io);
            items.getCapabilityIO().setAllIO(io);
            items.setGuiIO(IO.BOTH);
            if (io == IO.OUT) {
                // 2026-12-15：输出口主动外推（同 MV，修复「输出口不会自动输出」）。
                ToggleAutoIO autoIO = items.getAutoIO();
                autoIO.setAllIO(IO.OUT);
                autoIO.setInterval(1);
                autoIO.setEnable(true);
            }
            settings.addTraitDefinition(items);
        });
    }

    /** 流体接口：8B 单罐。 */
    private static MBDMachineDefinition fluidPort(ResourceLocation id, IO io) {
        return machine(id, settings -> {
            FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
            fluid.setName("port_fluid");
            fluid.setTankSize(1);
            fluid.setCapacity(FLUID_CAPACITY);
            fluid.setRecipeHandlerIO(io);
            fluid.getCapabilityIO().setAllIO(io);
            fluid.setGuiIO(IO.BOTH);
            if (io == IO.OUT) {
                ToggleAutoIO autoIO = fluid.getAutoIO();
                autoIO.setAllIO(IO.OUT);
                autoIO.setInterval(1);
                autoIO.setEnable(true);
            }
            settings.addTraitDefinition(fluid);
        });
    }

    /**
     * 电源接口：0.5M FE 缓冲、4096/t。内部 autoIO 一律 OUT（主动推给相邻），
     * 对外 capabilityIO 保持 io —— 语义同 {@link NHMvPorts#energyPort}（已核实字节码）。
     */
    private static MBDMachineDefinition energyPort(ResourceLocation id, IO io) {
        final IO internal = IO.OUT;
        return machine(id, settings -> {
            ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
            energy.setName("port_energy");
            energy.setCapacity(ENERGY_CAPACITY);
            energy.setMaxReceive(ENERGY_RATE);
            energy.setMaxExtract(ENERGY_RATE);
            energy.setRecipeHandlerIO(io);
            energy.getCapabilityIO().setAllIO(io);
            energy.setGuiIO(IO.BOTH);
            energy.getAutoIO().setEnable(true);
            energy.getAutoIO().setAllIO(internal);
            settings.addTraitDefinition(energy);
        });
    }

    /** 化学品接口：Mek 气体 2 罐 × 1200mB，罐间互斥（同 MV 机制）。 */
    private static MBDMachineDefinition chemicalPort(ResourceLocation id, IO io) {
        return machine(id, settings -> {
            ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
            chem.setName("port_chemical");
            chem.setTankSize(CHEM_TANKS);
            chem.setCapacity(CHEM_CAPACITY);
            chem.setAllowSameChemicals(false);
            chem.setRecipeHandlerIO(io);
            chem.getCapabilityIO().setAllIO(io);
            chem.setGuiIO(IO.BOTH);
            if (io == IO.OUT) {
                ToggleAutoIO autoIO = chem.getAutoIO();
                autoIO.setAllIO(IO.OUT);
                autoIO.setInterval(1);
                autoIO.setEnable(true);
            }
            settings.addTraitDefinition(chem);
        });
    }

    // ---------------- 公共装配（同 NHMvPorts.machine） ----------------
    private static MBDMachineDefinition machine(ResourceLocation id, Consumer<ConfigMachineSettings> traits) {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath(
                        NewHorizonCore.MODID, "block/" + id.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(false)
                .build();
        traits.accept(settings);

        ConfigPartSettings partSettings = ConfigPartSettings.builder()
                .enable(true)
                .canShare(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .partSettings(() -> partSettings)
                .build();
    }
}
