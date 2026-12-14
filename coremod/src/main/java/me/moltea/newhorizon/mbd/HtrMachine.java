package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.predicates.PatternPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigPartSettings;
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
 * 高温加工反应炉（HTR）—— MBD2 多方块（2026-12-11 从 MMCR 迁移）。
 *
 * <p><b>结构 4宽×4高×5深（80 格）</b>：底层后排排气口 ×2 + 主控嵌底层正面，
 * 两层整片线圈（各 16 格共 32），中央层加热腔核心 2×2。
 *
 * <p><b>线圈 5 档</b>（{@code htr_coil_mk1..5}）：MBD2 部件，冷/热只是 MachineState——
 * 根状态 = 冷线圈模型，{@code working} 子状态 = 炽热发光模型（沿用 unboundmm 的
 * {@code coil_mkN} / {@code coil_mkN_lit} 原贴图，材质零新画）。主机开跑 → 全部部件
 * 自动切 working 态（部件状态名跟随主机，{@code ProxyPartBlockEntity.getProxyState()}
 * 字节码核实）——MMCR 版那套「点亮/熄灭/残留还原」整类机制天然消失。
 *
 * <p><b>档位与功率</b>（原值保留，{@link HtrEvents} 实现）：
 * <ul>
 *   <li>配方档位（tholin=3 / tantalum=4 / abyss=5，其余=1）；结构内最低线圈档
 *       &lt; 配方档 → 取消；</li>
 *   <li>超档加成（原规则）：时长 ×0.8×0.4^(extra-1)、能耗 -5%/档；</li>
 *   <li>档位 ≥3（超频配方）需 ≥2 个能量接口（LV/MV 电源输入口都算）；</li>
 *   <li>轰鸣：工作时每 40t 播 unboundmm:htr_furnace（sounds.json 走原版注册）。</li>
 * </ul>
 *
 * <p><b>接口铁律</b>：全部复用通用接口族（{@link NHMvPorts} MV + {@link NHLvPorts} LV），
 * 物品入/出、流体入/出、电源入（LV/MV 通用口都认），位置任意嵌在机壳位。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class HtrMachine {

    /** 主控 {@code new_horizoncore:htr}。 */
    public static final ResourceLocation ID = rl("htr");
    /** 配方类型 {@code new_horizoncore:htr}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("htr");

    /** 线圈部件 ×5 档。 */
    public static final ResourceLocation[] COILS = {
            rl("htr_coil_mk1"), rl("htr_coil_mk2"), rl("htr_coil_mk3"),
            rl("htr_coil_mk4"), rl("htr_coil_mk5")};

    // 结构方块：直接复用 kubejs 旧版（材质/硬度不变，材质零新画）
    /** 机壳。 */
    public static final ResourceLocation CASING = ResourceLocation.fromNamespaceAndPath("kubejs", "htr_casing");
    /** 加热腔核心。 */
    public static final ResourceLocation CORE = ResourceLocation.fromNamespaceAndPath("kubejs", "htr_core");
    /** 排气口。 */
    public static final ResourceLocation VENT = ResourceLocation.fromNamespaceAndPath("kubejs", "htr_vent");

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private HtrMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        for (ResourceLocation coil : COILS) {
            event.register(coilDefinition(coil));
        }
        event.register(controllerDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 物品入×4 / 出×2 / 流体入×1（钢配方带液态氧）
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(4, 2, 1, 0, 0, 0))));
    }

    // ---------------- 线圈部件（冷/热两态，材质全部沿用旧贴图） ----------------

    private static MBDMachineDefinition coilDefinition(ResourceLocation id) {
        String model = "block/" + id.getPath();
        MachineState rootState = MachineState.baseBuilder()
                // 冷态：unboundmm:block/coil_mkN 原贴图
                .modelRenderer(rl(model))
                .shape(Shapes.block())
                .lightLevel(0)
                // 热态：coil_mkN_lit 六帧动画原贴图 + 强发光（工作态自动切换）
                .child("working", w -> w
                        .modelRenderer(rl(model + "_lit"))
                        .lightLevel(13))
                // 反编译核实：WAITING/SUSPEND 也会通知部件 setMachineState，
                // 子状态缺失则 no-op —— 必须显式给冷模型，否则缺料/缺电时线圈一直炽热
                .child("waiting", w -> w
                        .modelRenderer(rl(model))
                        .lightLevel(0))
                .child("suspend", w -> w
                        .modelRenderer(rl(model))
                        .lightLevel(0))
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(false)
                .build();
        ConfigPartSettings partSettings = ConfigPartSettings.builder()
                .enable(true)
                .canShare(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .partSettings(() -> partSettings)
                .build();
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
                // WAITING/SUSPEND 缺失则 no-op 会残留工作外观，显式回冷模型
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
                // 2026-12-11：通用端口页（能量条 + 接口物品/流体只读展示）
                .uiTemplate(MachineUiBuilder.mbdPortPage(
                        "block.new_horizoncore.htr", "gui.new_horizoncore.htr.hint"))
                .build();

        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                // 与铝热炉同款：开工先验料不扣料，中断不吞原料（烫锭配方昂贵）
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
                                Component.translatable("tooltip.new_horizoncore.htr.line1"),
                                Component.translatable("tooltip.new_horizoncore.htr.line2"),
                                Component.translatable("tooltip.new_horizoncore.htr.line3"),
                                Component.translatable("tooltip.new_horizoncore.htr.line4"),
                                Component.translatable("tooltip.new_horizoncore.htr.line5")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(HtrMachine::buildPattern);
        def.shapeInfoFactory(HtrMachine::buildShapeInfos);
        return def;
    }

    // ---------------- 结构 pattern ----------------

    /**
     * aisles 自下而上（UP），rows 自后向前（FRONT），chars 自左向右（LEFT）。
     * 与旧版逐切片对齐（旧 MMCR 切片第一行 = 底层，实测注释为准）：
     *
     * <pre>
     * y3 顶：XXXX | KKKK | XXXX | KKKK | XXXX
     * y2：   XXXX | KKKK | XOOX | KKKK | XXXX
     * y1：   XXXX | KKKK | XOOX | KKKK | XXXX      加热腔核心 2×2
     * y0 底：XVVX | KKKK | XXXX | KKKK | XCXX      排气口 ×2（底·后）、主控（底·前）
     * </pre>
     * K = 线圈（5 档任意，整片不可替换）；X = 机壳（可嵌接口）；V = 排气口或机壳。
     */
    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block core = BuiltInRegistries.BLOCK.get(CORE);
        Block vent = BuiltInRegistries.BLOCK.get(VENT);
        Block coil1 = BuiltInRegistries.BLOCK.get(COILS[0]);
        Block coil2 = BuiltInRegistries.BLOCK.get(COILS[1]);
        Block coil3 = BuiltInRegistries.BLOCK.get(COILS[2]);
        Block coil4 = BuiltInRegistries.BLOCK.get(COILS[3]);
        Block coil5 = BuiltInRegistries.BLOCK.get(COILS[4]);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 通用接口族：MV + LV 两套都认（铁律：不许单独注册新接口）
        Block mvItemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_IN);
        Block mvItemOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ITEM_OUT);
        Block mvFluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block mvFluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block mvEnergyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block lvItemIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_IN);
        Block lvItemOut = BuiltInRegistries.BLOCK.get(NHLvPorts.ITEM_OUT);
        Block lvFluidIn = BuiltInRegistries.BLOCK.get(NHLvPorts.FLUID_IN);
        Block lvFluidOut = BuiltInRegistries.BLOCK.get(NHLvPorts.FLUID_OUT);
        Block lvEnergyIn = BuiltInRegistries.BLOCK.get(NHLvPorts.ENERGY_IN);

        // 线圈位：5 档任意混放（实际档位要求由 HtrEvents 判档）
        TraceabilityPredicate coil = Predicates.blocks(coil1, coil2, coil3, coil4, coil5);
        // 2026-12-14 朝向修复：线圈是带 horizontal_facing 的 MBD part 方块，MBD2 默认
        // rotateFollowController=true 会把每格方块状态按主控朝向逆旋转后再比对；铌线圈
        // (mk3) 等档位一旦朝向与主控推导值不符就占位失败 → 表现为"必须固定朝向才成型"。
        // 这里对线圈谓词关闭旋转跟随：只认 block 身份、不认 facing，任意朝向都能成型。
        // 不改 rotationState（NONE/ALL 会让 onLoad 抛 CCW of up），规避历史崩溃铁律。
        noRotateFollow(coil);

        // 2026-12-11 硬性下限：配方含物品/流体 → 对应口 ≥1；物品入/出各 1、流体入/出各 1、能量入 1~2（LV/MV 合并计数）
        TraceabilityPredicate itemIn = Predicates.blocks(mvItemIn)
                .or(Predicates.blocks(lvItemIn)).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate itemOut = Predicates.blocks(mvItemOut)
                .or(Predicates.blocks(lvItemOut)).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate fluidIn = Predicates.blocks(mvFluidIn)
                .or(Predicates.blocks(lvFluidIn)).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate fluidOut = Predicates.blocks(mvFluidOut)
                .or(Predicates.blocks(lvFluidOut)).setMinGlobalLimited(1).setMaxGlobalLimited(1, 0);
        TraceabilityPredicate energyIn = Predicates.blocks(mvEnergyIn)
                .or(Predicates.blocks(lvEnergyIn)).setMinGlobalLimited(1).setMaxGlobalLimited(2, 0);

        // 机壳位可嵌接口（沿旧版「接口嵌前/中/后三片机壳位」）
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(itemIn).or(itemOut).or(fluidIn).or(fluidOut).or(energyIn);
        TraceabilityPredicate v = Predicates.blocks(vent).or(Predicates.blocks(casing));

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        factory = factory
                .aisle("XVVX", "KKKK", "XXXX", "KKKK", "XCXX")   // y0 底层：排气口×2（后）、主控（前）
                .aisle("XXXX", "KKKK", "XOOX", "KKKK", "XXXX")   // y1
                .aisle("XXXX", "KKKK", "XOOX", "KKKK", "XXXX")   // y2
                .aisle("XXXX", "KKKK", "XXXX", "KKKK", "XXXX");  // y3 顶层
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('K', coil)
                .where('X', x)
                .where('V', v)
                .where('O', Predicates.blocks(core))
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[4];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    /**
     * 关闭谓词的"旋转跟随主控"：把 common/limited 内每条 PatternPredicate 的
     * {@code rotateFollowController} 置 false。这样 MBD2 结构校验时不会把该格方块
     * 状态按主控朝向逆旋转，facing 不参与匹配（对带 horizontal_facing 的 part 尤其关键）。
     * 供线圈等"朝向无关"的位置使用。
     */
    private static void noRotateFollow(TraceabilityPredicate predicate) {
        for (PatternPredicate p : predicate.common) {
            p.rotateFollowController = false;
        }
        for (PatternPredicate p : predicate.limited) {
            p.rotateFollowController = false;
        }
    }

    /** 线圈档位：部件 id → 1..5，非线圈返回 0。 */
    public static int coilTierOf(ResourceLocation partId) {
        if (!NewHorizonCore.MODID.equals(partId.getNamespace())
                || !partId.getPath().startsWith("htr_coil_mk")) {
            return 0;
        }
        try {
            return Integer.parseInt(partId.getPath().substring("htr_coil_mk".length()));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
