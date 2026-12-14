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
 * S2-1「树木栽培场」—— MBD2 多方块，<b>长条玻璃温室 7 宽 × 16 长 × 8 高</b>。
 *
 * <p><b>为什么是长条不是方块</b>（2026-12-09 用户拍板）：真实连栋温室 / 植物工厂是长向贯通的
 * 栽培车间，两条水培槽沿长向跑 14 格，柱网等距 5 格、长向不留内柱 —— 收成正方体就摆不下
 * 两条 14 格长的槽，也失去了「生产线」的形态。
 *
 * <p><b>结构 = 554 格</b>（数据源 {@code tmp_tex/s2_pf/tree_yard_v3.txt}）：
 * <ul>
 *   <li>L0：7×16 钛机壳承台满铺，主控 C 在正面前缘中央 (3,15)；</li>
 *   <li>L1：水培槽层 —— 两条长槽 K 沿 y 贯通 14 格（x=2 / x=4）+ 三条走道；
 *       背端 I 送树苗、W 进水正对槽端头；左 E 供电、右 O 出原木；</li>
 *   <li>L2~L3：防爆玻璃幕墙 —— 10 根合金框架柱（四角 + 长边中点 + 长向每 5 格），
 *       柱间整片玻璃，立面是「柱-玻璃-柱」格律，不是一面通高玻璃；</li>
 *   <li>L4：整圈钛机壳环梁 + 两排高热光照器 L（x=2 / x=4，正压槽上方 14 格）；</li>
 *   <li>L5：檩条层 XGXGXGX —— 檩条正压在灯轨背上，灯不悬空；</li>
 *   <li>L6~L7：两级内缩台阶顶（7×16 → 5×14 → 3×12），最后收成一整条 3×12 玻璃天窗。</li>
 * </ul>
 *
 * <p><b>并行</b>：25 个培育位同时开工（槽 3×5 的虚拟格位，槽本身只占结构格）。
 *
 * <p><b>接口</b>：复用 {@link NHMvPorts} 的通用口（物品入 / 物品出 / 流体入 / 电源入），
 * 本机不注册任何专属端口。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class TreeCultivationYardMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("tree_cultivation_yard");
    /** 配方类型 {@code new_horizoncore:tree_yard}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("tree_yard");

    /** 承台 / 环梁 / 檩条 / 屋面板：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 10 根通高柱与柱脚：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 幕墙与天窗：防爆玻璃（2026-12-09 用户指定，不用钛玻璃）。 */
    public static final ResourceLocation GLASS = rl("blast_glass");
    /** 两条水培槽。 */
    public static final ResourceLocation TROUGH = rl("hydroponic_trough");
    /** 两排高热光照器。 */
    public static final ResourceLocation GROW_LIGHT = rl("grow_light");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：8 层（Y）× 16 行（Z，第 0 行 = 背面、第 15 行 = 正面）× 7 列（X）。
     *
     * <p>字符：X 钛机壳 · F 合金框架 · G 防爆玻璃 · K 水培槽 · L 高热光照器
     * · C 主控 · I 树苗输入 · O 原木输出 · W 水输入 · E 电源输入 · {@code .} 不检查。
     */
    private static final String[] LAYERS = {
            // L0 承台：7×16 满铺，正面前缘中央是主控
            "XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|"
                    + "XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXXXXX|XXXCXXX",
            // L1 水培槽层：背端 I 树苗 / W 水，左 E 电源，右 O 原木；两条槽贯通 14 格
            "XXXXXXX|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|"
                    + "X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|X.K.K.X|XXXXXXX",
            // L2 幕墙下段：10 根柱（四角 + 长边中点 + 长向每 5 格），柱间整片玻璃
            "FGGFGGF|G.....G|G.....G|G.....G|G.....G|F.....F|G.....G|G.....G|"
                    + "G.....G|G.....G|F.....F|G.....G|G.....G|G.....G|G.....G|FGGFGGF",
            // L3 幕墙上段：同柱网同幕墙；前墙两块钛机壳是通风机组（柱不断）
            "FGGFGGF|G.....G|G.....G|G.....G|G.....G|F.....F|G.....G|G.....G|"
                    + "G.....G|G.....G|F.....F|G.....G|G.....G|G.....G|G.....G|FXGFGXF",
            // L4 环梁 + 灯轨：整圈钛环梁收住 10 根柱，梁内两排光照器正压水槽上方
            "XXXXXXX|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|"
                    + "X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|X.L.L.X|XXXXXXX",
            // L5 檩条：XGXGXGX 通长，檩条正压在灯轨背上（灯不悬空）
            "XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|"
                    + "XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX|XGXGXGX",
            // L6 台阶一：内缩到 5×14，两条通长玻璃条带
            ".......|.XXXXX.|.XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|"
                    + ".XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|.XGGGX.|.XXXXX.|.......",
            // L7 台阶二：再内缩到 3×12，正落在中心轴 x=3 上，收成一整条玻璃天窗
            ".......|.......|..XXX..|..GGG..|..GGG..|..GGG..|..GGG..|..GGG..|"
                    + "..GGG..|..GGG..|..GGG..|..GGG..|..GGG..|..XXX..|.......|.......",
    };

    private TreeCultivationYardMachine() {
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
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 0, 0, 0))));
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
                .uiTemplate(MachineUiBuilder.mbdStatusPage("block.new_horizoncore.tree_cultivation_yard", "gui.new_horizoncore.tree_cultivation_yard.hint"))
                .build();

        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                // 25 个培育位并行：槽 3×5 的虚拟格位同时长
                .threads(25)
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
                                Component.translatable("tooltip.new_horizoncore.tree_cultivation_yard.line1"),
                                Component.translatable("tooltip.new_horizoncore.tree_cultivation_yard.line2"),
                                Component.translatable("tooltip.new_horizoncore.tree_cultivation_yard.line3"),
                                Component.translatable("tooltip.new_horizoncore.tree_cultivation_yard.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(TreeCultivationYardMachine::buildPattern);
        def.shapeInfoFactory(TreeCultivationYardMachine::buildShapeInfos);
        return def;
    }

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block trough = BuiltInRegistries.BLOCK.get(TROUGH);
        Block light = BuiltInRegistries.BLOCK.get(GROW_LIGHT);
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
        TraceabilityPredicate g = Predicates.blocks(glass);
        TraceabilityPredicate k = Predicates.blocks(trough);
        TraceabilityPredicate l = Predicates.blocks(light);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('F', f)
                .where('G', g)
                .where('K', k)
                .where('L', l)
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
