package me.moltea.newhorizon.mbd;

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
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import org.appliedenergistics.yoga.YogaOverflow;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 「真空燃烧器」—— MBD2 多方块，S2-6（2026-12-09 用户拍板：<b>独立燃烧设备</b>）。
 *
 * <p><b>定位</b>：不与任何机器焊死。自带密闭燃烧腔，烧燃料 + <b>纯氧</b>，
 * 产热（对外是 {@code csp_heat_out} 热罐，附近的储罐会来抽）＋ 回收燃烧生成水。
 * 焦化机改纯电后它<b>不再是焦化机的必需前置</b>，是<b>通用热源模块</b>：
 * 给需要高品位热量、不想吃电的真空设备供热。
 *
 * <p><b>为什么烧纯氧</b>：真空里没有空气，自然吸气点不着火。
 * 「真空燃烧」的准确含义是「燃烧腔与外界真空隔绝 + 自带氧化剂」，不是「真空里烧火」。
 *
 * <p><b>结构 6×3×5 = 75 格</b>（数据源 {@code tmp_tex/s2_pf/vacuum_combustor_v5.txt}）：
 * <ul>
 *   <li><b>气路全密闭</b>：燃烧腔 {@code (1,1)} 2 格 → L3 顶部烟道 4 格 → 积灰腔 {@code (4,1)} 2 格，
 *       共 8 格连通；底板 L0 铺满、顶盖 L3 两侧墙 + 两端封头、上方 L4 顶板压死，
 *       <b>除端口与看火窗外没有任何开口</b>，从外面看不到管道；</li>
 *   <li><b>骨架只在承力位置</b>：L0 地脚四角 → 四根角柱（{@code x=0/x=5 × y=0/y=2}）贯通 L0~L3
 *       → L4 燃烧室顶部两条横梁。框架只走棱线，不参与腔壁，也不挤占端口两侧；</li>
 *   <li>燃烧室 x=0..2／积灰室 x=3..5 <b>紧贴不留空档</b>；3 宽机身两侧壁各占 1 格，
 *       内部只剩 1 格，所以两腔都是 1×1×2；底板铺月壤砖作炉底与积灰底衬；</li>
 *   <li>积灰室矮一截：L4 顶板只铺到 x=4，x=5 落到 L3 封头，正面呈阶梯轮廓。</li>
 * </ul>
 *
 * <p><b>接口</b>：一律复用 {@link NHMvPorts} 的通用口，本机不另注册任何端口。
 *
 * <p><b>产热</b>：只有配方在跑（{@link RecipeLogic#isWorking()}）时才往
 * {@code csp_heat_out} 里加 {@link #HEAT_PER_TICK} 热/t；停机不产热、不耗氧。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class VacuumCombustorMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("vacuum_combustor");
    /** 配方类型 {@code new_horizoncore:combustion}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("combustion");

    /** 外壳 / 烟道：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 4 条竖棱：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 燃烧室 / 积灰室底部衬砖：月壤烧结砖（就地取材，耐高温）。 */
    public static final ResourceLocation LINING = rl("regolith_brick");
    /** 看火窗：防爆玻璃。 */
    public static final ResourceLocation GLASS = rl("blast_glass");

    /** 热 trait 名（角色标记：热源，与聚光塔同一个出口口径）。 */
    public static final String TRAIT_HEAT = "csp_heat_out";
    /** 热罐容量：约 2 分钟满功率，够附近的罐来抽。 */
    public static final int HEAT_CAPACITY = 60_000;
    /**
     * 配方运行时的产热（热/t）。
     *
     * <p>对齐汽轮机 {@code CspTurbineMachine.HEAT_MAX = 480}：一台燃烧器刚好喂满一台汽轮机，
     * 不做 1:2 也不做 2:1，玩家配比最直观。
     */
    public static final int HEAT_PER_TICK = 480;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    private static final ResourceLocation JEI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /**
     * 结构：5 层（Y）× 3 行（Z，第 0 行 = 背面、第 2 行 = 正面）× 6 列（X）。
     *
     * <p>字符：X 钛机壳 · F 合金框架（地脚 / 角柱 / 顶梁）· B 月壤砖（炉底 / 积灰底衬砖）
     * · C 主控 · V 真空插件插口（封板钛机壳）· O 纯氧入口 · S 冷凝水出口 · E 电源输入
     * · W 看火窗 · {@code .} 不检查（内部空腔 / 外部空气）。
     */
    private static final String[] LAYERS = {
            // L0 底座：6×3 满铺，四角合金框架地脚；两腔底部各 1 格月壤砖衬底
            "FXXXXF|XBXXBX|FXXXXF",
            // L1 下层：左燃烧腔 O 纯氧(左面)/V 插件口(背面)/W 看火窗(正面) · 右积灰腔 S 冷凝水(右面)
            "FVXXXF|X.XX.X|FWXXXF",
            // L2 上层：燃烧腔 E 能量(左面)/C 主控(正面) · 积灰腔全实心壁
            "FXXXXF|X.XX.X|FCXXXF",
            // L3 烟道层：x=1..4 通腔，两侧钛墙 + 两端钛封头，上方由 L4 顶板盖死
            "FXXXXX|X....X|FXXXXX",
            // L4 顶盖：燃烧室两条框架横梁 + x=0..4 顶板；x=5 落到 L3
            "FFF...|XXXXX.|FFF...",
    };

    private VacuumCombustorMachine() {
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
        // 默认模板只有进度条 + 时长，JEI 里看不到燃料、氧气与水
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 2, 2, 0, 0))));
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
                // 与焦化机 / RFC / 阵列一致：MBD 默认界面
                .hasUI(true)
                        .uiTemplate(MachineUiBuilder.vacuumCombustor())
        .build();
        // 热罐：只进不出（对外 capabilityIO = NONE，全靠 CspHeat 隔空抽）
        settings.addTraitDefinition(new HeatDefinition());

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
                                Component.translatable("tooltip.new_horizoncore.vacuum_combustor.line1"),
                                Component.translatable("tooltip.new_horizoncore.vacuum_combustor.line2"),
                                Component.translatable("tooltip.new_horizoncore.vacuum_combustor.line3"),
                                Component.translatable("tooltip.new_horizoncore.vacuum_combustor.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(VacuumCombustorMachine::buildPattern);
        def.shapeInfoFactory(VacuumCombustorMachine::buildShapeInfos);
        return def;
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block lining = BuiltInRegistries.BLOCK.get(LINING);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block energyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 2026-12-15 用户定稿 · 模板规则：本机配方只有流体进（燃料+纯氧）与流体出（烟气+水），
        // 配方里没有电力输入 → 能源输入口不强制（保留可放、上限 1），只强制流体进出。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(fluidIn).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(fluidOut).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0))
                .or(Predicates.blocks(energyIn).setMaxGlobalLimited(1, 0));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate b = Predicates.blocks(lining);
        TraceabilityPredicate w = Predicates.blocks(glass);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        // ⚠ aisle(String...) 一次调用 = 一整层（参数是该层从后到前的各行）
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                // 插件口封板也是钛机壳：同一个 predicate，字符分开只为读图
                .where('V', x)
                .where('F', f)
                .where('B', b)
                .where('W', w)
                .where('.', Predicates.any())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    // ---------------- 热罐 ----------------

    private static final class HeatDefinition extends ForgeEnergyCapabilityTraitDefinition {
        HeatDefinition() {
            setName(TRAIT_HEAT);
            setCapacity(HEAT_CAPACITY);
            setMaxReceive(HEAT_PER_TICK);
            setMaxExtract(HEAT_CAPACITY);
            setRecipeHandlerIO(IO.OUT);
            // 不在 UI 里画「电」条：这不是电
            setGuiIO(IO.NONE);
            getCapabilityIO().setAllIO(IO.NONE);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new HeatTrait(machine, this);
        }
    }

    private static final class HeatTrait extends ForgeEnergyCapabilityTrait {
        HeatTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        /**
         * 永远交出同一个存储对象，不按 io 返回 null。
         *
         * <p>{@code capabilityIO = NONE} 时这份内容不会被挂到任何一面的 capability 上，
         * 但 MBD 内部（UI / 预览 / 同步）仍可能读它一次；返回 null 会直接空指针。
         */
        @Override
        public net.neoforged.neoforge.energy.IEnergyStorage getCapContent(IO io) {
            return storage;
        }

        /**
         * 只在<b>配方运行中</b>产热。
         *
         * <p>停机就停热是设计意图：燃料与氧气由配方消耗，没在烧就不该凭空出热。
         * 热量只是存进 {@code csp_heat_out}，附近的储罐每个扫描周期来抽（{@link CspHeat}），
         * 本机不做任何推送 —— 与聚光塔完全同一套口径。
         */
        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine machine = getMachine();
            if (machine == null || storage == null) {
                return;
            }
            final Level level = machine.getLevel();
            if (level == null || level.isClientSide) {
                return;
            }
            if (!(machine instanceof MBDMultiblockMachine multi) || !multi.isFormed()) {
                return;
            }
            final RecipeLogic logic = machine.getRecipeLogic();
            if (logic == null || !logic.isWorking()) {
                return;
            }
            storage.receiveEnergy(HEAT_PER_TICK, false);
        }
    }

    // ---------------- JEI 配方页 ----------------

    /**
     * 176×92：左物品输入槽 → 纯氧罐 → 进度箭头 → 冷凝水罐，底行能量与持续时间。
     *
     * <p>控件 id 是 MBD2 {@code bindCapIOUI} 写死的规则
     * {@code @<cap>_<io>_<index>}（cap = item / fluid / forge_energy，io = import / export）。
     */
    private static UITemplate buildRecipeUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(92.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(JEI_PANEL)));

        ItemSlot fuel = new ItemSlot();
        fuel.setId("@item_import_0");
        vanillaSlot(fuel);
        absolute(fuel, 9.0F, 26.0F, 18.0F, 18.0F);
        root.addChild(fuel);

        // 纯氧：燃料右侧的输入罐
        FluidSlot oxygen = new FluidSlot();
        oxygen.setId("@fluid_import_0");
        absolute(oxygen, 30.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(oxygen);

        ProgressBar progress = arrowBar("@progress_bar");
        absolute(progress, 54.0F, 25.0F, 20.0F, 20.0F);
        root.addChild(progress);

        // 燃烧生成水：输出罐
        FluidSlot water = new FluidSlot();
        water.setId("@fluid_export_0");
        absolute(water, 80.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(water);

        // 控制/点火用电（文字）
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
        absolute(energy, 108.0F, 8.0F, 60.0F, 12.0F);
        root.addChild(energy);

        Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, 108.0F, 22.0F, 60.0F, 10.0F);
        root.addChild(duration);

        return UITemplate.of(root);
    }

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
}
