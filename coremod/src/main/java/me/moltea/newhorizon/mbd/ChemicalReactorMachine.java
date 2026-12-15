package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「化学反应釜」—— MBD2 多方块，3×3×3 封闭盒（2026-12-10 用户定稿：从 MMCR 完整移植）。
 *
 * <p><b>移植来源</b>：MMCR {@code unboundmm:chem_reactor}（结构 / 配方 / 定位完全搬过来，
 * 旧版 MMCR 机器在移植完成后删除）。结构、外壳材质、配方语义一律对齐旧版，只把
 * 配方承载从 MMCR 的 recipe pool 换成 MBD2 的 {@code new_horizoncore:chemical_reactor}。
 *
 * <p><b>结构 = 3×3×3（27 格）</b>：
 * <ul>
 *   <li>封闭盒：内部仅中央 1 格空腔；</li>
 *   <li>控制器嵌在「后墙中排中央」（外露可点，与 MMCR 原版一致）；</li>
 *   <li>外壳 = 聚四氟乙烯方块 {@code kubejs:tetrafluoroethylene_block}（沿用旧版外观）。</li>
 * </ul>
 *
 * <p><b>接口自由摆放（格雷式，用户 2026-12-12 再次定稿）</b>：与 MMCR 原版一致 ——
 * <b>除主控位置外，机身任意一格都可以把机壳换成任意接口</b>。实现上把「机壳」与
 * 「各接口」用 {@link TraceabilityPredicate#or(TraceabilityPredicate)} 合并成一个通配谓词，
 * 机壳进 {@code common}、各接口带全局限制进 {@code limited}。
 *
 * <p><b>接口等级</b>（2026-12-12 用户定稿）：物品/流体/化学品/电源的所有进出口一律
 * <b>LV 与 MV 通用</b>， {@code Predicates.blocks(LV, MV)} 两种都认；本机不另注册端口。
 * 其中<b>电源进 / 流体进 / 流体出各强制至少 1 个</b>（用户明确要求固定必须有）；
 * 物品进出、化学品进出保留支持但不强制（现有十几条 MEK 灌注配方靠化学品口运行）。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class ChemicalReactorMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("chemical_reactor");
    /** 配方类型 {@code new_horizoncore:chemical_reactor}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("chemical_reactor");

    /** 外壳：聚四氟乙烯方块（kubejs 命名空间，沿用旧版 MMCR 化学釜外观）。 */
    public static final ResourceLocation CASING =
            ResourceLocation.fromNamespaceAndPath("kubejs", "tetrafluoroethylene_block");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：3 层（Y）× 3 行（Z，第 0 行 = 背面、第 2 行 = 正面）× 3 列（X）。
     *
     * <p>字符：H 通配（机壳 或 任意接口）· C 主控 · {@code .} 不检查（中央空腔 / 外部空气）。
     */
    private static final String[] LAYERS = {
            // L0 底板：3×3 满铺（通配）
            "HHH|HHH|HHH",
            // L1 中层：外圈通配，中央 1 格空腔
            "HHH|H.H|HHH",
            // L2 顶盖：后墙中排中央 = 主控，其余通配
            "HHH|HHH|HCH",
    };

    private ChemicalReactorMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 机器界面 / JEI 模板按用户要求「全部机器做完再统一做」，这里只登记配方类型。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(3, 1, 3, 1, 2, 1))));
    }

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.mbdStatusPage("block.new_horizoncore.chemical_reactor", "gui.new_horizoncore.chemical_reactor.hint"))
                .build();

        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.translatable("tooltip.new_horizoncore.chemical_reactor.line1"),
                                Component.translatable("tooltip.new_horizoncore.chemical_reactor.line2"),
                                Component.translatable("tooltip.new_horizoncore.chemical_reactor.line3"),
                                Component.translatable("tooltip.new_horizoncore.chemical_reactor.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(ChemicalReactorMachine::buildPattern);
        def.shapeInfoFactory(ChemicalReactorMachine::buildShapeInfos);
        return def;
    }

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 2026-12-12 用户定稿：所有接口一律 LV / MV 通用，机身任意格（主控除外）都能放。
        // 每个谓词用 Predicates.blocks(LV块, MV块) 同时认两种等级。
        Block itemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block itemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block chemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.CHEM_IN);
        Block chemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.CHEM_OUT);
        Block energyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block lvItemIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_IN);
        Block lvItemOut = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_OUT);
        Block lvFluidIn = BuiltInRegistries.BLOCK.get(NHLvPorts.FLUID_IN);
        Block lvFluidOut = BuiltInRegistries.BLOCK.get(NHLvPorts.FLUID_OUT);
        Block lvChemIn = BuiltInRegistries.BLOCK.get(NHLvPorts.CHEM_IN);
        Block lvChemOut = BuiltInRegistries.BLOCK.get(NHLvPorts.CHEM_OUT);
        Block lvEnergyIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ENERGY_IN);

        // 机壳（进 common，无数量上限）
        TraceabilityPredicate x = Predicates.blocks(casing);
        // 每种接口 LV+MV 都认；带全局数量上限，与机壳 or 合并 → 任意一格可换接口。
        // 硬性下限（2026-12-15 用户定稿 · 模板规则）：配方里出现过的输入/输出类别
        // 结构就必须有对应接口 —— 本机配方有物品进出、流体进出、化学品进出、电力输入，
        // 所以这七类口全部至少 1 个（化学品口不漏）。
        TraceabilityPredicate ii = Predicates.blocks(itemIn, lvItemIn)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate io = Predicates.blocks(itemOut, lvItemOut)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate fi = Predicates.blocks(fluidIn, lvFluidIn)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate fo = Predicates.blocks(fluidOut, lvFluidOut)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate ci = Predicates.blocks(chemIn, lvChemIn)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate co = Predicates.blocks(chemOut, lvChemOut)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate ei = Predicates.blocks(energyIn, lvEnergyIn)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);

        // H = 机壳 或 任意接口（格雷式自由摆放：除主控外任何位置都能换接口）
        TraceabilityPredicate h = x
                .or(ii).or(io)
                .or(fi).or(fo)
                .or(ci).or(co)
                .or(ei);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('H', h)
                .where('.', Predicates.any())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }
}
