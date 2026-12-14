package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「基础系列」单方块机器 + 高级电弧炉（2026-12-11 用户定稿，MBD2 注册）。
 *
 * <p>目的：把 MMCR 前代机器全部单方块化，最终删除 MMCR。基础系列是 LV 阶段
 * 机器，机身用<b>现代化机器外壳</b>（kubejs:modern_machine_casing，注意不是
 * 高级 elite），正面窗口沿用原机器图案；配方由 server 脚本从 MMCR 配方池
 * <b>原样复制</b>（功率/工时不做任何改动）。骨架复用 {@link AdvancedCircuitMachines}。
 *
 * <p>储电量对齐同等级机器（2026-12-11 定稿）：基础 = 基础装配机
 * 100,000 FE / 进电 2048 FE/t；高级 = 高级装配机 150,000 FE / 5120 FE/t。
 *
 * <ul>
 *   <li><b>基础冲压机</b> {@code basic_press}：镜像 unboundmm:plate_roller 全池，
 *       独立模具槽（chance=0 不消耗），任意角度物品/FE。</li>
 *   <li><b>基础激光切割机</b> {@code basic_laser_cutter}：镜像
 *       unboundmm:basic_laser_engraver 全池，任意角度物品/流体/化学品/FE。</li>
 *   <li><b>基础车床</b> {@code basic_lathe}：新机器，配方后续添加
 *       （功率与冲压机对齐），任意角度物品/FE。</li>
 *   <li><b>基础电弧炉</b> {@code basic_arc_furnace}：新机器，默认 6 个物品栏
 *       （进 3 + 出 3）+ 3 个流体格子，任意角度物品/流体/FE。</li>
 *   <li><b>高级电弧炉</b> {@code advanced_arc_furnace}：以高级同级机器为模板
 *       （elite 外壳 + 150k/5120），槽位布局与基础电弧炉相同。</li>
 * </ul>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class BasicCircuitMachines {

    // ── 机器 id ────────────────────────────────────────────────────────────
    public static final ResourceLocation BASIC_LASER_ID = rl("basic_laser_cutter");
    public static final ResourceLocation BASIC_LATHE_ID = rl("basic_lathe");
    public static final ResourceLocation BASIC_PRESS_ID = rl("basic_press");
    public static final ResourceLocation BASIC_ARC_ID = rl("basic_arc_furnace");
    public static final ResourceLocation ADV_ARC_ID = rl("advanced_arc_furnace");

    // ── 配方类型 ───────────────────────────────────────────────────────────
    public static final ResourceLocation BASIC_LASER_RECIPE = rl("basic_laser_cutting");
    public static final ResourceLocation BASIC_LATHE_RECIPE = rl("basic_lathe");
    public static final ResourceLocation BASIC_PRESS_RECIPE = rl("basic_pressing");
    public static final ResourceLocation BASIC_ARC_RECIPE = rl("basic_arc_furnacing");
    public static final ResourceLocation ADV_ARC_RECIPE = rl("advanced_arc_furnacing");

    /** 基础级储电：对齐基础装配机 100,000 FE / 2048 FE/t。 */
    public static final int FE_CAPACITY = 100_000;
    public static final int FE_MAX_IN = 2048;
    /** 高级电弧炉储电：对齐高级装配机 150,000 FE / 5120 FE/t。 */
    public static final int ARC_FE_CAPACITY = 150_000;
    public static final int ARC_FE_MAX_IN = 5120;

    private BasicCircuitMachines() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    // ── 注册 ───────────────────────────────────────────────────────────────

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(basicLaserCutter());
        event.register(basicLathe());
        event.register(basicPress());
        event.register(basicArcFurnace());
        event.register(advancedArcFurnace());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        event.register(new MBDRecipeType(BASIC_LASER_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 1, 1, 0))));
        event.register(new MBDRecipeType(BASIC_LATHE_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 2, 0, 0, 0, 0))));
        // 模具 chance=0 不消耗，JEI 页只显示成品输出（模具槽在机器 GUI 里）
        event.register(new MBDRecipeType(BASIC_PRESS_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(2, 1, 0, 0, 0, 0))));
        event.register(new MBDRecipeType(BASIC_ARC_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(3, 3, 1, 0, 0, 0))));
        event.register(new MBDRecipeType(ADV_ARC_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(3, 3, 1, 0, 0, 0))));
    }

    // ── 1. 基础激光切割机 ──────────────────────────────────────────────────

    private static MBDMachineDefinition basicLaserCutter() {
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                BASIC_LASER_ID, "basic_laser_cutter", true,
                "tooltip.new_horizoncore.basic_laser_cutter.line1",
                "tooltip.new_horizoncore.basic_laser_cutter.line2",
                "tooltip.new_horizoncore.basic_laser_cutter.line3",
                "tooltip.new_horizoncore.basic_laser_cutter.line4",
                "tooltip.new_horizoncore.basic_laser_cutter.line5");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.basicLaserCutter())
                .build();
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.fluidIn(1));
        settings.addTraitDefinition(AdvancedCircuitMachines.fluidOut(1));
        settings.addTraitDefinition(AdvancedCircuitMachines.chemIn());
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(BASIC_LASER_RECIPE));
        return builder.build();
    }

    // ── 2. 基础车床 ────────────────────────────────────────────────────────

    private static MBDMachineDefinition basicLathe() {
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                BASIC_LATHE_ID, "basic_lathe", true,
                "tooltip.new_horizoncore.basic_lathe.line1",
                "tooltip.new_horizoncore.basic_lathe.line2",
                "tooltip.new_horizoncore.basic_lathe.line3");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.basicLathe())
                .build();
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(BASIC_LATHE_RECIPE));
        return builder.build();
    }

    // ── 3. 基础冲压机 ──────────────────────────────────────────────────────

    private static MBDMachineDefinition basicPress() {
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                BASIC_PRESS_ID, "basic_press", true,
                "tooltip.new_horizoncore.basic_press.line1",
                "tooltip.new_horizoncore.basic_press.line2",
                "tooltip.new_horizoncore.basic_press.line3",
                "tooltip.new_horizoncore.basic_press.line4");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.basicPress())
                .build();
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.moldSlot());
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(BASIC_PRESS_RECIPE));
        return builder.build();
    }

    // ── 4. 基础电弧炉 ──────────────────────────────────────────────────────

    private static MBDMachineDefinition basicArcFurnace() {
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                BASIC_ARC_ID, "basic_arc_furnace", true,
                "tooltip.new_horizoncore.basic_arc_furnace.line1",
                "tooltip.new_horizoncore.basic_arc_furnace.line2",
                "tooltip.new_horizoncore.basic_arc_furnace.line3",
                "tooltip.new_horizoncore.basic_arc_furnace.line4");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.basicArcFurnace())
                .build();
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.fluidIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(BASIC_ARC_RECIPE));
        return builder.build();
    }

    // ── 5. 高级电弧炉 ──────────────────────────────────────────────────────

    private static MBDMachineDefinition advancedArcFurnace() {
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                ADV_ARC_ID, "advanced_arc_furnace", true,
                "tooltip.new_horizoncore.advanced_arc_furnace.line1",
                "tooltip.new_horizoncore.advanced_arc_furnace.line2",
                "tooltip.new_horizoncore.advanced_arc_furnace.line3",
                "tooltip.new_horizoncore.advanced_arc_furnace.line4");
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.advancedArcFurnace())
                .build();
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.fluidIn(3));
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(ARC_FE_CAPACITY, ARC_FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(ADV_ARC_RECIPE));
        return builder.build();
    }
}
