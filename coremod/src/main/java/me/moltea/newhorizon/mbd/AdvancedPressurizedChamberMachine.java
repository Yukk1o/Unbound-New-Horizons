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
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import java.util.List;
import java.util.function.IntSupplier;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import org.appliedenergistics.yoga.YogaOverflow;

/**
 * 「高级化学加压室」—— MBD2 单方块机器（2026-12-12 用户定稿，COREMOD 自有实现）。
 *
 * <p><b>注册</b>：方块/物品 ID = {@code new_horizoncore:advanced_pressurized_chamber}，
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。
 *
 * <p><b>能力</b>：收录 MEK 加压反应室（Pressurized Reaction Chamber）全部配方
 * （mekanism:reaction：Mekanism 本体 14 + Elements 2 + Extras 3 + KubeJS 2 = 21 条，
 * 其中 5 条 compound 复合配料拆成简单 tag 后共 26 条）。
 * 槽位：1 流体进 / 1 化学品进 / 1 物品进 / 1 物品出 / 1 化学品出；
 * 对外六面全部可进出（capabilityIO=IO.BOTH），配方逻辑按 IN/OUT 区分。
 *
 * <p><b>高级档规格</b>：储电 150000 FE、接收 5120 FE/t，配方统一 352 FE/t；
 * 工时按高级机默认 ×0.85。
 *
 * <p><b>外观</b>：五面复用高级现代化机器外壳，正面是方形高压视窗；
 * 待机熄火冷暗（活塞停顶部），工作时 4 帧竖排动画（活塞下压 + 压力辉光 + 电弧）。
 *
 * <p><b>GUI</b>：176×212 面板；左侧能量条（悬停白色选中框 + 电量文字）、
 * 输入区物品/流体/化学品各一格、输出区物品/化学品各一格、进度箭头、底部原版背包。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedPressurizedChamberMachine {

    /** 方块 / 物品 ID（COREMOD 自有命名空间）。 */
    public static final ResourceLocation ID = rl("advanced_pressurized_chamber");
    /** 配方类型 {@code new_horizoncore:advanced_pressurized_chamber}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("advanced_pressurized_chamber");

    private static final ResourceLocation MODEL_IDLE = rl("block/advanced_pressurized_chamber");
    private static final ResourceLocation MODEL_WORKING = rl("block/advanced_pressurized_chamber_working");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    private static final ResourceLocation GUI_PANEL = rl("textures/gui/nh_panel_tall.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /** 高级机器统一储电 / 接收规格。 */
    private static final int FE_CAPACITY = 150_000;
    private static final int FE_RECEIVE = 5_120;
    /** 流体 / 化学品罐容量（MEK 加压反应室单项最大 1000mB，留足余量）。 */
    private static final int TANK_CAPACITY = 32_000;
    private static final long CHEM_CAPACITY = 32_000L;

    public static final String TRAIT_ITEM_IN = "apc_item_input";
    public static final String TRAIT_ITEM_OUT = "apc_item_output";
    public static final String TRAIT_FLUID_IN = "apc_fluid_input";
    public static final String TRAIT_CHEM_IN = "apc_chemical_input";
    public static final String TRAIT_CHEM_OUT = "apc_chemical_output";
    public static final String TRAIT_ENERGY = "apc_energy";

    /** GUI 绑定 id（避开 MBD2 trait 自动绑定规则）。 */
    public static final String ENERGY_BAR = "ui:apc_energy_bar";
    public static final String ROW_ENERGY = "ui:apc_energy_text";
    public static final String ROW_PROGRESS = "ui:apc_progress_text";
    public static final String ITEM_IN_PREFIX = "ui:apc_item_in_";
    public static final String ITEM_OUT_PREFIX = "ui:apc_item_out_";
    public static final String FLUID_IN_PREFIX = "ui:apc_fluid_in_";
    public static final String CHEM_IN_PREFIX = "ui:apc_chem_in_";
    public static final String CHEM_OUT_PREFIX = "ui:apc_chem_out_";

    private static final int ENERGY_FILL = 0xFFC62C2C;

    private AdvancedPressurizedChamberMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(buildDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 1 物品进 / 1 物品出 / 1 流体进 / 0 流体出 / 1 化学品进 / 1 化学品出
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 0, 1, 1))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working.modelRenderer(MODEL_WORKING).lightLevel(2))
                .build();

        // 所有槽对外六面可进可出（用户要求「任何角度输入输出」）；
        // 配方逻辑 IO 按用途区分：物品/流体/化学品进 = IN，物品/化学品出 = OUT。
        ItemSlotCapabilityTraitDefinition itemIn = itemTrait(TRAIT_ITEM_IN, IO.IN);
        ItemSlotCapabilityTraitDefinition itemOut = itemTrait(TRAIT_ITEM_OUT, IO.OUT);
        FluidTankCapabilityTraitDefinition fluidIn = fluidTrait(TRAIT_FLUID_IN);
        ChemicalTankCapabilityTraitDefinition chemIn = chemTrait(TRAIT_CHEM_IN, IO.IN);
        ChemicalTankCapabilityTraitDefinition chemOut = chemTrait(TRAIT_CHEM_OUT, IO.OUT);

        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName(TRAIT_ENERGY);
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(FE_RECEIVE);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.getCapabilityIO().setAllIO(IO.IN);

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildUI())
                .build();
        settings.addTraitDefinition(itemIn);
        settings.addTraitDefinition(itemOut);
        settings.addTraitDefinition(fluidIn);
        settings.addTraitDefinition(chemIn);
        settings.addTraitDefinition(chemOut);
        settings.addTraitDefinition(energy);

        ConfigRecipeLogicSettings logic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(root)
                .blockProperties(ConfigBlockProperties.builder()
                        // ALL 会允许朝上/下，MBD2 相对朝向计算遇到 UP 会抛异常
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.literal("§7单方块：高级现代化机器外壳，正面方形高压视窗动画"),
                                Component.literal("§8物品/流体/化学品六面可进出：1 流体进 + 1 化学品进 + 1 物品进"),
                                Component.literal("§8输出 1 物品 + 1 化学品；收录 MEK 加压反应室全部 21 条配方"),
                                Component.literal("§8工时 ×0.85；352 FE/t，储电 150000 FE")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    /**
     * 物品槽：对外六面 BOTH（任何角度都能进出），配方逻辑 IO 按用途。
     */
    private static ItemSlotCapabilityTraitDefinition itemTrait(String name, IO recipeIO) {
        ItemSlotCapabilityTraitDefinition trait = new ItemSlotCapabilityTraitDefinition();
        trait.setName(name);
        trait.setSlotSize(1);
        trait.setRecipeHandlerIO(recipeIO);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.BOTH);
        if (recipeIO == IO.OUT) {
            ToggleAutoIO autoIO = trait.getAutoIO();
            autoIO.setAllIO(IO.OUT);
            autoIO.setInterval(1);
            autoIO.setEnable(true);
        }
        return trait;
    }

    /** 流体罐：1 格，配方只吃输入；对外六面 BOTH。 */
    private static FluidTankCapabilityTraitDefinition fluidTrait(String name) {
        FluidTankCapabilityTraitDefinition trait = new FluidTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(TANK_CAPACITY);
        trait.setRecipeHandlerIO(IO.IN);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.BOTH);
        return trait;
    }

    /** 化学品罐：1 格，配方 IO 按用途；对外六面 BOTH。 */
    private static ChemicalTankCapabilityTraitDefinition chemTrait(String name, IO recipeIO) {
        ChemicalTankCapabilityTraitDefinition trait = new ChemicalTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(CHEM_CAPACITY);
        trait.setRecipeHandlerIO(recipeIO);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.BOTH);
        if (recipeIO == IO.OUT) {
            ToggleAutoIO autoIO = trait.getAutoIO();
            autoIO.setAllIO(IO.OUT);
            autoIO.setInterval(1);
            autoIO.setEnable(true);
        }
        return trait;
    }

    /** 176x212 面板：能量条 + 输入 3 格 / 输出 2 格 + 箭头 + 背包。 */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(l -> l.width(176.0F).height(212.0F));
        root.style(s -> s.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = UiBind.label("gui.new_horizoncore.advanced_pressurized_chamber.title", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 160.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 能量条：竖条 + 悬停白边（verticalBar 自带凹槽，不要重复画底）
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 26.0F, ENERGY_FILL);

        // 输入区：物品 / 流体 / 化学品 各一格（y=26 起，避开顶部 MBD2 自带按钮）
        Label inLabel = UiBind.label("jei.unbound.label.input", 0xFF2E4C6B, Horizontal.LEFT);
        UiBind.absolute(inLabel, 26.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(inLabel);
        ItemSlot itemIn = UiBind.itemSlot(ITEM_IN_PREFIX + "0", 26.0F, 28.0F);
        root.addChild(itemIn);
        FluidSlot fluidIn = UiBind.fluidSlot(FLUID_IN_PREFIX + "0", 26.0F, 50.0F, 18.0F, 18.0F);
        fluidIn.amountLabel.setDisplay(false);
        root.addChild(fluidIn);
        ChemicalSlot chemIn = UiBind.chemSlot(CHEM_IN_PREFIX + "0", 26.0F, 72.0F);
        chemIn.amountLabel.setDisplay(false);
        root.addChild(chemIn);

        // 输出区：物品 + 化学品 各一格
        Label outLabel = UiBind.label("jei.unbound.label.output", 0xFF6B3A1E, Horizontal.LEFT);
        UiBind.absolute(outLabel, 118.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(outLabel);
        ItemSlot itemOut = UiBind.itemSlot(ITEM_OUT_PREFIX + "0", 118.0F, 28.0F);
        root.addChild(itemOut);
        ChemicalSlot chemOut = UiBind.chemSlot(CHEM_OUT_PREFIX + "0", 118.0F, 50.0F);
        chemOut.amountLabel.setDisplay(false);
        root.addChild(chemOut);

        // 单个进度箭头 + 独占一行的百分比与电量文字
        ProgressBar progress = arrowBar("ui:apc_progress_bar");
        UiBind.absolute(progress, 79.0F, 42.0F, 20.0F, 20.0F);
        root.addChild(progress);

        Label energyText = new Label();
        energyText.setId(ROW_ENERGY);
        energyText.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040).textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT));
        UiBind.absolute(energyText, 8.0F, 92.0F, 160.0F, 9.0F);
        root.addChild(energyText);

        Label progressText = new Label();
        progressText.setId(ROW_PROGRESS);
        progressText.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        UiBind.absolute(progressText, 8.0F, 104.0F, 160.0F, 9.0F);
        root.addChild(progressText);

        // 背包（原版 3 行 + hotbar，必须 apply(vanillaSlot)）
        Label inv = UiBind.label("gui.unbound.advanced_assembler.inventory", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(inv, 8.0F, 120.0F, 60.0F, 9.0F);
        root.addChild(inv);
        InventorySlots inventory = new InventorySlots();
        inventory.apply(AdvancedPressurizedChamberMachine::vanillaSlot);
        UiBind.absolute(inventory, 8.0F, 130.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /** GUI 进度箭头：灰底 + 固定白箭头由 scissor 揭开，不被压扁。 */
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
            UiBind.absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        return bar;
    }

    private static void vanillaSlot(ItemSlot slot) {
        slot.style(s -> s.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    // ── GUI 数据绑定入口（由 NHUiBinding 调用）────────────────────────────

    /** 绑定本机能量条（含悬停白框与电量文字）、各槽位与进度文字。 */
    public static void bindMachineUi(com.lowdragmc.lowdraglib2.gui.ui.UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait energy = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
        IntSupplier stored = () -> energy == null ? 0 : energy.storage.getEnergyStored();
        IntSupplier capacity = () -> energy == null ? 0 : energy.storage.getMaxEnergyStored();
        UiBind.bindBar(ui, ENERGY_BAR, stored, capacity);
        UiBind.bindHoverLines(ui, ENERGY_BAR);
        UiBind.bindTooltip(ui, ENERGY_BAR, new IntSupplier[] {stored, capacity},
                v -> List.of(Component.translatable(
                        "gui.new_horizoncore.advanced_pressurized_chamber.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1]))));
        UiBind.bindRow(ui, ROW_ENERGY, new IntSupplier[] {stored, capacity},
                v -> Component.translatable("gui.new_horizoncore.advanced_pressurized_chamber.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        ItemSlotCapabilityTrait itemIn = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_ITEM_IN);
        UiBind.bindItemSlots(ui, ITEM_IN_PREFIX,
                itemIn == null ? List.of() : List.of(itemIn));
        ItemSlotCapabilityTrait itemOut = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_ITEM_OUT);
        UiBind.bindItemSlots(ui, ITEM_OUT_PREFIX,
                itemOut == null ? List.of() : List.of(itemOut));

        FluidTankCapabilityTrait fluidIn = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_FLUID_IN);
        UiBind.bindFluidSlots(ui, FLUID_IN_PREFIX,
                fluidIn == null ? List.of() : List.of(fluidIn.storages[0]));

        ChemicalTankCapabilityTrait chemIn = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM_IN);
        UiBind.bindChemSlots(ui, CHEM_IN_PREFIX,
                chemIn == null ? List.of() : List.of(chemIn));
        ChemicalTankCapabilityTrait chemOut = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM_OUT);
        UiBind.bindChemSlots(ui, CHEM_OUT_PREFIX,
                chemOut == null ? List.of() : List.of(chemOut));

        UiBind.bindRow(ui, ROW_PROGRESS, new IntSupplier[] {
                () -> {
                    var logic = machine.getRecipeLogic();
                    return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
                }
        }, v -> Component.translatable("gui.new_horizoncore.advanced_pressurized_chamber.progress", v[0]));
    }
}
