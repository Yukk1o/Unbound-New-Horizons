package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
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
import org.appliedenergistics.yoga.YogaOverflow;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 「焦化机」—— MBD2 多方块，S2-2（2026-12-09 用户拍板：<b>纯电加热</b>）。
 *
 * <p><b>定位</b>：高速焦化。煤隔绝空气干馏 → 焦炭 + 杂酚油，与 IE 焦炉并存不替换。
 * 与 12-08 老设计的关键差别：<b>炉内不再有常压燃烧室</b>，不吃燃料、不吃氧，
 * 热全部由 FE 转出（地球 / 月球行为完全一致，没有「真空点不着火」的门）。
 *
 * <p><b>结构 9×7×6 = 261 格</b>（数据源 {@code tmp_tex/s2_pf/coking_unit_v3.txt}）：
 * <ul>
 *   <li>L0：9×7 合金机壳床板，主控 C 在正面前缘中央（x=4）；</li>
 *   <li>L1~L4：卧式筒体 9 长 × 5 宽 × 4 高；两侧长墙 y=1 / y=5 是
 *       <b>外隔热内置加热器</b>（{@code insulated_heater}，46 格），紧贴炉膛发热；</li>
 *   <li>外层两道<b>合金框架箍</b>（x=2 / x=6）从外面箍住机身，L5 再高出顶面 1 格成肋；
 *       L4 顶板与 L1 底板是钛机壳（炉顶下沉，肋间形成凹槽）；</li>
 *   <li>四口全在两端法兰：左端 I 进料 / E 能量，右端 O 出料 / W 杂酚油。</li>
 * </ul>
 *
 * <p><b>接口</b>：一律复用 {@link NHMvPorts} 的通用口，本机不另注册任何端口。
 *
 * <p><b>GUI</b>：MBD2 默认界面（与 RFC / 阵列一致），端口容器由 MBD 自动铺；
 * 这里只给<b>配方类型</b>挂 JEI 模板，让 JEI 能显示「煤 + FE → 焦炭 + 杂酚油」。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class CokingUnitMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("coking_unit");
    /** 配方类型 {@code new_horizoncore:coking}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("coking");

    /** 床板基座：通用航天级复合合金机壳（与汽轮机同一块）。 */
    public static final ResourceLocation BASE = rl("alloy_casing");
    /** 炉壳 / 顶板 / 底板：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 外层箍与端法兰：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 炉壁兼热源：外隔热内置加热器（本 mod 新方块）。 */
    public static final ResourceLocation HEATER = rl("insulated_heater");
    /** 侧墙看火窗：防爆玻璃。 */
    public static final ResourceLocation GLASS = rl("blast_glass");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    /** 复用装配机那张 176×92 的 JEI 配方页底板，风格统一。 */
    private static final ResourceLocation JEI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /**
     * 结构：6 层（Y）× 7 行（Z，第 0 行=背面、第 6 行=正面）× 9 列（X）。
     *
     * <p>字符：M 合金机壳 · X 钛机壳 · F 合金框架 · H 外隔热内置加热器 · G 防爆玻璃
     * · C 主控 · I 物品输入口 · O 物品输出口 · E 电源输入口 · W 流体输出口 · {@code .} 不检查。
     */
    private static final String[] LAYERS = {
            // L0 基座：9×7 满铺，正面前缘中央是主控
            "MMMMMMMMM|MMMMMMMMM|MMMMMMMMM|MMMMMMMMM|MMMMMMMMM|MMMMMMMMM|MMMMCMMMM",
            // L1 炉底：两端法兰 + 两道框架下箍 + 钛底板 + 两侧加热器
            //   z=3 左端面法兰 = L 流体入口（煤焦油，2026-12-10 新增）
            "X.F...F.X|XHFHHHFHX|XXFXXXFXX|MXFXXXFXX|XXFXXXFXX|XHFHHHFHX|X.F...F.X",
            // L2 炭化腔下层：左端 E 能量 / 右端 W 杂酚油
            "X.F...F.X|XHHHHHHHX|X.......X|M.......M|X.......X|XHHHHHHHX|X.F...F.X",
            // L3 炭化腔上层：左端 I 进料 / 右端 O 出料 / 前侧 G 看火窗
            "X.F...F.X|XHHHHHHHX|X.......X|M.......M|X.......X|XGHHHHHGX|X.F...F.X",
            // L4 炉顶承托：钛顶板 + 两侧加热器 + 框架上箍
            "X.F...F.X|XHFHHHFHX|XXFXXXFXX|XXFXXXFXX|XXFXXXFXX|XHFHHHFHX|X.F...F.X",
            // L5 凸出肋：两端法兰 + 两道框架箍各高出顶面 1 格
            "X.F...F.X|X.F...F.X|X.F...F.X|X.F...F.X|X.F...F.X|X.F...F.X|X.F...F.X",
    };

    private CokingUnitMachine() {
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
        // MBD2 默认配方模板只有「Recipe + 进度条 + 持续时间」，JEI 里看不到材料与能量。
        // 挂一个专用模板：1 物品输入 + 1 物品输出 + 1 流体输出 + 能量文字 + 持续时间。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 2, 0, 0))));
    }

    // ---------------- 主控 ----------------

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                // 与 RFC / 阵列一致：用 MBD 默认界面，端口里的容器会被自动铺出来
                .hasUI(true)
                        .uiTemplate(MachineUiBuilder.coking())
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
                                Component.translatable("tooltip.new_horizoncore.coking_unit.line1"),
                                Component.translatable("tooltip.new_horizoncore.coking_unit.line2"),
                                Component.translatable("tooltip.new_horizoncore.coking_unit.line3"),
                                Component.translatable("tooltip.new_horizoncore.coking_unit.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(CokingUnitMachine::buildPattern);
        def.shapeInfoFactory(CokingUnitMachine::buildShapeInfos);
        return def;
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block base = BuiltInRegistries.BLOCK.get(BASE);
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block heater = BuiltInRegistries.BLOCK.get(HEATER);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block itemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block itemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        // 2026-12-10 新增：煤焦油粘结剂入口（高密度焦煤配方需要流体输入）
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block energyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        TraceabilityPredicate m = Predicates.blocks(base);
        // 2026-12-15 用户定稿 · 模板规则：本机配方有物品进出、流体进出（煤焦油进 / 杂酚油+煤焦油出）、
        // 电力输入 → 五类接口全部强制至少 1 个（各上限 1）。基座/框架/加热器/玻璃不可替换。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(itemIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(itemOut).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(fluidOut).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(fluidIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(energyIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate h = Predicates.blocks(heater);
        TraceabilityPredicate g = Predicates.blocks(glass);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        // ⚠ aisle(String...) 一次调用 = 一整层（参数是该层从后到前的各行）
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('M', m)
                .where('X', x)
                .where('F', f)
                .where('H', h)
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

    // ---------------- JEI 配方页 ----------------

    /**
     * 176×92：输入槽 → 进度箭头 → 输出槽，右侧流体输出罐，底行能量与持续时间。
     *
     * <p>控件 id 是 MBD2 {@code bindCapIOUI} 写死的规则
     * {@code @<cap>_<io>_<index>}（cap = item / fluid / forge_energy，io = import / export）。
     */
    private static UITemplate buildRecipeUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(92.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(JEI_PANEL)));

        ItemSlot input = new ItemSlot();
        input.setId("@item_import_0");
        vanillaSlot(input);
        absolute(input, 19.0F, 26.0F, 18.0F, 18.0F);
        root.addChild(input);

        // 进度箭头：灰底 + 白色自左向右揭开
        ProgressBar progress = arrowBar("@progress_bar");
        absolute(progress, 46.0F, 25.0F, 20.0F, 20.0F);
        root.addChild(progress);

        ItemSlot output = new ItemSlot();
        output.setId("@item_export_0");
        vanillaSlot(output);
        absolute(output, 75.0F, 26.0F, 18.0F, 18.0F);
        root.addChild(output);

        // 杂酚油：右侧流体输出罐
        FluidSlot fluid = new FluidSlot();
        fluid.setId("@fluid_export_0");
        absolute(fluid, 101.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(fluid);

        // 耗能文字（只剩 ProgressBar 的 label，底框与填充清空）
        ProgressBar energy = new ProgressBar();
        energy.setId("@forge_energy_import_0");
        energy.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energy.barBackground.style(style -> style.background(IGuiTexture.EMPTY));
        energy.bar.style(style -> style.background(IGuiTexture.EMPTY));
        energy.label(label -> label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT)));
        absolute(energy, 19.0F, 68.0F, 60.0F, 12.0F);
        root.addChild(energy);

        Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, 85.0F, 69.0F, 72.0F, 10.0F);
        root.addChild(duration);

        return UITemplate.of(root);
    }

    /** 进度箭头（与基础装配机同一套：白箭头被 scissor「揭开」而不是压扁）。 */
    private static ProgressBar arrowBar(String id) {
        ProgressBar bar = new ProgressBar();
        bar.setId(id);
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.progressBarStyle(style -> style.fillDirection(FillDirection.LEFT_TO_RIGHT));
        bar.barBackground.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_EMPTY)));
        bar.label(label -> label.setDisplay(false));
        bar.bar(fillBar -> {
            fillBar.style(style -> style.background(IGuiTexture.EMPTY));
            fillBar.setOverflow(YogaOverflow.HIDDEN);
            fillBar.setOverflowVisible(false);
            UIElement white = new UIElement();
            white.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_FULL)));
            absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        return bar;
    }

    private static void vanillaSlot(ItemSlot slot) {
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    private static void absolute(UIElement element, float x, float y, float width, float height) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(width).height(height));
    }

    /** 纯色块（保留给后续界面微调）。 */
    @SuppressWarnings("unused")
    private static UIElement rect(float x, float y, float width, float height, int color) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, width, height);
        return element;
    }
}
