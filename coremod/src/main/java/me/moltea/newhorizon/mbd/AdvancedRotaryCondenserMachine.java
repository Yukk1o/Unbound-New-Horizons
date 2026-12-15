package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import org.appliedenergistics.yoga.YogaOverflow;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 「高级旋转冷凝器」—— MBD2 单方块机器（2026-12-10 用户定稿）。
 *
 * <p><b>定位</b>：MEK 旋转冷凝器的高级版。气 ↔ 液两态互转（gas ⇄ fluid），
 * 配方用 {@code unbound:advanced_rotary}，内容由 MEK 的 {@code mekanism:rotary}
 * 全表复制：单次吞吐 ×1.35（20mB → 27mB，保持 1:1 互转比），
 * 工时 ×0.85（20t → 17t），功率 486 FE/t。
 *
 * <p><b>接口</b>：流体与 MEK 化学品都<b>六面</b>可进可出（进出各一口），
 * 不区分面；没有物品接口。
 *
 * <p><b>外观</b>：外壳 = 高级现代化机器外壳（kubejs:elite_machine_casing 的六面贴图），
 * 正面窗口是银色转轮 + 青色叶轮，工作时按 8 帧 mcmeta 动画旋转。
 *
 * <p><b>GUI</b>（176×166，与高级装配机同一套面板/槽位皮肤）：
 * 左边能量条 → 流体入口 → 化学品入口；中间单个进度箭头 + 百分比；
 * 右边流体出口 → 化学品出口；底部玩家背包。
 * 百分比与能量条 hover 描边沿用 {@link BasicAssemblerUiBinding} 的 id 约定。
 */
