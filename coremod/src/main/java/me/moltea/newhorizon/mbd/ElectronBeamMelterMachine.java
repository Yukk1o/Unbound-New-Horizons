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
 * S4-4「电子束熔炼炉」—— MBD2 多方块，<b>真空罐 + 双电子枪 + 水冷铜坩埚 + 底部拉锭（9×9×10）</b>。
 *
 * <p><b>工艺依据</b>：铌铁 FeNb 在<b>高真空</b>里被电子束轰击，Fe / O / N 挥发被抽走，
 * 剩高纯铌 99.9%。三条硬约束直接决定造型：
 * <ol>
 *   <li>电子束在常压会被气体分子散射 → <b>罐体全封死</b>，顶上一个孔都不开（L6 整块封头）；</li>
 *   <li>顶孔开不了 → 料棒只能<b>侧壁闸阀送料</b>，所以背面挂一个凸出 3 格的送料箱，料棒水平进入；</li>
 *   <li>真空罐受外压，<b>圆截面最省料</b>（方板中央会鼓凸）→ 筒身四角深切 2 格，只有机座保留方形。</li>
 * </ol>
 *
 * <p><b>结构 = 297 格</b>（数据源 {@code tmp_tex/s2_pf/electron_beam_melter_v1.txt}）：
 * <ul>
 *   <li>L0：方形机座（八角 9×9 合金框架外框 + 钛面板），左面 E 高压电源；</li>
 *   <li>L1：拉锭段 —— 3×3 细腰（中空锭腔），四根立柱独立站在机座上、撑住上层盖板外沿，
 *       正面 O 取锭口；</li>
 *   <li>L2：炉底法兰 7×7，中心 3×3 铜坩埚底；</li>
 *   <li>L3：坩埚熔池段，右壁 W 冷却水；</li>
 *   <li>L4：真空室筒身 —— 正面 C 主控、左壁 G 观察窗、右侧泵组凸出 3 格；</li>
 *   <li>L5：筒身上段 + 泵组第二段 + 背面 I 料棒送料箱（凸出 3 格）；</li>
 *   <li>L6：封头 7×7 整块封死（真空罐顶不能开孔）；</li>
 *   <li>L7：顶部 7×7 合金框架环梁，四角正坐在四根柱顶上 —— 柱→梁→盖→枪座同一套骨架，
 *       左右各 3×3 枪座长在梁上；</li>
 *   <li>L8~L9：两根 1 格细枪管（枪室粗 + 加速管细的真实形态）。</li>
 * </ul>
 *
 * <p><b>接口</b>：物品入（背面送料箱）/ 物品出（正面取锭）/ 流体入（冷却水）/ 电源入
 * （高压电源），全部复用 {@link NHMvPorts} 的通用口。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class ElectronBeamMelterMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("electron_beam_melter");
    /** 配方类型 {@code new_horizoncore:electron_beam}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("electron_beam");

    /** 机座面板 / 筒身 / 封头 / 法兰：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 机座外框 / 四根通高立柱 / 顶部环梁 / 枪座：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 水冷铜坩埚（3×3 熔池，底下接拉锭）。 */
    public static final ResourceLocation CRUCIBLE = rl("copper_crucible");
    /** 观察窗：防爆玻璃。 */
    public static final ResourceLocation GLASS = rl("blast_glass");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：10 层（Y）× 9 行（Z，第 0 行 = 背面、第 8 行 = 正面）× 9 列（X）。
     *
     * <p>字符：X 钛机壳 · F 合金框架 · K 铜坩埚 · G 防爆玻璃 · C 主控
     * · I 送料口 · O 取锭口 · E 高压电源 · W 冷却水 · {@code .} 不检查。
     */
    private static final String[] LAYERS = {
            // L0 方形机座：八角 9×9 框架外框 + 钛面板，左面 E 高压电源
            "..FFFFF..|.FXXXXXF.|FXXXXXXXF|FXXXXXXXF|XXXXXXXXF|FXXXXXXXF|FXXXXXXXF|.FXXXXXF.|..FFFFF..",
            // L1 拉锭段：3×3 细腰（中空锭腔）+ 四根立柱独立站在机座上；正面 O 取锭口
            ".........|.F.....F.|.........|...FFF...|...F.F...|...FXF...|.........|.F.....F.|.........",
            // L2 炉底法兰：7×7 盖板承托坩埚与筒身（四角 F 柱座），中心 3×3 铜坩埚底
            ".........|.FXXXXXF.|.XXXXXXX.|.XXKKKXX.|.XXKKKXX.|.XXKKKXX.|.XXXXXXX.|.FXXXXXF.|.........",
            // L3 熔池段：坩埚熔池 + 右壁 W 冷却水
            ".........|.F.XXX.F.|..X...X..|.X.KKK.X.|.X.KKK.X.|.X.KKK.X.|..X...X..|.F.XXX.F.|.........",
            // L4 真空室筒身：正面 C 主控 + 左壁 G 观察窗 + 右侧泵组凸出 3 格
            ".........|.F.XXX.F.|..X...X..|.X.....XX|.G.....XX|.X.....XX|..X...X..|.F.XCX.F.|.........",
            // L5 筒身上段：泵组第二段 + 背面 I 料棒送料箱
            "...XXX...|.F.XXX.F.|..X...X..|.X.....XX|.X.....XX|.X.....XX|..X...X..|.F.XXX.F.|.........",
            // L6 封头：7×7 整块封死（真空罐顶不能开孔），四角 F 柱帽压板收头
            ".........|.FXXXXXF.|.XXXXXXX.|.XXXXXXX.|.XXXXXXX.|.XXXXXXX.|.XXXXXXX.|.FXXXXXF.|.........",
            // L7 顶部环梁：7×7 合金框架环梁（四角坐柱顶）+ 左右各 3×3 枪座长在梁上
            ".........|.FFFFFFF.|.F.....F.|.FFF.FFF.|.FFF.FFF.|.FFF.FFF.|.F.....F.|.FFFFFFF.|.........",
            // L8 枪管下段：两根 1 格细管
            ".........|.........|.........|.........|..F...F..|.........|.........|.........|.........",
            // L9 枪口：同位置再一格（加速管细而长）
            ".........|.........|.........|.........|..F...F..|.........|.........|.........|.........",
    };

    private ElectronBeamMelterMachine() {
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
                // 2026-12-11：2 物品入（锭/辅料）+ 1 出 + 2 流体入（SoC 晶圆线辅料）
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(2, 1, 2, 0, 0, 0))));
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
                .uiTemplate(MachineUiBuilder.mbdStatusPage("block.new_horizoncore.electron_beam_melter", "gui.new_horizoncore.electron_beam_melter.hint"))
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
                                Component.translatable("tooltip.new_horizoncore.electron_beam_melter.line1"),
                                Component.translatable("tooltip.new_horizoncore.electron_beam_melter.line2"),
                                Component.translatable("tooltip.new_horizoncore.electron_beam_melter.line3"),
                                Component.translatable("tooltip.new_horizoncore.electron_beam_melter.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(ElectronBeamMelterMachine::buildPattern);
        def.shapeInfoFactory(ElectronBeamMelterMachine::buildShapeInfos);
        return def;
    }

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block crucible = BuiltInRegistries.BLOCK.get(CRUCIBLE);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block itemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block itemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block energyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

                // 2026-12-10 22:30 任意机身：机身格可换成接口（各自上限 2），关键部位不可替换
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(itemIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(itemOut).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(fluidIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(energyIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate k = Predicates.blocks(crucible);
        TraceabilityPredicate g = Predicates.blocks(glass);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('F', f)
                .where('K', k)
                .where('G', g)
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
