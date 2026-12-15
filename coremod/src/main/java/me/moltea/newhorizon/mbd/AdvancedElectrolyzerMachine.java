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
import java.util.Arrays;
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
 * 「高级电解分离器」—— MBD2 单方块机器（2026-12-12 用户定稿，COREMOD 自有实现）。
 *
 * <p><b>注册</b>：方块/物品 ID = {@code new_horizoncore:advanced_electrolyzer}，
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。
 *
 * <p><b>能力</b>：收录 MEK 电解分离器（含 Generators / Elements 附属）与 LTX 电解离心机
 * 除泥巴、染料提取外的全部电解配方，外加 KubeJS 动态注册的钛线 5 条 + 锰线 1 条。
 * 物品、流体、MEK 化学品各有 2 输入 + 2 输出，六面均可接；FE 只进不出。
 *
 * <p><b>高级档规格</b>：储电 150000 FE、接收 5120 FE/t，配方统一 352 FE/t。
 *
 * <p><b>外观</b>：五面复用高级现代化机器外壳，正面是电解视窗；
 * 待机静态 16×16，工作时 4 帧竖排动画（电极辉光、电弧跳动、气泡上升）。
 *
 * <p><b>GUI</b>：176×212 面板；左侧能量条（悬停白色选中框 + 电量文字）、
 * 物品/流体/化学品各 2 进 2 出、单个进度箭头、底部原版背包。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedElectrolyzerMachine {

    /** 方块 / 物品 ID（COREMOD 自有命名空间）。 */
    public static final ResourceLocation ID = rl("advanced_electrolyzer");
    /** 配方类型 {@code new_horizoncore:advanced_electrolyzer}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("advanced_electrolyzer");

    private static final ResourceLocation MODEL_IDLE = rl("block/advanced_electrolyzer");
    private static final ResourceLocation MODEL_WORKING = rl("block/advanced_electrolyzer_working");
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
    /** 流体 / 化学品罐容量（电解单批最大 2000mB，留足预灌余量）。 */
    private static final int TANK_CAPACITY = 32_000;
    private static final long CHEM_CAPACITY = 32_000L;

    public static final String TRAIT_ITEM_IN = "ae_item_input";
    public static final String TRAIT_ITEM_OUT = "ae_item_output";
    public static final String TRAIT_FLUID_IN = "ae_fluid_input";
    public static final String TRAIT_FLUID_OUT = "ae_fluid_output";
    public static final String TRAIT_CHEM_IN = "ae_chemical_input";
    public static final String TRAIT_CHEM_OUT = "ae_chemical_output";
    public static final String TRAIT_ENERGY = "ae_energy";

    /** GUI 绑定 id（避开 MBD2 trait 自动绑定规则）。 */
    public static final String ENERGY_BAR = "ui:ae_energy_bar";
    public static final String ROW_ENERGY = "ui:ae_energy_text";
    public static final String ROW_PROGRESS = "ui:ae_progress_text";
    public static final String ITEM_IN_PREFIX = "ui:ae_item_in_";
    public static final String ITEM_OUT_PREFIX = "ui:ae_item_out_";
    public static final String FLUID_IN_PREFIX = "ui:ae_fluid_in_";
    public static final String FLUID_OUT_PREFIX = "ui:ae_fluid_out_";
    public static final String CHEM_IN_PREFIX = "ui:ae_chem_in_";
    public static final String CHEM_OUT_PREFIX = "ui:ae_chem_out_";

    private static final int ENERGY_FILL = 0xFFC62C2C;

    private AdvancedElectrolyzerMachine() {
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
        // 2 物品进 / 2 物品出 / 2 流体进 / 2 流体出 / 2 化学品进 / 2 化学品出
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(2, 2, 2, 2, 2, 2))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working.modelRenderer(MODEL_WORKING).lightLevel(2))
                .build();

        ItemSlotCapabilityTraitDefinition itemIn = itemTrait(TRAIT_ITEM_IN, 2, IO.IN);
        ItemSlotCapabilityTraitDefinition itemOut = itemTrait(TRAIT_ITEM_OUT, 2, IO.OUT);
        FluidTankCapabilityTraitDefinition fluidIn = fluidTrait(TRAIT_FLUID_IN, IO.IN);
        FluidTankCapabilityTraitDefinition fluidOut = fluidTrait(TRAIT_FLUID_OUT, IO.OUT);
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
        settings.addTraitDefinition(fluidOut);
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
                                Component.literal("§7单方块：高级现代化机器外壳，正面电解视窗动画"),
                                Component.literal("§8物品/流体/化学品各 2 进 2 出，六面可接"),
                                Component.literal("§8收录 MEK 电解分离器 + LTX 电解离心机全部电解配方（除泥巴/染料）"),
                                Component.literal("§8KubeJS 钛线 5 条 + 锰线 1 条已同步；352 FE/t，储电 150000 FE")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    private static ItemSlotCapabilityTraitDefinition itemTrait(String name, int size, IO io) {
        ItemSlotCapabilityTraitDefinition trait = new ItemSlotCapabilityTraitDefinition();
        trait.setName(name);
        trait.setSlotSize(size);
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

    private static FluidTankCapabilityTraitDefinition fluidTrait(String name, IO io) {
        FluidTankCapabilityTraitDefinition trait = new FluidTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(2);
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
        trait.setTankSize(2);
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

    /** 176x212 面板：能量条 + 6 组 IO + 箭头 + 背包。 */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(l -> l.width(176.0F).height(212.0F));
        root.style(s -> s.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = UiBind.label("gui.new_horizoncore.advanced_electrolyzer.title", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 150.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 能量条：竖条 + 悬停白边（verticalBar 自带凹槽，不要重复画底）
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 26.0F, ENERGY_FILL);
        // 电量独占一行，放在所有 IO 槽下方，避免压住化学品格
        Label energyText = new Label();
        energyText.setId(ROW_ENERGY);
        energyText.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040).textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT));
        UiBind.absolute(energyText, 8.0F, 92.0F, 160.0F, 9.0F);
        root.addChild(energyText);

        // 输入：物品 / 流体 / 化学品（各 2）
        // y=16 让开顶部 MBD2 自带按钮（0~12），y=26 起排槽位
        Label inLabel = UiBind.label("jei.unbound.label.input", 0xFF2E4C6B, Horizontal.LEFT);
        UiBind.absolute(inLabel, 26.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(inLabel);
        addItemSlots(root, ITEM_IN_PREFIX, 26.0F, 26.0F);
        addFluidSlots(root, FLUID_IN_PREFIX, 26.0F, 48.0F);
        addChemSlots(root, CHEM_IN_PREFIX, 26.0F, 70.0F);

        // 单个进度箭头（对准流体行）+ 独占一行的进度文字
        ProgressBar progress = arrowBar("ui:ae_progress_bar");
        UiBind.absolute(progress, 82.0F, 48.0F, 20.0F, 20.0F);
        root.addChild(progress);
        Label progressText = new Label();
        progressText.setId(ROW_PROGRESS);
        progressText.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        UiBind.absolute(progressText, 8.0F, 104.0F, 160.0F, 9.0F);
        root.addChild(progressText);

        // 输出：物品 / 流体 / 化学品（各 2）
        Label outLabel = UiBind.label("jei.unbound.label.output", 0xFF6B3A1E, Horizontal.LEFT);
        UiBind.absolute(outLabel, 112.0F, 16.0F, 50.0F, 8.0F);
        root.addChild(outLabel);
        addItemSlots(root, ITEM_OUT_PREFIX, 112.0F, 26.0F);
        addFluidSlots(root, FLUID_OUT_PREFIX, 112.0F, 48.0F);
        addChemSlots(root, CHEM_OUT_PREFIX, 112.0F, 70.0F);

        // 背包（原版 3 行 + hotbar，必须 apply(vanillaSlot)）
        // 与 MachineUiBuilder.finish() 保持一致：标签 y120、背包 y130
        Label inv = UiBind.label("gui.unbound.advanced_assembler.inventory", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(inv, 8.0F, 120.0F, 60.0F, 9.0F);
        root.addChild(inv);
        InventorySlots inventory = new InventorySlots();
        inventory.apply(AdvancedElectrolyzerMachine::vanillaSlot);
        UiBind.absolute(inventory, 8.0F, 130.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    private static void addItemSlots(UIElement root, String prefix, float x, float y) {
        for (int i = 0; i < 2; i++) {
            root.addChild(UiBind.itemSlot(prefix + i, x + i * 20.0F, y));
        }
    }

    private static void addFluidSlots(UIElement root, String prefix, float x, float y) {
        for (int i = 0; i < 2; i++) {
            FluidSlot slot = UiBind.fluidSlot(prefix + i, x + i * 20.0F, y, 18.0F, 18.0F);
            slot.amountLabel.setDisplay(false); // 小格只靠悬停看液量，文字会溢出
            root.addChild(slot);
        }
    }

    private static void addChemSlots(UIElement root, String prefix, float x, float y) {
        for (int i = 0; i < 2; i++) {
            ChemicalSlot slot = UiBind.chemSlot(prefix + i, x + i * 20.0F, y);
            slot.amountLabel.setDisplay(false); // 小格只靠悬停看化学剂量，文字会溢出
            root.addChild(slot);
        }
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

    /** 绑定本机电量条（含悬停白框与电量文字）、各槽位与进度文字。 */
    public static void bindMachineUi(com.lowdragmc.lowdraglib2.gui.ui.UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait energy = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
        IntSupplier stored = () -> energy == null ? 0 : energy.storage.getEnergyStored();
        IntSupplier capacity = () -> energy == null ? 0 : energy.storage.getMaxEnergyStored();
        UiBind.bindBar(ui, ENERGY_BAR, stored, capacity);
        UiBind.bindHoverLines(ui, ENERGY_BAR);
        UiBind.bindTooltip(ui, ENERGY_BAR, new IntSupplier[] {stored, capacity},
                v -> List.of(Component.translatable(
                        "gui.new_horizoncore.advanced_electrolyzer.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1]))));
        UiBind.bindRow(ui, ROW_ENERGY, new IntSupplier[] {stored, capacity},
                v -> Component.translatable("gui.new_horizoncore.advanced_electrolyzer.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        ItemSlotCapabilityTrait itemIn = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_ITEM_IN);
        ItemSlotCapabilityTrait itemOut = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_ITEM_OUT);
        UiBind.bindItemSlots(ui, ITEM_IN_PREFIX,
                itemIn == null ? List.of() : List.of(itemIn));
        UiBind.bindItemSlots(ui, ITEM_OUT_PREFIX,
                itemOut == null ? List.of() : List.of(itemOut));

        FluidTankCapabilityTrait fluidIn = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_FLUID_IN);
        FluidTankCapabilityTrait fluidOut = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_FLUID_OUT);
        UiBind.bindFluidSlots(ui, FLUID_IN_PREFIX,
                fluidIn == null ? List.of() : Arrays.asList(fluidIn.storages));
        UiBind.bindFluidSlots(ui, FLUID_OUT_PREFIX,
                fluidOut == null ? List.of() : Arrays.asList(fluidOut.storages));

        ChemicalTankCapabilityTrait chemIn = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM_IN);
        ChemicalTankCapabilityTrait chemOut = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM_OUT);
        UiBind.bindChemSlots(ui, CHEM_IN_PREFIX,
                chemIn == null ? List.of() : List.of(chemIn));
        UiBind.bindChemSlots(ui, CHEM_OUT_PREFIX,
                chemOut == null ? List.of() : List.of(chemOut));

        UiBind.bindRow(ui, ROW_PROGRESS, new IntSupplier[] {
                () -> {
                    var logic = machine.getRecipeLogic();
                    return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
                }
        }, v -> Component.translatable("gui.new_horizoncore.advanced_electrolyzer.progress", v[0]));
    }
}
