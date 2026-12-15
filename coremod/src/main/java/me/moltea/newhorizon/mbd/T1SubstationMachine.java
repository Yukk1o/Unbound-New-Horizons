package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.registry.NHBlocks;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * T1 变电站 —— MBD2 多方块（5×5×4，2026-12-10 用户委托）。
 *
 * <p><b>结构</b>（自下而上 4 层，底面 5×5）：
 * <pre>
 * L0  X 钛机壳满铺
 * L1  X 钛机壳；四个边中央开 4 个口位 → 左/右 I（能源入口）×2、后/前 O（能源输出口）×2
 * L2  G 防爆玻璃外圈 + B 变电站电池 3×3 + 前中 M 主控
 * L3  G 防爆玻璃封顶
 * </pre>
 *
 * <p><b>电容</b>：250 MFE 全部在主控（{@code TRAIT_ENERGY}），
 * 接口（{@code t1_substation_energy_in/out}）是 15 MFE 缓冲 / 15 与 8 MFE·t⁻¹ 的通道。
 *
 * <p><b>接口与主控的电量汇总</b>：MBD2 的 part trait 各自独立、autoIO 只往相邻方块推，
 * 所以这里把主控 trait 的 capabilityIO 设为 BOTH —— 电缆可以直接接控制器，
 * 电量落在 250 MFE 主池。接口的搬运（接口 ↔ 主控）留待下一步接自定义 trait，
 * 见 PIPELINE_MAP §P-4。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class T1SubstationMachine {

    public static final ResourceLocation ID = rl("t1_substation");

    /** 主控能量 trait 名。 */
    public static final String TRAIT_ENERGY = "substation_energy";
    /** 总容量 250 MFE（用户定稿）。 */
    public static final int FE_CAPACITY = 250_000_000;
    /** 主控对外吞吐：与接口同档（进 15 MFE/t、出 8 MFE/t）。 */
    public static final int FE_MAX_IN = 15_000_000;
    public static final int FE_MAX_OUT = 8_000_000;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 4 层 × 每层 5 行（z）× 5 列（x）。
     * 字符：X 通用钛机壳 · B 变电站电池 · G 防爆玻璃 · I 能源入口 · O 能源输出口 · M 主控
     */
    private static final String[][] LAYERS = {
            // L0 底座：钛机壳满铺
            {"XXXXX", "XXXXX", "XXXXX", "XXXXX", "XXXXX"},
            // L1 第二层钛机壳：四边中央各 1 个能源口（2 进 2 出）
            {"XXXXX", "XXXXX", "XXXXX", "XXXXX", "XXXXX"},
            // L2 电池层：防爆玻璃包 3×3 电池，前中主控
            {"GGGGG", "GBBBG", "GBBBG", "GBBBG", "GGMGG"},
            // L3 防爆玻璃封顶
            {"GGGGG", "GGGGG", "GGGGG", "GGGGG", "GGGGG"},
    };

    private T1SubstationMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
    }

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        // 主控 trait 用带桥接的版本：每 tick 把入口/出口的电搬进搬出主池
        ForgeEnergyCapabilityTraitDefinition energy = SubstationEnergyBridge.definition();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                // 2026-12-10 21:57 用户要求：主控不开界面（纯储能，无槽位可操作）
                .hasUI(false)
                .build();
        settings.addTraitDefinition(energy);

        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.translatable("tooltip.new_horizoncore.t1_substation.line1"),
                                Component.translatable("tooltip.new_horizoncore.t1_substation.line2")))
                        .build())
                .machineSettings(() -> settings);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(T1SubstationMachine::buildPattern);
        def.shapeInfoFactory(T1SubstationMachine::buildShapeInfos);
        return def;
    }

    private static BlockPattern buildPattern(com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(NHBlocks.COMMON_TITANIUM_CASING.getId());
        Block cell = BuiltInRegistries.BLOCK.get(NHBlocks.T1_SUBSTATION_BATTERY.getId());
        Block glass = BuiltInRegistries.BLOCK.get(NHBlocks.BLAST_GLASS.getId());
        Block in = BuiltInRegistries.BLOCK.get(NHMvPorts.T1_ENERGY_IN);
        Block out = BuiltInRegistries.BLOCK.get(NHMvPorts.T1_ENERGY_OUT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 2026-12-15 用户定稿 · 模板规则：变电站功能 = 电进/电出 → 输入口与输出口各强制
        // 至少 1 个（各上限 2）；电池/玻璃/主控不可替换。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(in).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(out).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1));
        TraceabilityPredicate b = Predicates.blocks(cell);
        TraceabilityPredicate g = Predicates.blocks(glass);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String[] layer : LAYERS) {
            factory = factory.aisle(layer);
        }
        return factory
                .where('M', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('B', b)
                .where('G', g)
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }
}
