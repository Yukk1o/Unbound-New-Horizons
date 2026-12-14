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
 * 聚爆压缩机 —— MBD2 多方块（2026-12-11 从 MMCR 迁移）。
 *
 * <p><b>结构 3×3×3 封闭盒（27 格）</b>：机身 = IE 钢金属板 / 石板钢面板，
 * 主控嵌前墙中排中央（2026-12-14 起，正面朝外成型），内部中央 1 格空腔。接口只嵌机壳位（主控位除外）：
 * 物品入 ×1、物品出 ×1、电源入 ×1~4（LV/MV 通用口都认）。
 * ⚠ 不放流体接口：聚爆是干式冲击成型，只走物品（沿旧版铁律）。
 *
 * <p><b>超频</b>（{@link ImplosionEvents} 实现）：1 个电源口正常运行，
 * 第 2 个起每多 1 口 = 时长 ×0.5、功率 ×2（总耗电不变，沿旧版逐口叠加曲线）。
 *
 * <p><b>音效</b>：工作中每 60t（3 秒）播原版 TNT 爆炸声
 * {@code minecraft:entity.generic.explode}（音量 1.2），沿旧版节拍。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class ImplosionMachine {

    /** 主控 {@code new_horizoncore:implosion_compressor}。 */
    public static final ResourceLocation ID = rl("implosion_compressor");
    /** 配方类型 {@code new_horizoncore:implosion_compressor}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("implosion_compressor");

    /** 机身候选：IE 钢金属板（主）。 */
    public static final ResourceLocation CASING =
            ResourceLocation.fromNamespaceAndPath("immersiveengineering", "sheetmetal_steel");
    /** 机身候选：石板钢面板（沿旧版第二种机身）。 */
    public static final ResourceLocation CASING_ALT =
            ResourceLocation.fromNamespaceAndPath("ltxi", "slatesteel_panel");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private ImplosionMachine() {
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
        // 物品入×4 / 出×1，无流体（干式）
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(4, 1, 0, 0, 0, 0))));
    }

    // ---------------- 主控 ----------------

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", w -> w
                        .modelRenderer(rl("block/" + ID.getPath() + "_active"))
                        .lightLevel(7))
                // WAITING/SUSPEND 缺失则 no-op 会残留工作外观（HTR 复审同款修正）
                .child("waiting", w -> w
                        .modelRenderer(rl("block/" + ID.getPath()))
                        .lightLevel(0))
                .child("suspend", w -> w
                        .modelRenderer(rl("block/" + ID.getPath()))
                        .lightLevel(0))
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.mbdStatusPage(
                        "block.new_horizoncore.implosion_compressor",
                        "gui.new_horizoncore.implosion_compressor.hint"))
                .build();

        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                // 与 HTR 同款：开工先验料不扣料（TNT 配方昂贵，中断不吞料）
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
                                Component.translatable("tooltip.new_horizoncore.implosion_compressor.line1"),
                                Component.translatable("tooltip.new_horizoncore.implosion_compressor.line2"),
                                Component.translatable("tooltip.new_horizoncore.implosion_compressor.line3"),
                                Component.translatable("tooltip.new_horizoncore.implosion_compressor.line4"),
                                Component.translatable("tooltip.new_horizoncore.implosion_compressor.line5")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(ImplosionMachine::buildPattern);
        def.shapeInfoFactory(ImplosionMachine::buildShapeInfos);
        return def;
    }

    // ---------------- 结构 pattern ----------------

    /**
     * aisles 自下而上（UP），rows 自后向前（FRONT），chars 自左向右（LEFT）。
     * 3×3×3 封闭盒，与旧版逐切片对齐（旧版最后切片 = 后墙，主控在中排中央）：
     *
     * <pre>
     * y2 顶：XXX / XXX / XXX
     * y1 中：XXX（后墙）/ X X（中排，中央空腔）/ XCX（前墙，C=主控）
     * y0 底：XXX / XXX / XXX
     * </pre>
     * X = 机身（钢金属板或石板钢面板，可嵌接口）；空格 = 空腔。
     *
     * <p><b>2026-12-14 朝向修复</b>：主控 C 从 string j=0 移到 j=2（FRONT 末端）。
     * MBD2 的 string 行沿主控正面（facing）方向递增（FRONT=identity）。主控在 j=0 时
     * 盒子整体落在 j 增大侧=主控正面侧，玩家必须让主控正面朝机器内部（朝内）才成型；
     * 移到 j=2 后盒子落在主控背面，主控正面朝外即可成型（与 HTR 主控在 FRONT 末端一致）。
     */
    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block casingAlt = BuiltInRegistries.BLOCK.get(CASING_ALT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 通用接口族：MV + LV 两套都认（铁律：不许单独注册新接口）
        Block mvItemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block mvItemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block mvEnergyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block lvItemIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_IN);
        Block lvItemOut = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_OUT);
        Block lvEnergyIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ENERGY_IN);

        // 2026-12-14 根因修复（同 HTR）：接口 LV/MV 必须"任一即可"。
        // 旧写法 .or(blocks(lv)) 会生成两个独立 predicate，setMin 后各自 minCount=1，
        // 而 globalCount 按单个 predicate 计数 → 结构被迫 MV 口 AND LV 口各放 1 个。
        // 前期只有 LV 口时 MV 那半凑不齐 → "怎么摆都不成型"。
        // 正解：LV/MV 塞进同一个 blocks()，min/max 作用于"该类接口总数"，任一满足即可。
        TraceabilityPredicate itemIn = Predicates.blocks(mvItemIn, lvItemIn)
                .setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate itemOut = Predicates.blocks(mvItemOut, lvItemOut)
                .setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate energyIn = Predicates.blocks(mvEnergyIn, lvEnergyIn)
                .setMinGlobalLimited(1).setMaxGlobalLimited(4, 0);

        // 机壳位可嵌接口（主控位除外，接口位置任意）
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(casingAlt))
                .or(itemIn).or(itemOut).or(energyIn);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        factory = factory
                .aisle("XXX", "XXX", "XXX")   // y0 底层
                .aisle("XXX", "X X", "XCX")   // y1 中层：后墙、中央空腔、前墙主控（正面朝外）
                .aisle("XXX", "XXX", "XXX");  // y2 顶层
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where(' ', Predicates.air())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[3];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }
}
