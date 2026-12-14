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
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import java.util.function.Consumer;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 通用室内传输口（2026-12-13 用户定稿）—— 独立可用的流体 / 化学品缓冲中转方块。
 *
 * <p>四个方块：{@code universal_indoor_fluid_port_in/out}（普通流体）、
 * {@code universal_indoor_chemical_port_in/out}（Mek 化学品），各 16K 容量。
 * 外观沿用 MV 流体 / 化学品接口（钛机壳 + GT 接口框 + 四向箭头），
 * 仅中央 6×6 内格改成黄色（与「能源口核心改白」同款做法）。
 *
 * <p><b>方向语义</b>（与 MV 接口 / 能源口定稿一致）：
 * <ul>
 *   <li>输入口：{@code capabilityIO=IN}——外部管道从任意面灌进自己的 16K 罐；被动，不主动推。</li>
 *   <li>输出口：{@code capabilityIO=OUT} + {@code autoIO=OUT}——罐里的内容每 tick 主动推向相邻
 *       能接收的方块 / 管道，不必等下游来抽（贴着就送）。</li>
 * </ul>
 *
 * <p>{@code hasUI(false)}——不要界面，只做吞吐；罐体内容靠 NBT 存档，可被管道 / 结构读写。
 * 作为普通机器可独立放置，也可作为 part 插进多方块结构（见 HabitatMachines 的基地插口兼容）。
 *
 * <p>朝向 {@code NON_Y_AXIS}：与 MV 接口同律，避免 MBD 内部 facing 退化导致结构校验异常。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class IndoorPorts {

    public static final ResourceLocation FLUID_IN = rl("universal_indoor_fluid_port_in");
    public static final ResourceLocation FLUID_OUT = rl("universal_indoor_fluid_port_out");
    public static final ResourceLocation CHEM_IN = rl("universal_indoor_chemical_port_in");
    public static final ResourceLocation CHEM_OUT = rl("universal_indoor_chemical_port_out");

    /** 容量 16000 mB = 16B（用户定稿，流体 / 化学品一致）。 */
    public static final int CAPACITY = 16_000;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private IndoorPorts() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(fluidPort(FLUID_IN, IO.IN));
        event.register(fluidPort(FLUID_OUT, IO.OUT));
        event.register(chemicalPort(CHEM_IN, IO.IN));
        event.register(chemicalPort(CHEM_OUT, IO.OUT));
    }

    /** 流体口：单罐 16B。 */
    private static MBDMachineDefinition fluidPort(ResourceLocation id, IO io) {
        return machine(id, settings -> {
            FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
            fluid.setName("port_fluid");
            fluid.setTankSize(1);
            fluid.setCapacity(CAPACITY);
            fluid.setRecipeHandlerIO(io);
            fluid.getCapabilityIO().setAllIO(io);
            fluid.setGuiIO(IO.BOTH);
            if (io == IO.OUT) {
                fluid.getAutoIO().setEnable(true);
                fluid.getAutoIO().setAllIO(IO.OUT);
            }
            settings.addTraitDefinition(fluid);
        });
    }

    /** 化学品口：单罐 16B（Mek 气体，MBD2 已封装化学品能力对接）。 */
    private static MBDMachineDefinition chemicalPort(ResourceLocation id, IO io) {
        return machine(id, settings -> {
            ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
            chem.setName("port_chemical");
            chem.setTankSize(1);
            chem.setCapacity(CAPACITY);
            chem.setAllowSameChemicals(false);
            chem.setRecipeHandlerIO(io);
            chem.getCapabilityIO().setAllIO(io);
            chem.setGuiIO(IO.BOTH);
            if (io == IO.OUT) {
                chem.getAutoIO().setEnable(true);
                chem.getAutoIO().setAllIO(IO.OUT);
            }
            settings.addTraitDefinition(chem);
        });
    }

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
