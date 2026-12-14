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
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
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
 * 「真空燃气轮机」—— MBD2 单方块发电机（2026-12-12 用户定稿，COREMOD 自有实现）。
 *
 * <p><b>注册</b>：方块/物品 ID = {@code new_horizoncore:vacuum_gas_turbine}，
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。
 *
 * <p><b>全维度</b>：地球、月球都能发电。它用的是自有配方类型
 * {@code new_horizoncore:vacuum_gas_turbine}，<b>不是</b> {@code engine_combustion}，
 * 因此不受「月球禁用常规燃料发电机」的 Mixin 拦截（白名单机器）。
 *
 * <p><b>能量</b>：所有配方恒定 {@value #POWER_PER_TICK} FE/t 输出，储电 {@value #FE_CAPACITY} FE。
 * 与纯热机不同，这里燃气的化学能由氧气/烟气在真空腔里氧化释放，所以月球也能烧。
 *
 * <p><b>配方</b>（{@code data/new_horizoncore/recipe/vacuum_gas_turbine/*.json}）：
 * 2 流体输入（燃气 + 氧气或烟气辅助）→ 1680 FE/t + 每 {@value #CYCLE_TICKS} tick 一份烟灰。
 * 每种燃气两条变体：耗氧版（氧气消耗快、用量大）与烟气版（烟气利用率比氧气多 50%、用量省）。
 * 硝基苯是当前热值最高的燃料（同周期用量最少）。
 *
 * <p><b>烟灰</b>：单格物品输出槽（主动输出），满 64 个后 MBD 检测到输出无空间 → 自动停机，
 * 取出烟灰即恢复。烟灰物品 = {@code kubejs:soot}（材料页）。
 *
 * <p><b>外观</b>：五面高级现代化机器外壳，正面方形观察窗；玻璃罩后的四叶涡轮转子
 * 4 帧旋转（待机冷暗不转、工作暖光转动），画法与高级氧化机/电解机同一批。
 *
 * <p><b>GUI</b>：176×212；两格流体输入（燃气 / 辅助气）、单格烟灰输出、能量条、进度箭头、背包。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class VacuumGasTurbineMachine {

    /** 方块 / 物品 ID（COREMOD 自有命名空间）。 */
    public static final ResourceLocation ID = rl("vacuum_gas_turbine");
    /** 配方类型 {@code new_horizoncore:vacuum_gas_turbine}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("vacuum_gas_turbine");

    private static final ResourceLocation MODEL_IDLE = rl("block/vacuum_gas_turbine");
    private static final ResourceLocation MODEL_WORKING = rl("block/vacuum_gas_turbine_working");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    private static final ResourceLocation GUI_PANEL = rl("textures/gui/nh_panel_tall.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /** 恒定发电功率（FE/t）。 */
    public static final int POWER_PER_TICK = 1_680;
    /** 一个发电周期 = 2 分钟（20 tps × 120 s），产 1 个烟灰。 */
    public static final int CYCLE_TICKS = 2_400;
    /** 储电 150000 FE（与高级机一致，够缓冲 89 tick）。 */
    private static final int FE_CAPACITY = 150_000;
    /** 燃气 / 辅助气罐容量（mB）：足够单周期最大用量（杂酚油约 49 桶）。 */
    private static final int TANK_CAPACITY = 64_000;
    /** 化学品罐容量（mB）：辅助氧气可走 MEK 化学品形态 mekanism:oxygen。 */
    private static final long CHEM_CAPACITY = 64_000L;

    public static final String TRAIT_FUEL = "vgt_fuel";
    public static final String TRAIT_AUX = "vgt_aux";
    public static final String TRAIT_CHEM = "vgt_chemical";
    public static final String TRAIT_SOOT = "vgt_soot";
    public static final String TRAIT_ENERGY = "vgt_energy";

    /** GUI 绑定 id（避开 MBD2 trait 自动绑定规则）。 */
    public static final String ENERGY_BAR = "ui:vgt_energy_bar";
    public static final String ROW_ENERGY = "ui:vgt_energy_text";
    public static final String ROW_PROGRESS = "ui:vgt_progress_text";
    public static final String ROW_STATUS = "ui:vgt_status_text";
    public static final String FUEL_PREFIX = "ui:vgt_fuel_";
    public static final String AUX_PREFIX = "ui:vgt_aux_";
    public static final String CHEM_PREFIX = "ui:vgt_chem_";
    public static final String SOOT_PREFIX = "ui:vgt_soot_";

    private static final int ENERGY_FILL = 0xFFC62C2C;

    private VacuumGasTurbineMachine() {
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
        // 0 物品进 / 1 物品出（烟灰）/ 2 流体进（燃气+辅助气）/ 1 化学品进（aux 化学品版）；JEI 同规格
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 1, 2, 0, 1, 0))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working.modelRenderer(MODEL_WORKING).lightLevel(3))
                .build();

        // 燃气罐 / 辅助气罐：单格，除背面外五面输入
        FluidTankCapabilityTraitDefinition fuel = fluidTrait(TRAIT_FUEL);
        FluidTankCapabilityTraitDefinition aux = fluidTrait(TRAIT_AUX);
        // 辅助化学品（MEK 氧气）：单格，除背面外五面输入
        ChemicalTankCapabilityTraitDefinition chem = chemTrait(TRAIT_CHEM);
        // 烟灰：单格物品输出槽，六面输出（主动输出见下方 autoIO）
        ItemSlotCapabilityTraitDefinition soot = sootTrait();

        // 电力输出口固定在【背面】（2026-12-12 用户定）：其它五面完全没有能量能力。
        // RelativeDirection.BACK = front.getOpposite()，与模型上「north 正面 / south 背面」一致。
        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName(TRAIT_ENERGY);
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(0);
        // maxExtract 给整罐容量：产出 1680/t，让管道一次能带走积压（内燃机踩过的坑）
        energy.setMaxExtract(FE_CAPACITY);
        // recipe 侧写 OUT 才能把发的电存进缓冲；对外能力则只开背面
        energy.setRecipeHandlerIO(IO.OUT);
        energy.getCapabilityIO().setAllIO(IO.NONE);
        energy.getCapabilityIO().setBackIO(IO.OUT);
        final ToggleAutoIO autoIO = energy.getAutoIO();
        autoIO.setAllIO(IO.NONE);
        autoIO.setBackIO(IO.OUT);
        autoIO.setInterval(1);
        autoIO.setEnable(true);

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildUI())
                .build();
        settings.addTraitDefinition(fuel);
        settings.addTraitDefinition(aux);
        settings.addTraitDefinition(chem);
        settings.addTraitDefinition(soot);
        settings.addTraitDefinition(energy);

        ConfigRecipeLogicSettings logic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                // 一个周期开始就把燃气/辅助气一次抽走，烧满 2400t —— 2 分钟一周期
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(root)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .canOcclude(false)
                        .destroyTime(5.0F)
                        .explosionResistance(10.0F)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.literal("§7单方块：高级现代化机器外壳，正面方形涡轮观察窗动画"),
                                Component.literal("§8地球/月球均可发电：燃气 + 氧气或烟气辅助，恒定 1680 FE/t"),
                                Component.literal("§8每 2 分钟产出 1 个烟灰（主动输出）；烟灰满 64 自动停机"),
                                Component.literal("§8硝基苯为当前最优燃料；烟气比氧气节省 50%")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    private static FluidTankCapabilityTraitDefinition fluidTrait(String name) {
        FluidTankCapabilityTraitDefinition trait = new FluidTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(TANK_CAPACITY);
        trait.setRecipeHandlerIO(IO.IN);
        trait.setGuiIO(IO.BOTH);
        // 燃气/辅助气从除背面外的五面输入；背面专门留给电源输出口（2026-12-12 用户定）
        trait.getCapabilityIO().setAllIO(IO.IN);
        trait.getCapabilityIO().setBackIO(IO.NONE);
        return trait;
    }

    /** 辅助化学品罐：单格，除背面外五面输入（背面留给电源）。 */
    private static ChemicalTankCapabilityTraitDefinition chemTrait(String name) {
        ChemicalTankCapabilityTraitDefinition trait = new ChemicalTankCapabilityTraitDefinition();
        trait.setName(name);
        trait.setTankSize(1);
        trait.setCapacity(CHEM_CAPACITY);
        trait.setRecipeHandlerIO(IO.IN);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.IN);
        trait.getCapabilityIO().setBackIO(IO.NONE);
        return trait;
    }

    /** 烟灰输出槽：单格（max 64），六面 OUT，主动输出。满 64 后 MBD 输出检测失败自动停机。 */
    private static ItemSlotCapabilityTraitDefinition sootTrait() {
        ItemSlotCapabilityTraitDefinition trait = new ItemSlotCapabilityTraitDefinition();
        trait.setName(TRAIT_SOOT);
        trait.setSlotSize(1);
        trait.setRecipeHandlerIO(IO.OUT);
        trait.setGuiIO(IO.BOTH);
        trait.getCapabilityIO().setAllIO(IO.OUT);
        final ToggleAutoIO autoIO = trait.getAutoIO();
        autoIO.setAllIO(IO.OUT);
        autoIO.setInterval(20);
        autoIO.setEnable(true);
        return trait;
    }

    /** 176×212 面板。 */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(l -> l.width(176.0F).height(212.0F));
        root.style(s -> s.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = UiBind.label("gui.new_horizoncore.vacuum_gas_turbine.title", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 160.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 26.0F, ENERGY_FILL);

        // 输入区：燃气 + 辅助流体 + 辅助化学品（三格竖排）
        Label inLabel = UiBind.label("jei.unbound.label.input", 0xFF2E4C6B, Horizontal.LEFT);
        UiBind.absolute(inLabel, 26.0F, 16.0F, 90.0F, 8.0F);
        root.addChild(inLabel);
        FluidSlot fuelSlot = UiBind.fluidSlot(FUEL_PREFIX + "0", 26.0F, 30.0F, 18.0F, 54.0F);
        fuelSlot.amountLabel.setDisplay(false);
        root.addChild(fuelSlot);
        FluidSlot auxSlot = UiBind.fluidSlot(AUX_PREFIX + "0", 50.0F, 30.0F, 18.0F, 54.0F);
        auxSlot.amountLabel.setDisplay(false);
        root.addChild(auxSlot);
        ChemicalSlot chemSlot = UiBind.chemSlot(CHEM_PREFIX + "0", 74.0F, 30.0F);
        chemSlot.amountLabel.setDisplay(false);
        root.addChild(chemSlot);

        // 输出区：烟灰一格
        Label outLabel = UiBind.label("jei.unbound.label.output", 0xFF6B3A1E, Horizontal.LEFT);
        UiBind.absolute(outLabel, 138.0F, 16.0F, 34.0F, 8.0F);
        root.addChild(outLabel);
        ItemSlot sootSlot = UiBind.itemSlot(SOOT_PREFIX + "0", 144.0F, 32.0F);
        root.addChild(sootSlot);

        ProgressBar progress = arrowBar("ui:vgt_progress_bar");
        UiBind.absolute(progress, 104.0F, 40.0F, 20.0F, 20.0F);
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

        Label statusText = new Label();
        statusText.setId(ROW_STATUS);
        statusText.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        UiBind.absolute(statusText, 8.0F, 116.0F, 160.0F, 9.0F);
        root.addChild(statusText);

        Label inv = UiBind.label("gui.unbound.advanced_assembler.inventory", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(inv, 8.0F, 128.0F, 60.0F, 9.0F);
        root.addChild(inv);
        InventorySlots inventory = new InventorySlots();
        inventory.apply(VacuumGasTurbineMachine::vanillaSlot);
        UiBind.absolute(inventory, 8.0F, 138.0F, 162.0F, 68.0F);
        root.addChild(inventory);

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
            UiBind.absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        return bar;
    }

    private static void vanillaSlot(ItemSlot slot) {
        slot.style(s -> s.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    // ── GUI 数据绑定入口 ───────────────────────────────────────────────────

    public static void bindMachineUi(com.lowdragmc.lowdraglib2.gui.ui.UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait energy = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
        IntSupplier stored = () -> energy == null ? 0 : energy.storage.getEnergyStored();
        IntSupplier capacity = () -> energy == null ? 0 : energy.storage.getMaxEnergyStored();
        UiBind.bindBar(ui, ENERGY_BAR, stored, capacity);
        UiBind.bindHoverLines(ui, ENERGY_BAR);
        UiBind.bindTooltip(ui, ENERGY_BAR, new IntSupplier[] {stored, capacity},
                v -> List.of(Component.translatable(
                        "gui.new_horizoncore.vacuum_gas_turbine.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1]))));
        UiBind.bindRow(ui, ROW_ENERGY, new IntSupplier[] {stored, capacity},
                v -> Component.translatable("gui.new_horizoncore.vacuum_gas_turbine.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        FluidTankCapabilityTrait fuel = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_FUEL);
        UiBind.bindFluidSlots(ui, FUEL_PREFIX,
                fuel == null ? List.of() : List.of(fuel.storages[0]));
        FluidTankCapabilityTrait aux = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_AUX);
        UiBind.bindFluidSlots(ui, AUX_PREFIX,
                aux == null ? List.of() : List.of(aux.storages[0]));

        ChemicalTankCapabilityTrait chem = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM);
        UiBind.bindChemSlots(ui, CHEM_PREFIX,
                chem == null ? List.of() : List.of(chem));

        ItemSlotCapabilityTrait soot = UiBind.controllerTrait(
                machine, ItemSlotCapabilityTrait.class, TRAIT_SOOT);
        UiBind.bindItemSlots(ui, SOOT_PREFIX,
                soot == null ? List.of() : List.of(soot));

        UiBind.bindRow(ui, ROW_PROGRESS, new IntSupplier[] {
                () -> {
                    var logic = machine.getRecipeLogic();
                    return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
                }
        }, v -> Component.translatable("gui.new_horizoncore.vacuum_gas_turbine.progress", v[0]));

        // 状态行：烟灰满 64 时提示「烟灰已满，停机」；否则显示恒定功率
        UiBind.bindRow(ui, ROW_STATUS, new IntSupplier[] {
                () -> {
                    ItemSlotCapabilityTrait t = UiBind.controllerTrait(
                            machine, ItemSlotCapabilityTrait.class, TRAIT_SOOT);
                    return t == null ? 0 : t.storage.getStackInSlot(0).getCount();
                }
        }, v -> v[0] >= 64
                ? Component.translatable("gui.new_horizoncore.vacuum_gas_turbine.soot_full")
                : Component.translatable("gui.new_horizoncore.vacuum_gas_turbine.power",
                        POWER_PER_TICK));
    }
}
