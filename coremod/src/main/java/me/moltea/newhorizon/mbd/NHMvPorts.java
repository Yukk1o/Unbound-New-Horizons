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
 * MV 通用接口族（2026-12-09 用户定稿：<b>只有这一套</b>）。
 *
 * <p><b>架构铁律（用户反复强调）</b>：MBD2 的多方块机器<b>一律复用这一套接口</b>，
 * 任何机器都<b>不许</b>再单独注册自己的进料/出料/能量口。新机器只要在这些方块里
 * 选几个摆进 pattern 即可。
 *
 * <p>8 个方块：
 * <ul>
 *   <li>{@code mv_item_port_in} / {@code mv_item_port_out} —— 物品，各 <b>6 格</b>（单格 64）</li>
 *   <li>{@code mv_fluid_port_in} / {@code mv_fluid_port_out} —— 流体，各 <b>16B</b>（16000mB）</li>
 *   <li>{@code mv_energy_port_in} / {@code mv_energy_port_out} —— FE，各 <b>1M FE</b>（1000000）</li>
 *   <li>{@code mv_chemical_port_in} / {@code mv_chemical_port_out} —— Mek 气体，
 *       各 <b>2 罐 × 2400mB</b>（一罐氢一罐氧，做燃料电池/化工用）</li>
 * </ul>
 *
 * <p><b>为什么不用为每台机器写代理</b>：MBD2 里 part 上的 trait 属于整个多方块，
 * 控制器的配方逻辑能直接用这些容器；所以接口只要挂标准 trait，就能服务任何机器。
 *
 * <p><b>能量口的自动流转</b>：{@code ForgeEnergyCapabilityTrait} 自带 autoIO，
 * 语义已从字节码核实 ——
 * <ul>
 *   <li>{@code autoIO = IN}：从相邻方块 {@code extractEnergy(maxReceive)} 抽进自己；</li>
 *   <li>{@code autoIO = OUT}：把自己 {@code extractEnergy(maxExtract)} 推给相邻方块。</li>
 * </ul>
 * 所以<b>电源输出口</b>内部方向必须是 {@code IN}（从机器抽电进自己的 1M 缓冲，
 * 玩家/线缆再从它抽），<b>电源输入口</b>内部方向必须是 {@code OUT}（玩家灌进它、它供给机器）。
 * 对外 capabilityIO 与内部 autoIO 相反，才能做到「输出口只出不进、输入口只进不出」。
 *
 * <p><b>GUI</b>：全部接口 {@code hasUI(false)} —— 2026-12-09 用户要求删除这些接口能打开的界面。
 * 接口只做吞吐，不做手动搬运；里面的格子 / 罐 / 电量条不再提供 UI 入口。
 * 能力 trait 仍然照常注册，管道 / 线缆 / 多方块结构照常工作。
 *
 * <p><b>朝向铁律</b>：必须 {@code NON_Y_AXIS}。{@code NONE} 会让方块没有 facing、
 * MBD 内部退化成 UP，结构校验 {@code getCounterClockWise(UP)} 抛异常 → onLoad 中断、方块消失。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class NHMvPorts {

    /** 物品输入口（6 格）。 */
    public static final ResourceLocation ITEM_IN = rl("mv_item_port_in");
    /** 物品输出口（6 格）。 */
    public static final ResourceLocation ITEM_OUT = rl("mv_item_port_out");
    /** 流体输入口（16B）。 */
    public static final ResourceLocation FLUID_IN = rl("mv_fluid_port_in");
    /** 流体输出口（16B）。 */
    public static final ResourceLocation FLUID_OUT = rl("mv_fluid_port_out");
    /** 电源输入口（1M FE）。 */
    public static final ResourceLocation ENERGY_IN = rl("mv_energy_port_in");
    /** 电源输出口（1M FE）。 */
    public static final ResourceLocation ENERGY_OUT = rl("mv_energy_port_out");
    /** 化学品输入口（Mek 气体，2 罐）。 */
    public static final ResourceLocation CHEM_IN = rl("mv_chemical_port_in");
    /** 化学品输出口（Mek 气体，2 罐）。 */
    public static final ResourceLocation CHEM_OUT = rl("mv_chemical_port_out");

    // ── T1 变电站专属能源口（2026-12-10）──────────────────────────────────
    //   容量 15 MFE / 输入 15 MFE·t⁻¹ / 输出 8 MFE·t⁻¹（用户定稿）
    /** T1 变电站能源入口（15 MFE 缓冲，15 MFE/t 输入）。 */
    public static final ResourceLocation T1_ENERGY_IN = rl("t1_substation_energy_in");
    /** T1 变电站能源输出口（15 MFE 缓冲，8 MFE/t 输出）。 */
    public static final ResourceLocation T1_ENERGY_OUT = rl("t1_substation_energy_out");
    /** T1 接口自身缓冲 15 MFE。 */
    public static final int T1_PORT_CAPACITY = 15_000_000;
    /** T1 输入速率 15 MFE/t。 */
    public static final int T1_IN_RATE = 15_000_000;
    /** T1 输出速率 8 MFE/t。 */
    public static final int T1_OUT_RATE = 8_000_000;


    /** 物品格数（用户定稿 6）。 */
    public static final int ITEM_SLOTS = 6;
    /** 单格堆叠上限。 */
    public static final int SLOT_LIMIT = 64;
    /** 流体容量 16B = 16000mB（用户定稿）。 */
    public static final int FLUID_CAPACITY = 16_000;
    /** 能量容量 1M FE（用户定稿）。 */
    public static final int ENERGY_CAPACITY = 1_000_000;
    /** 能量口每 tick 传输上限：MV 级大电流，够喂 8 台 512FE/t 机器。 */
    public static final int ENERGY_RATE = 8_192;
    /** 化学品口罐数（氢 / 氧各一罐，同口可同时接两条气管）。 */
    public static final int CHEM_TANKS = 2;
    /** 单罐容量：对齐 Mek 气体罐 2400mB，玩家加罐即扩容。 */
    public static final long CHEM_CAPACITY = 2_400L;

    /** 目标创造页：unbound 自带的「UNBOUND-新视野：设备」。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private NHMvPorts() {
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
        event.register(energyPort(T1_ENERGY_IN, IO.IN, T1_PORT_CAPACITY, T1_IN_RATE, 0));
        event.register(energyPort(T1_ENERGY_OUT, IO.OUT, T1_PORT_CAPACITY, 0, T1_OUT_RATE));
    }

    // ---------------- 三种接口 ----------------

    /** 物品接口：6 格，管道塞得进 / 抽得出，方向由 io 决定。 */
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
                // 2026-12-15 用户反馈「部分输出口不会自动输出」：输出口必须主动外推，不能只靠相邻方块来抽。
                ToggleAutoIO autoIO = items.getAutoIO();
                autoIO.setAllIO(IO.OUT);
                autoIO.setInterval(1);
                autoIO.setEnable(true);
            }
            settings.addTraitDefinition(items);
        });
    }

    /** 流体接口：16B，一个罐。 */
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
     * 电源接口：1M FE 缓冲。
     *
     * <p>对外 {@code capabilityIO = io}（输入口只许别人灌、输出口只许别人抽）；
     * 内部 autoIO 取反 —— 输出口从相邻机器抽电、输入口把电推给相邻机器。
     * 这是 MBD2 {@code handleAutoIO} 的既定语义（已核实字节码），不是猜的。
     */
    private static MBDMachineDefinition energyPort(ResourceLocation id, IO io) {
        return energyPort(id, io, ENERGY_CAPACITY, ENERGY_RATE, ENERGY_RATE);
    }

    /** 参数化电源接口：容量 / 进 / 出分开给（T1 变电站要 15 MFE 容量、8 MFE/t 输出）。 */
    private static MBDMachineDefinition energyPort(ResourceLocation id, IO io,
                                                   int capacity, int receive, int extract) {
        // 2026-12-10 22:00 用户定稿：**所有能源口一律主动输出**
        //   输入口：外部灌进来 → 主动推给相邻方块（并入机器/主池）
        //   输出口：从本机拿到电后 → 主动推给相邻方块（贴着就送电，不必等别人来抽）
        //   capabilityIO 仍保持 io（输入口只许别人灌、输出口只许别人抽），
        //   所以「主动推」与「被动可抽」两条路同时成立。
        final IO internal = IO.OUT;
        return machine(id, settings -> {
            ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
            energy.setName("port_energy");
            energy.setCapacity(capacity);
            energy.setMaxReceive(receive);
            energy.setMaxExtract(extract);
            energy.setRecipeHandlerIO(io);
            energy.getCapabilityIO().setAllIO(io);
            energy.setGuiIO(IO.BOTH);
            energy.getAutoIO().setEnable(true);
            energy.getAutoIO().setAllIO(internal);
            settings.addTraitDefinition(energy);
        });
    }

    /**
     * 化学品接口：Mek 气体，2 罐 × 2400mB（一罐氢、一罐氧就能同时接两条气管）。
     *
     * <p>为什么必须是 2 罐且 {@code allowSameChemicals=false}：Mek 的气管一次只灌一种气体，
     * 两罐互斥时第二种气体自然会落到另一罐，不需要玩家手动指定罐位。
     */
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

    // ---------------- 公共装配 ----------------
    private static MBDMachineDefinition machine(ResourceLocation id, Consumer<ConfigMachineSettings> traits) {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath(
                        NewHorizonCore.MODID, "block/" + id.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                // 2026-12-09 用户要求：所有接口都不再开界面（只做吞吐）
                .hasUI(false)
                .build();
        traits.accept(settings);

        // 通用件：能插进任何多方块结构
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