@EventBusSubscriber(modid = "new_horizoncore", bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedRotaryCondenserMachine {

    public static final ResourceLocation ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "advanced_rotary_condenser");

    /** 配方类型：unbound:advanced_rotary。 */
    public static final ResourceLocation RECIPE_TYPE_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "advanced_rotary");

    private static final ResourceLocation MODEL_IDLE =
            ResourceLocation.fromNamespaceAndPath("unbound", "block/advanced_rotary_condenser");
    private static final ResourceLocation MODEL_WORKING =
            ResourceLocation.fromNamespaceAndPath("unbound", "block/advanced_rotary_condenser_working");

    /** 创造页：UNBOUND-新视野：设备。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/machine_panel.png");

    private static final ResourceLocation JEI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");

    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /** 额定功率（FE/t）：配方里的 forge_energy 都是这个值。 */
    public static final int FE_PER_TICK = 486;
    /** 缓冲：约 400 tick 满功率。 */
    private static final int FE_CAPACITY = FE_PER_TICK * 400;
    /** 单面进电上限：留 2 倍余量，管道预充也吃得下。 */
    private static final int FE_RECEIVE = FE_PER_TICK * 20;

    /** 单罐容量：单次 27mB，留大余量给管道预灌与多份连跑。 */
    private static final int TANK_CAPACITY = 16_000;
    /** 化学品罐容量。 */
    private static final long CHEM_CAPACITY = 16_000L;

    // ---- 界面几何：左「能量条 10 + 4px 间距 + 流体 20 + 4px 间距 + 化学品 20」 ----
    private static final float FE_X = 9.0F;
    private static final float FE_Y = 20.0F;
    private static final float FE_W = 10.0F;
    private static final float FE_H = 54.0F;

    private static final float FLUID_IN_X = 23.0F;
    private static final float CHEM_IN_X = 47.0F;
    private static final float TANK_Y = 20.0F;
    private static final float TANK_W = 20.0F;
    private static final float TANK_H = 54.0F;

    private static final float ARROW_X = 79.0F;
    private static final float ARROW_Y = 37.0F;

    private static final float FLUID_OUT_X = 116.0F;
    private static final float CHEM_OUT_X = 140.0F;

    /** 凹槽配色（与高级装配机逐像素一致，也与 MBD2 流体槽同色）。 */
    private static final int TROUGH_OUTLINE = 0xFF0D0D11;
    private static final int TROUGH_RING = 0xFF231C26;
    private static final int TROUGH_FILL = 0xFF2F2A34;

    private AdvancedRotaryCondenserMachine() {
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(buildDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 给配方类型挂专用 JEI 模板：流体 / 化学品 / 能量 / 输出四类槽位都画出来，
        // 否则 JEI 里只有一个空壳 "Recipe"。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 1, 1, 1, 1))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState.Builder<? extends MachineState> rootBuilder = MachineState.baseBuilder();
        rootBuilder.modelRenderer(MODEL_IDLE);
        rootBuilder.shape(Shapes.block());
        rootBuilder.lightLevel(0);
        rootBuilder.child("working", working -> working.modelRenderer(MODEL_WORKING));
        MachineState rootState = rootBuilder.build();

        // 流体入口：六面均可注入
        FluidTankCapabilityTraitDefinition fluidInput = new FluidTankCapabilityTraitDefinition();
        fluidInput.setName("fluid_input");
        fluidInput.setTankSize(1);
        fluidInput.setCapacity(TANK_CAPACITY);
        fluidInput.setRecipeHandlerIO(IO.IN);
        fluidInput.setGuiIO(IO.IN);
        fluidInput.getCapabilityIO().setAllIO(IO.IN);

        // 流体出口：六面均可抽出
        FluidTankCapabilityTraitDefinition fluidOutput = new FluidTankCapabilityTraitDefinition();
        fluidOutput.setName("fluid_output");
        fluidOutput.setTankSize(1);
        fluidOutput.setCapacity(TANK_CAPACITY);
        fluidOutput.setRecipeHandlerIO(IO.OUT);
        fluidOutput.setGuiIO(IO.OUT);
        fluidOutput.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO fluidOutAuto = fluidOutput.getAutoIO();
        fluidOutAuto.setAllIO(IO.OUT);
        fluidOutAuto.setInterval(1);
        fluidOutAuto.setEnable(true);

        // MEK 化学品入口：六面均可注入
        ChemicalTankCapabilityTraitDefinition chemicalInput = new ChemicalTankCapabilityTraitDefinition();
        chemicalInput.setName("chemical_input");
        chemicalInput.setTankSize(1);
        chemicalInput.setCapacity(CHEM_CAPACITY);
        chemicalInput.setRecipeHandlerIO(IO.IN);
        chemicalInput.setGuiIO(IO.IN);
        chemicalInput.getCapabilityIO().setAllIO(IO.IN);

        // MEK 化学品出口：六面均可抽出
        ChemicalTankCapabilityTraitDefinition chemicalOutput = new ChemicalTankCapabilityTraitDefinition();
        chemicalOutput.setName("chemical_output");
        chemicalOutput.setTankSize(1);
        chemicalOutput.setCapacity(CHEM_CAPACITY);
        chemicalOutput.setRecipeHandlerIO(IO.OUT);
        chemicalOutput.setGuiIO(IO.OUT);
        chemicalOutput.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO chemOutAuto = chemicalOutput.getAutoIO();
        chemOutAuto.setAllIO(IO.OUT);
        chemOutAuto.setInterval(1);
        chemOutAuto.setEnable(true);

        // FE：六面均可输入
        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName("energy");
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(FE_RECEIVE);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.getCapabilityIO().setAllIO(IO.IN);

        final UITemplate ui = buildUI();

        final ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .uiTemplate(ui)
                .build();
        settings.addTraitDefinition(fluidInput);
        settings.addTraitDefinition(fluidOutput);
        settings.addTraitDefinition(chemicalInput);
        settings.addTraitDefinition(chemicalOutput);
        settings.addTraitDefinition(energy);

        final ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // ALL 会允许朝上/下放置，MBD2 的相对朝向计算对 UP 会抛异常，只留水平
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic)
                .build();
    }

    /** 机器界面：左能量条 + 流体/化学品入口，中间箭头，右流体/化学品出口。 */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(166.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = label("gui.unbound.advanced_rotary_condenser.title", 0xFF404040);
        absolute(title, 6.0F, 3.0F, 140.0F, 10.0F);
        root.addChild(title);

        root.addChild(rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 能量条凹槽两层底色（ProgressBar 压在上面，padding 2 露出边框）
        root.addChild(rect(FE_X, FE_Y, FE_W, FE_H, TROUGH_OUTLINE));
        root.addChild(rect(FE_X + 1.0F, FE_Y + 1.0F, FE_W - 2.0F, FE_H - 2.0F, TROUGH_RING));

        // 入口：流体 + 化学品
        FluidSlot fluidIn = new FluidSlot();
        fluidIn.setId("ui:fluid_input_0");
        absolute(fluidIn, FLUID_IN_X, TANK_Y, TANK_W, TANK_H);
        root.addChild(fluidIn);

        ChemicalSlot chemIn = new ChemicalSlot();
        chemIn.setId("ui:chemical_input_0");
        chemIn.setFillDirection(FillDirection.DOWN_TO_UP);
        chemIn.amountLabel.setDisplay(false);
        absolute(chemIn, CHEM_IN_X, TANK_Y, TANK_W, TANK_H);
        root.addChild(chemIn);

        // 进度箭头 + 百分比
        ProgressBar progress = arrowBar("ui:progress_bar");
        absolute(progress, ARROW_X, ARROW_Y, 20.0F, 20.0F);
        root.addChild(progress);

        Label percentLabel = label("gui.unbound.advanced_rotary_condenser.progress", 0xFF606060, Horizontal.CENTER);
        percentLabel.setId(BasicAssemblerUiBinding.PERCENT_ID);
        absolute(percentLabel, ARROW_X - 2.0F, ARROW_Y + 21.0F, 24.0F, 9.0F);
        root.addChild(percentLabel);

        // 出口：流体 + 化学品
        FluidSlot fluidOut = new FluidSlot();
        fluidOut.setId("ui:fluid_output_0");
        absolute(fluidOut, FLUID_OUT_X, TANK_Y, TANK_W, TANK_H);
        root.addChild(fluidOut);

        ChemicalSlot chemOut = new ChemicalSlot();
        chemOut.setId("ui:chemical_output_0");
        chemOut.setFillDirection(FillDirection.DOWN_TO_UP);
        chemOut.amountLabel.setDisplay(false);
        absolute(chemOut, CHEM_OUT_X, TANK_Y, TANK_W, TANK_H);
        root.addChild(chemOut);

        // 能量条：自下向上填充
        ProgressBar energyBar = new ProgressBar();
        energyBar.setId("ui:energy");
        energyBar.progressBarStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
        energyBar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(2.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energyBar.barBackground.style(style -> style.backgroundTexture(new ColorRectTexture(TROUGH_FILL)));
        energyBar.bar.style(style -> style.backgroundTexture(new ColorRectTexture(0xFFC62C2C)));
        energyBar.label(label -> label.setDisplay(false));
        absolute(energyBar, FE_X, FE_Y, FE_W, FE_H);
        root.addChild(energyBar);

        // 能量条 hover 描边：外扩 1px 的 4 条白线（id 与装配机一致，绑定逻辑复用）
        final float hx = FE_X - 1.0F;
        final float hy = FE_Y - 1.0F;
        final float hw = FE_W + 2.0F;
        final float hh = FE_H + 2.0F;
        UIElement[] outlines = {
                rect(hx, hy, hw, 1.0F, 0xFFFFFFFF),
                rect(hx, hy + hh - 1.0F, hw, 1.0F, 0xFFFFFFFF),
                rect(hx, hy, 1.0F, hh, 0xFFFFFFFF),
                rect(hx + hw - 1.0F, hy, 1.0F, hh, 0xFFFFFFFF)
        };
        for (UIElement line : outlines) {
            line.setId(BasicAssemblerUiBinding.ENERGY_HOVER_ID);
            line.setDisplay(false);
            line.style(style -> style.zIndex(20));
            root.addChild(line);
        }

        // 背包
        Label invLabel = label("gui.unbound.advanced_rotary_condenser.inventory", 0xFF404040);
        absolute(invLabel, 8.0F, 74.0F, 60.0F, 9.0F);
        root.addChild(invLabel);

        InventorySlots inventory = new InventorySlots();
        inventory.apply(AdvancedRotaryCondenserMachine::vanillaSlot);
        absolute(inventory, 8.0F, 84.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /**
     * JEI 配方页（176×92）：流体进 / 化学品进 → 箭头 → 流体出 / 化学品出。
     *
     * <p>控件 id 走 MBD2 {@code bindCapIOUI} 的约定：{@code @<capName>_<ioName>_<index>}，
     * capName = fluid / mek_chemical / forge_energy，ioName = import / export。
     * 同一条配方只会填其中一侧（冷凝 = 流体进化学品出，蒸发 = 化学品进流体出），
     * 另一侧空着即可，玩家看得懂方向。
     */
    private static UITemplate buildRecipeUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(92.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(JEI_PANEL)));

        FluidSlot fluidIn = new FluidSlot();
        fluidIn.setId("@fluid_import_0");
        absolute(fluidIn, 12.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(fluidIn);

        ChemicalSlot chemIn = new ChemicalSlot();
        chemIn.setId("@mek_chemical_import_0");
        chemIn.setFillDirection(FillDirection.DOWN_TO_UP);
        chemIn.amountLabel.setDisplay(false);
        absolute(chemIn, 36.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(chemIn);

        ProgressBar progress = arrowBar("@progress_bar");
        absolute(progress, 66.0F, 25.0F, 20.0F, 20.0F);
        root.addChild(progress);

        FluidSlot fluidOut = new FluidSlot();
        fluidOut.setId("@fluid_export_0");
        absolute(fluidOut, 96.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(fluidOut);

        ChemicalSlot chemOut = new ChemicalSlot();
        chemOut.setId("@mek_chemical_export_0");
        chemOut.setFillDirection(FillDirection.DOWN_TO_UP);
        chemOut.amountLabel.setDisplay(false);
        absolute(chemOut, 120.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(chemOut);

        // 耗能：只要一行文字（底框全透明，只留 label）
        ProgressBar energyBar = new ProgressBar();
        energyBar.setId("@forge_energy_import_0");
        energyBar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energyBar.barBackground.style(style -> style.background(IGuiTexture.EMPTY));
        energyBar.bar.style(style -> style.background(IGuiTexture.EMPTY));
        energyBar.label(label -> label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT)));
        absolute(energyBar, 12.0F, 68.0F, 70.0F, 12.0F);
        root.addChild(energyBar);

        Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, 88.0F, 69.0F, 80.0F, 10.0F);
        root.addChild(duration);

        return UITemplate.of(root);
    }

    /** 进度箭头：灰箭头打底，白色箭头按进度自左向右「揭开」（不压缩贴图）。 */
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

    private static Label label(String translationKey, int color) {
        return label(translationKey, color, Horizontal.LEFT);
    }

    private static Label label(String translationKey, int color, Horizontal align) {
        Label label = new Label();
        label.setValue(net.minecraft.network.chat.Component.translatable(translationKey));
        label.textStyle(style -> style.fontSize(8.0F)
                .textColor(color)
                .textShadow(false)
                .textAlignHorizontal(align));
        return label;
    }

    private static void vanillaSlot(com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot slot) {
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(
                ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png"))));
    }

    private static UIElement rect(float x, float y, float width, float height, int color) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, width, height);
        return element;
    }

    private static void absolute(UIElement element, float x, float y, float width, float height) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(width).height(height));
    }
}
