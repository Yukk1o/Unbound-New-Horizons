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
 * 「高级化学氧化机」—— MBD2 单方块机器（2026-12-12 用户定稿，COREMOD 自有实现）。
 *
 * <p><b>注册</b>：方块/物品 ID = {@code new_horizoncore:advanced_chemical_oxidizer}，
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。
 *
 * <p><b>能力</b>：收录 MEK 化学氧化机全部配方（Mekanism 本体 22 + Elements 1 +
 * Extras 9 + KubeJS 氟气 1 = 33 条），格式同 MEK 氧化机：1 物品进 → 1 化学品出。
 * 单格物品槽（六面进出）、单格流体槽（六面输出）、单格化学品槽（六面输出）。
 *
 * <p><b>高级档规格</b>：储电 150000 FE、接收 5120 FE/t，配方统一 352 FE/t；
 * 工时按高级机默认 ×0.85（MEK 原生 100t → 85t）。
 *
 * <p><b>外观</b>：五面复用高级现代化机器外壳，正面是方形氧化视窗；
 * 待机熄火冷暗，工作时 4 帧竖排动画（炉火点亮、物料烧红、火花上升）。
 *
 * <p><b>GUI</b>：176×212 面板；左侧能量条（悬停白色选中框 + 电量文字）、
 * 单格物品/流体/化学品槽、单个进度箭头、底部原版背包。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedChemicalOxidizerMachine {

    /** 方块 / 物品 ID（COREMOD 自有命名空间）。 */
    public static final ResourceLocation ID = rl("advanced_chemical_oxidizer");
    /** 配方类型 {@code new_horizoncore:advanced_chemical_oxidizer}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("advanced_chemical_oxidizer");

    private static final ResourceLocation MODEL_IDLE = rl("block/advanced_chemical_oxidizer");
    private static final ResourceLocation MODEL_WORKING = rl("block/advanced_chemical_oxidizer_working");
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
    /** 流体 / 化学品罐容量（MEK 氧化最大 1600mB，留足余量）。 */
    private static final int TANK_CAPACITY = 32_000;
    private static final long CHEM_CAPACITY = 32_000L;

    public static final String TRAIT_ITEM_IN = "aco_item_input";
    public static final String TRAIT_FLUID_OUT = "aco_fluid_output";
    public static final String TRAIT_CHEM_OUT = "aco_chemical_output";
    public static final String TRAIT_ENERGY = "aco_energy";

    /** GUI 绑定 id（避开 MBD2 trait 自动绑定规则）。 */
    public static final String ENERGY_BAR = "ui:aco_energy_bar";
    public static final String ROW_ENERGY = "ui:aco_energy_text";
    public static final String ROW_PROGRESS = "ui:aco_progress_text";
    public static final String ITEM_IN_PREFIX = "ui:aco_item_in_";
    public static final String FLUID_OUT_PREFIX = "ui:aco_fluid_out_";
    public static final String CHEM_OUT_PREFIX = "ui:aco_chem_out_";

    private static final int ENERGY_FILL = 0xFFC62C2C;

    private AdvancedChemicalOxidizerMachine() {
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
        // 1 物品进 / 1 流体出 / 1 化学品出（JEI 配方页同规格）
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 0, 0, 1, 0, 1))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working.modelRenderer(MODEL_WORKING).lightLevel(2))
                .build();

        // 物品槽：单格，六面可进可出（IO.BOTH）；配方只把它当输入
        ItemSlotCapabilityTraitDefinition itemIn = itemTrait(TRAIT_ITEM_IN);
        // 流体 / 化学品：单格，六面输出
        FluidTankCapabilityTraitDefinition fluidOut = fluidTrait(TRAIT_FLUID_OUT, IO.OUT);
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
        settings.addTraitDefinition(fluidOut);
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
                                Component.literal("§7单方块：高级现代化机器外壳，正面方形氧化视窗动画"),
                                Component.literal("§8物品六面进出 / 流体、化学品六面输出，各一格"),
                                Component.literal("§8收录 MEK 化学氧化机全部 33 条配方（1 物品 → 1 化学品）"),
                                Component.literal("§8工时 ×0.85（100t→85t）；352 FE/t，储电 150000 FE")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    private static ItemSlotCapabilityTraitDefinition itemTrait(String name) {
        ItemSlotCapabilityTraitDefinition trait = new ItemSlotCapabilityTraitDefinition();
        trait.setName(name);
        trait.setSlotSize(1);
        // 配方只吃物品输入；但对外六面可进可出
        trait.setRecipeHandlerIO(IO.IN);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.BOTH);
        return trait;
    }

    private static FluidTankCapabilityTraitDefinition fluidTrait(String name, IO io) {
        FluidTankCapabilityTraitDefinition trait = new FluidTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(TANK_CAPACITY);
        trait.setRecipeHandlerIO(io);
        trait.setGuiIO(io);
        trait.getCapabilityIO().setAllIO(io);
        if (io == IO.OUT) {
            ToggleAutoIO autoIO = trait.getAutoIO();
            autoIO.setAllIO(IO.OUT);
            autoIO.setInterval(1);
            autoIO.setEnable(true);
        }
        return trait;
    }

    private static ChemicalTankCapabilityTraitDefinition chemTrait(String name, IO io) {
        ChemicalTankCapabilityTraitDefinition trait = new ChemicalTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(CHEM_CAPACITY);
        trait.setRecipeHandlerIO(io);
        trait.setGuiIO(io);
        trait.getCapabilityIO().setAllIO(io);
        if (io == IO.OUT) {
            ToggleAutoIO autoIO = trait.getAutoIO();
            autoIO.setAllIO(IO.OUT);
            autoIO.setInterval(1);
            autoIO.setEnable(true);
        }
        return trait;
    }

    /** 176x212 面板：能量条 + 单格物品/流体/化学品 + 箭头 + 背包。 */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(l -> l.width(176.0F).height(212.0F));
        root.style(s -> s.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = UiBind.label("gui.new_horizoncore.advanced_chemical_oxidizer.title", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 160.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 能量条：竖条 + 悬停白边（verticalBar 自带凹槽，不要重复画底）
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 26.0F, ENERGY_FILL);

        // 输入区：单格物品槽（y=26 起，避开顶部 MBD2 自带按钮）
        Label inLabel = UiBind.label("jei.unbound.label.input", 0xFF2E4C6B, Horizontal.LEFT);
        UiBind.absolute(inLabel, 26.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(inLabel);
        ItemSlot itemIn = UiBind.itemSlot(ITEM_IN_PREFIX + "0", 34.0F, 32.0F);
        root.addChild(itemIn);

        // 输出区：单格流体槽 + 单格化学品槽
        Label outLabel = UiBind.label("jei.unbound.label.output", 0xFF6B3A1E, Horizontal.LEFT);
        UiBind.absolute(outLabel, 112.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(outLabel);
        FluidSlot fluidOut = UiBind.fluidSlot(FLUID_OUT_PREFIX + "0", 112.0F, 32.0F, 18.0F, 18.0F);
        fluidOut.amountLabel.setDisplay(false);
        root.addChild(fluidOut);
        ChemicalSlot chemOut = UiBind.chemSlot(CHEM_OUT_PREFIX + "0", 136.0F, 32.0F);
        chemOut.amountLabel.setDisplay(false);
        root.addChild(chemOut);

        // 单个进度箭头 + 独占一行的百分比与电量文字
        ProgressBar progress = arrowBar("ui:aco_progress_bar");
        UiBind.absolute(progress, 79.0F, 32.0F, 20.0F, 20.0F);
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
        inventory.apply(AdvancedChemicalOxidizerMachine::vanillaSlot);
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
                        "gui.new_horizoncore.advanced_chemical_oxidizer.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1]))));
        UiBind.bindRow(ui, ROW_ENERGY, new IntSupplier[] {stored, capacity},
                v -> Component.translatable("gui.new_horizoncore.advanced_chemical_oxidizer.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        ItemSlotCapabilityTrait itemIn = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_ITEM_IN);
        UiBind.bindItemSlots(ui, ITEM_IN_PREFIX,
                itemIn == null ? List.of() : List.of(itemIn));

        FluidTankCapabilityTrait fluidOut = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_FLUID_OUT);
        UiBind.bindFluidSlots(ui, FLUID_OUT_PREFIX,
                fluidOut == null ? List.of() : List.of(fluidOut.storages[0]));

        ChemicalTankCapabilityTrait chemOut = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM_OUT);
        UiBind.bindChemSlots(ui, CHEM_OUT_PREFIX,
                chemOut == null ? List.of() : List.of(chemOut));

        UiBind.bindRow(ui, ROW_PROGRESS, new IntSupplier[] {
                () -> {
                    var logic = machine.getRecipeLogic();
                    return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
                }
        }, v -> Component.translatable("gui.new_horizoncore.advanced_chemical_oxidizer.progress", v[0]));
    }
}
