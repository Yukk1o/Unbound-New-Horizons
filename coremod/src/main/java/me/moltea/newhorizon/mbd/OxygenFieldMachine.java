package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Button;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.event.UIEvents;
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
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「氧气立场发生器」—— MBD2 单方块机（2026-12-13 用户定稿）。
 *
 * <p><b>注册</b>：方块/物品 ID = {@code new_horizoncore:oxygen_field_generator}，
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。
 *
 * <p><b>功能</b>：消耗氧气工作（1B/分钟 = 1000mB/1200t）+ {@value #POWER_PER_TICK} FE/t。
 * 运行时以本机为中心生成 30×30×60 的氧气立场：把该区域的格子写进 UNBOUND 原生
 * {@code AirZones.Room}，玩家眼睛被覆盖即由 UNBOUND 的呼吸/耗氧系统直接放行
 * （不另造判定，与月球基地维生舱同一机制）。停机立即 close 失压。
 *
 * <p><b>氧气双路</b>：流体 {@code c:oxygen}（LTX ltxi:oxygen / MEK mekanism:oxygen 流体）
 * 与 MEK 化学品 {@code mekanism:oxygen}（气管），任一即可跑配方。
 *
 * <p><b>外观</b>：五面高级现代化机器外壳（kubejs:elite_machine_casing），
 * 正面方形玻璃观察窗内冷色四叶风扇旋转（待机冷暗不转 / 工作冷蓝转动，无暖色），
 * 顶部中央圆孔内的金属阀门待机静止闭合、工作时 4 帧一开一合。
 *
 * <p><b>GUI</b>：176×212，与全部高级机同一套骨架（含背包）。能量条 + 氧气流体槽 +
 * MEK 化学品槽 + 进度箭头 + 「立场范围显示」按钮（按下后服务端沿立场边框发射粒子）。
 * 模板见 {@link MachineUiBuilder#oxygenField()}，绑定见 {@link NHUiBinding}。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class OxygenFieldMachine {

    public static final ResourceLocation ID = rl("oxygen_field_generator");
    public static final ResourceLocation RECIPE_TYPE_ID = rl("oxygen_field");

    private static final ResourceLocation MODEL_IDLE = rl("block/oxygen_field_generator");
    private static final ResourceLocation MODEL_WORKING = rl("block/oxygen_field_generator_working");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    // GUI 素材与骨架见 MachineUiBuilder.oxygenField()（全部 COREMOD 自有资源）

    /** 恒定耗电（FE/t）。 */
    public static final int POWER_PER_TICK = 860;
    /** 一个周期 = 1 分钟 = 1200 tick，耗 1B = 1000 mB 氧气。 */
    public static final int CYCLE_TICKS = 1_200;
    public static final int OXYGEN_PER_CYCLE = 1_000;
    /** 储电缓冲：够 5 个周期（6000t = 5 分钟）。 */
    private static final int FE_CAPACITY = 860 * CYCLE_TICKS * 5;
    /** 氧气罐：够 10 个周期。 */
    private static final int TANK_CAPACITY = OXYGEN_PER_CYCLE * 10;
    private static final long CHEM_CAPACITY = OXYGEN_PER_CYCLE * 10L;

    /** 立场半尺寸：30×30 水平（±15），60 高（中心上下 ±30）。 */
    public static final int HALF_X = 15;
    public static final int HALF_Z = 15;
    public static final int HALF_Y = 30;

    public static final String TRAIT_OXYGEN = "field_oxygen";
    public static final String TRAIT_CHEM = "field_chemical";
    public static final String TRAIT_ENERGY = "field_energy";

    /** GUI 绑定 id。 */
    public static final String ENERGY_BAR = "ui:of_energy_bar";
    public static final String OXY_PREFIX = "ui:of_oxy_";
    public static final String CHEM_PREFIX = "ui:of_chem_";
    public static final String PROGRESS_BAR = "ui:of_progress_bar";
    public static final String SHOW_BTN = "ui:of_show_btn";
    public static final String ROW_ENERGY = "ui:of_energy_text";
    public static final String ROW_STATUS = "ui:of_status_text";

    /** 机器 NBT key：范围粒子显示开关（持久化，关服重开仍保持用户选择）。 */
    public static final String NBT_SHOW_FIELD = "UnboundOxygenFieldShow";

    private OxygenFieldMachine() {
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
        // Spec(itemIn, itemOut, fluidIn, fluidOut, chemIn, chemOut)
        // 1 流体氧 + 1 化学品氧（二选一），无物品、无产物；JEI 自动显示两条配方。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 1, 0, 1, 0))));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working.modelRenderer(MODEL_WORKING).lightLevel(3))
                .build();

        FluidTankCapabilityTraitDefinition oxygen = new FluidTankCapabilityTraitDefinition();
        oxygen.setName(TRAIT_OXYGEN);
        oxygen.setTankSize(1);
        oxygen.setCapacity(TANK_CAPACITY);
        oxygen.setRecipeHandlerIO(IO.IN);
        oxygen.setGuiIO(IO.BOTH);
        oxygen.getCapabilityIO().setAllIO(IO.IN);

        ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
        chem.setName(TRAIT_CHEM);
        chem.setTankSize(1);
        chem.setCapacity(CHEM_CAPACITY);
        chem.setRecipeHandlerIO(IO.IN);
        chem.setGuiIO(IO.BOTH);
        chem.getCapabilityIO().setAllIO(IO.IN);

        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName(TRAIT_ENERGY);
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(POWER_PER_TICK + 1);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.setGuiIO(IO.BOTH);                       // 允许 GUI 直接放入能量物品充电
        energy.getCapabilityIO().setAllIO(IO.IN);      // 六面管道输入

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.oxygenField())  // 与其他高级机同一套骨架 + 背包
                .build();
        settings.addTraitDefinition(oxygen);
        settings.addTraitDefinition(chem);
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
                        .rotationState(RotationState.NON_Y_AXIS)
                        .canOcclude(false)
                        .destroyTime(5.0F)
                        .explosionResistance(10.0F)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .useBlockLight(true)
                        .isGui3d(true)
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.literal("§7消耗氧气工作：1B/分钟，860 FE/t"),
                                Component.literal("§8运行时以本机为中心生成 30×30×60 氧气立场"),
                                Component.literal("§8立场内由 UNBOUND 原生供氧，无需宇航服/氧气罐"),
                                Component.literal("§8氧气支持流体 c:oxygen（LTX/MEK）或 MEK 化学品氧"),
                                Component.literal("§8点 GUI 按钮可显示立场范围粒子，再点关闭")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    // ── GUI 数据绑定（两端同步；模板见 MachineUiBuilder.oxygenField()） ──

    public static void bindMachineUi(com.lowdragmc.lowdraglib2.gui.ui.UI ui, MBDMachine machine) {
        ForgeEnergyCapabilityTrait energy = UiBind.controllerTrait(
                machine, ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
        java.util.function.IntSupplier stored = () -> energy == null ? 0 : energy.storage.getEnergyStored();
        java.util.function.IntSupplier capacity = () -> energy == null ? 0 : energy.storage.getMaxEnergyStored();
        UiBind.bindBar(ui, ENERGY_BAR, stored, capacity);
        UiBind.bindHoverLines(ui, ENERGY_BAR);
        UiBind.bindRow(ui, ROW_ENERGY, new java.util.function.IntSupplier[]{stored, capacity},
                v -> Component.translatable("gui.new_horizoncore.oxygen_field.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));
        // 悬停电量条显示实际电量（用户反馈「移上去无法显示实际电量」）
        UiBind.bindTooltip(ui, ENERGY_BAR,
                new java.util.function.IntSupplier[]{stored, capacity},
                v -> List.of(Component.translatable("gui.new_horizoncore.oxygen_field.energy",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1]))));

        FluidTankCapabilityTrait oxygen = UiBind.controllerTrait(
                machine, FluidTankCapabilityTrait.class, TRAIT_OXYGEN);
        UiBind.bindFluidSlots(ui, OXY_PREFIX,
                oxygen == null ? List.of() : List.of(oxygen.storages[0]));

        ChemicalTankCapabilityTrait chem = UiBind.controllerTrait(
                machine, ChemicalTankCapabilityTrait.class, TRAIT_CHEM);
        UiBind.bindChemSlots(ui, CHEM_PREFIX, chem == null ? List.of() : List.of(chem));

        java.util.function.IntSupplier progress = () -> {
            var logic = machine.getRecipeLogic();
            return logic == null ? 0 : Math.round(logic.getProgressPercent() * 100.0F);
        };
        UiBind.bindBar(ui, PROGRESS_BAR, progress, () -> 100);

        UiBind.bindRow(ui, ROW_STATUS, new java.util.function.IntSupplier[]{progress}, v -> {
            boolean working = v[0] > 0;
            boolean show = OxygenFieldLogic.isShow(machine);
            return Component.translatable("gui.new_horizoncore.oxygen_field.status",
                    Component.translatable(working
                            ? "gui.new_horizoncore.oxygen_field.status.on"
                            : "gui.new_horizoncore.oxygen_field.status.off"),
                    Component.translatable(show
                            ? "gui.new_horizoncore.oxygen_field.range.on"
                            : "gui.new_horizoncore.oxygen_field.range.off"));
        });

        ui.selectId(SHOW_BTN, Button.class).forEach(button -> {
            button.setOnServerClick(event -> OxygenFieldLogic.toggleShow(machine));
            button.addEventListener(UIEvents.TICK, event -> {
                // 2026-12-14 修复：按钮文字必须反映【当前】粒子状态。
                // lang: show="显示：开"、hide="显示：关"。
                // isShow=true（粒子正在发）→ 按钮显示"开"；false → 显示"关"。
                // 旧代码两个 key 写反，导致按钮显示"关"时粒子反而开着。
                Component want = Component.translatable(OxygenFieldLogic.isShow(machine)
                        ? "gui.new_horizoncore.oxygen_field.show"
                        : "gui.new_horizoncore.oxygen_field.hide");
                if (!want.equals(button.text.getText())) {
                    button.setText(want);
                }
            });
        });
    }
}
