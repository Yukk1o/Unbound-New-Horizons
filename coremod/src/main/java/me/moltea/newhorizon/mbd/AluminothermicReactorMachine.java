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
 * S4-3「铝热还原炉」—— MBD2 多方块，<b>钢制砂盘 + 锥形坩埚 + 封盖 + 盖心吸热器（9×9×9）</b>。
 *
 * <p><b>工艺依据</b>：铝热法是<b>自蔓延</b>反应（Nb2O5 + Al → Nb + Al2O3），点火后靠自身放热
 * 维持，<b>不需要持续输入能量</b>，只要一次性点火功率 —— 所以结构上没有燃烧室、没有烟道，
 * 罐口直接封盖。反应不产气，这也是罐口能封死的前提。
 *
 * <p><b>结构 = 279 格</b>（数据源 {@code tmp_tex/s2_pf/aluminothermic_reactor_v1.txt}）：
 * <ul>
 *   <li>L0：八角砂盘 —— 外圈钛机壳机座边框 + 内 7×7 月壤砖砂床（接漏渣、隔热），
 *       左面边框上 E 点火电源；</li>
 *   <li>L1~L4：坩埚（上大下小）—— 炉底 3×3 月壤砖耐火底 → 八角 5 筒身（L2 正面 O 出锭、
 *       L3 左壁 G 看火窗 + 正面 C 主控）→ L4 锥段外扩到八角 7，左右耳轴 F 供吊罐、
 *       背面 I 加料口；</li>
 *   <li>L5：口箍 —— 7×7 合金框架环梁，四根角柱在这里收头；</li>
 *   <li>L6：封盖 —— 9×9 八角外檐压在口箍上，四角 F 柱帽把柱顶接进盖板（盖不离柱），
 *       盖心 3×3 嵌<b>吸热器</b>当导热芯；</li>
 *   <li>L7~L8：吸热器管束（十字 7×7）+ 顶口 3×3 收口，整机最高点。</li>
 * </ul>
 *
 * <p><b>为什么盖心要装吸热器</b>：刚玉渣面 2000℃+，余热只能沿罐壁与盖体上走。
 * 盖心嵌的是 CSP 塔顶的 {@code new_horizoncore:receiver}（侧壁竖管排、顶面腔口），
 * 月球没有空气、散热只能靠辐射，所以顶口必须朝天。
 *
 * <p><b>接口</b>：物品入（背面加料）/ 物品出（正面出锭）/ 电源入（点火），全部复用
 * {@link NHMvPorts} 的通用口。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class AluminothermicReactorMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("aluminothermic_reactor");
    /** 配方类型 {@code new_horizoncore:aluminothermic}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("aluminothermic");

    /** 机座边框 / 坩埚筒壁 / 封盖：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 四根角柱 / 口箍 / 耳轴 / 柱帽：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 砂床与耐火炉底：月壤砖。 */
    public static final ResourceLocation BRICK = rl("regolith_brick");
    /** 看火窗：防爆玻璃。 */
    public static final ResourceLocation GLASS = rl("blast_glass");
    /** 盖心导热芯：聚光储热塔的吸热器（侧壁竖管排 / 顶面腔口）。 */
    public static final ResourceLocation RECEIVER = rl("receiver");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：9 层（Y）× 9 行（Z，第 0 行 = 背面、第 8 行 = 正面）× 9 列（X）。
     *
     * <p>字符：X 钛机壳 · F 合金框架 · B 月壤砖 · G 防爆玻璃 · H 吸热器
     * · C 主控 · I 加料口 · O 出锭口 · E 点火电源 · {@code .} 不检查。
     */
    private static final String[] LAYERS = {
            // L0 八角砂盘：外圈机座边框，内 7×7 月壤砖砂床；左面边框上 E 点火电源
            "..XXXXX..|.XBBBBBX.|XBBBBBBBX|XBBBBBBBX|XBBBBBBBX|XBBBBBBBX|XBBBBBBBX|.XBBBBBX.|..XXXXX..",
            // L1 坩埚炉底：内 3×3 月壤砖耐火底 + 四角立柱起
            ".........|.F.....F.|...XXX...|..XBBBX..|..XBBBX..|..XBBBX..|...XXX...|.F.....F.|.........",
            // L2 坩埚下段：八角 5 筒壁 + 正面下缘 O 出锭口
            ".........|.F.....F.|...XXX...|..X...X..|..X...X..|..X...X..|...XXX...|.F.....F.|.........",
            // L3 看火段：左壁 G 看火窗 + 正面 C 主控（与 O 同一竖列）
            ".........|.F.....F.|...XXX...|..X...X..|..G...X..|..X...X..|...XCX...|.F.....F.|.........",
            // L4 锥段：外扩到八角 7 + 左右耳轴 F 吊罐 + 背面 I 加料口
            ".........|.FXXXXXF.|.XX...XX.|.X.....X.|FX.....XF|.X.....X.|.XX...XX.|.FXXXXXF.|.........",
            // L5 口箍：7×7 合金框架环梁，四根角柱在这里收头
            ".........|.FFFFFFF.|.FF...FF.|.F.....F.|.F.....F.|.F.....F.|.FF...FF.|.FFFFFFF.|.........",
            // L6 封盖：9×9 八角外檐压在口箍上，四角 F 柱帽接柱顶，盖心 3×3 吸热器
            "..XXXXX..|.FXXXXXF.|XXXXXXXXX|XXXHHHXXX|XXXHHHXXX|XXXHHHXXX|XXXXXXXXX|.FXXXXXF.|..XXXXX..",
            // L7 吸热器管束：3×3 核心 + 四向各伸 2 格（横截面 7×7 十字）
            ".........|....H....|....H....|...HHH...|.HHHHHHH.|...HHH...|....H....|....H....|.........",
            // L8 吸热器顶口：3×3 收口，整机最高点，顶面腔口朝天（真空里向太空辐射）
            ".........|.........|.........|...HHH...|...HHH...|...HHH...|.........|.........|.........",
    };

    private AluminothermicReactorMachine() {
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
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(3, 2, 0, 0, 0, 0))));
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
                .uiTemplate(MachineUiBuilder.mbdStatusPage("block.new_horizoncore.aluminothermic_reactor", "gui.new_horizoncore.aluminothermic_reactor.hint"))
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
                                Component.translatable("tooltip.new_horizoncore.aluminothermic_reactor.line1"),
                                Component.translatable("tooltip.new_horizoncore.aluminothermic_reactor.line2"),
                                Component.translatable("tooltip.new_horizoncore.aluminothermic_reactor.line3"),
                                Component.translatable("tooltip.new_horizoncore.aluminothermic_reactor.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(AluminothermicReactorMachine::buildPattern);
        def.shapeInfoFactory(AluminothermicReactorMachine::buildShapeInfos);
        return def;
    }

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block brick = BuiltInRegistries.BLOCK.get(BRICK);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block receiver = BuiltInRegistries.BLOCK.get(RECEIVER);
        Block itemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block itemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block energyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

                // 2026-12-10 22:30 任意机身：机身格可换成接口（各自上限 2），关键部位不可替换
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(itemIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(itemOut).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(energyIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate b = Predicates.blocks(brick);
        TraceabilityPredicate g = Predicates.blocks(glass);
        TraceabilityPredicate h = Predicates.blocks(receiver);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('F', f)
                .where('B', b)
                .where('G', g)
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
