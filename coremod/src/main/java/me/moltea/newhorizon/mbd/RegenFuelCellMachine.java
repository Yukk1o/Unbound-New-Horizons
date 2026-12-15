package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigPartSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「再生燃料电池」RFC —— MBD2 多方块（2026-12-09，用户选定 A 路线）。
 *
 * <p><b>为什么不是「水 → 氢气储罐」</b>：包内 unbound 原生电解槽的氢只是方块内部计数
 * （{@code ElectrolyzerBlockEntity} 的 {@code private int hydrogen}，只用于还原矿石），
 * 不是 Forge 流体、装不了罐也接不了管。所以储氢段必须走 Mek 气体：
 * 电解分离器（水 → H₂ + O₂）+ 气体罐 + 加压管道，这些在包里都是现成设备。
 *
 * <p><b>结构</b>：卧式空心圆筒，5 宽 × 11 深 × 5 高。截面是 5×5 削掉四角的八边形，
 * 外壳环 12 格/环（内部 3×3×9 空腔），两端是实心端盖；中间 9 环轴向交替排列
 * 机壳环 / 电堆环 —— 这就是燃料电池的电堆叠片外观。
 *
 * <p><b>四角支撑框架</b>：削掉的四个角由 {@code poc_frame}（镂空 X 撑角梁）通长填满，
 * 每根 11 格、共 4 根 = 44 格 —— 对应真实燃料电池堆把两端板拉紧的四根拉杆（tie rod），
 * 同时把圆筒托进一个骨架里，不再是悬空的一截圆管。
 * 该方块 alpha 镂空（cutout），所以从侧面看仍能透出圆筒轮廓，不会重新变成方盒子。
 * 主控与电源输出口都在前端盖（玩家正面），化学品输入口在顶端中央（气体歧管），
 * 流体输出口在最大直径处右侧（出水）。
 *
 * <p><b>反应</b>：2 H₂ + O₂ → 2 H₂O + 电（真实燃料电池的化学计量），
 * 只消耗 Mek 的 {@code mekanism:hydrogen} / {@code mekanism:oxygen}，产出
 * {@code minecraft:water} 与 FE。氧气和氢气都不在时整机待机，不耗气。
 *
 * <p><b>数值（用户定稿 1658 FE/t）</b>：1 个反应单元 = 2mB H₂ + 1mB O₂ → 2mB 水 + 829 FE，
 * 每 tick 最多 2 单元 → 满功率 <b>1658 FE/t</b>，
 * 满功率耗气 4mB H₂/t + 2mB O₂/t。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class RegenFuelCellMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("regen_fuel_cell");
    /** 结构框架：通用钛机壳（普通方块，走原版渲染 → Fusion CTM 生效）。 */
    public static final ResourceLocation CASING_ID = rl("common_titanium_casing");
    /** 电堆片。 */
    public static final ResourceLocation CELL_ID = rl("rfc_cell");
    /** 四角支撑框架（模组内置的镂空 X 撑角梁，即最初的 POC 验证方块）。 */
    public static final ResourceLocation FRAME_ID = rl("poc_frame");

    /** 主控上的发电存储 trait 名。 */
    public static final String TRAIT_ENERGY = "rfc_energy";

    /** 单次反应：2 H₂ + 1 O₂ → 2 H₂O。 */
    public static final int H2_PER_UNIT = 2;
    /** 单次反应的氧。 */
    public static final int O2_PER_UNIT = 1;
    /** 单次反应的水。 */
    public static final int WATER_PER_UNIT = 2;
    /** 单次反应的发电量。 */
    public static final int FE_PER_UNIT = 829;
    /** 每 tick 最多反应的单元数 → 1658 FE/t（用户定稿）。 */
    public static final int UNITS_PER_TICK = 2;
    /** 满功率输出。 */
    public static final int FE_MAX = FE_PER_UNIT * UNITS_PER_TICK;

    /** 结构层数（= pattern 的 aisle 个数）。5 宽 × 11 深 × 5 高，改结构必须同步改这里。 */
    public static final int LAYERS = 5;

    /**
     * 5 层 × 5 行 × 5 列 = 5×5×5 方柱（2026-12-10 重画）。
     * X 钛机壳（底/顶）· W 侧壁（电池/机壳/接口三选一）· M 主控 · . 空腔
     */
    /**
     * 5 层 × 5 行 × 5 列 = 5×5×5 方柱（2026-12-10 22:41 修正）。
     * X 钛机身（四边中点，可换接口）· C 电堆（强制，不可替换）· M 主控 · . 空腔
     */
    /**
     * 5 层 × 5 行 × 5 列 = 5×5×5 方柱（2026-12-10 22:41 修正）。
     * X 钛机身（四边中点，可换接口）· C 电堆（强制，不可替换）· M 主控 · . 空腔
     */
    private static final String[][] AISLES = {
            {"XXXXX", "XXXXX", "XXXXX", "XXXXX", "XXXXX"},
            {"CCXCC", "C...C", "X...X", "C...C", "CCXCC"},
            {"CCXCC", "C...C", "X...X", "C...C", "CCMCC"},
            {"CCXCC", "C...C", "X...X", "C...C", "CCXCC"},
            {"XXXXX", "XXXXX", "XXXXX", "XXXXX", "XXXXX"},
    };

    /**
     * 内部缓冲：100 秒满输出的量（2026-12-11 上调对齐：1658 FE/t × 2000 tick）。
     */
    public static final int FE_CAPACITY = 3_316_000;
    /** 主控放给结构里通用电源输出口的上限。 */
    public static final int FE_RATE = 4_096;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private RegenFuelCellMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
        // 通用钛机壳是 NHBlocks 里的普通方块，**不能**再注册成 MBD part（同名 id 会撞注册表）。
        // 旧 rfc_casing 已按用户要求彻底注销（不再注册、不再生成方块与物品）。
        event.register(part(CELL_ID));
    }

    // ---------------- 主控 ----------------

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath(
                        NewHorizonCore.MODID, "block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        // 2026-12-10 23:24 用户要求：**独立 GUI**（不是 MBD 默认页）
        //   与铝热炉 / 化学釜同一套模板：标题 + 箭头 + 提示位 + 玩家背包
        //   氢氧罐 / 水罐 / 能量条由 MBD 按 trait 的 guiIO 自动贴到这个页上
        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(RegenFuelCellUi.page())
                .build();
        // 发电存储 + 反应逻辑都在这个 trait 里（见 RegenFuelCellTraits）
        settings.addTraitDefinition(RegenFuelCellTraits.generator());

        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(java.util.List.of(
                                tr("tooltip.new_horizoncore.regen_fuel_cell.line1"),
                                tr("tooltip.new_horizoncore.regen_fuel_cell.line2"),
                                tr("tooltip.new_horizoncore.regen_fuel_cell.line3"),
                                tr("tooltip.new_horizoncore.regen_fuel_cell.line4")))
                        .build())
                .machineSettings(() -> settings);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(RegenFuelCellMachine::buildPattern);
        def.shapeInfoFactory(RegenFuelCellMachine::buildShapeInfos);
        return def;
    }

    private static Component tr(String key) {
        return Component.translatable(key);
    }

    // ---------------- 结构件 ----------------

    private static MBDMachineDefinition part(ResourceLocation id) {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath(
                        NewHorizonCore.MODID, "block/" + id.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(false)
                .build();

        ConfigPartSettings partSettings = ConfigPartSettings.builder()
                .enable(true)
                .canShare(true)
                .build();

        ConfigItemProperties.ConfigItemPropertiesBuilder itemProps = ConfigItemProperties.builder();
        itemProps.creativeTab(new ToggleCreativeTab(DEVICES_TAB));

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(itemProps.build())
                .machineSettings(() -> settings)
                .partSettings(() -> partSettings)
                .build();
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING_ID);
        Block cell = BuiltInRegistries.BLOCK.get(CELL_ID);
        Block chemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.CHEM_IN);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block energyOut = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_OUT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 2026-12-15 用户定稿 · 模板规则：本机反应要氢气+氧气（化学品入）、产水（流体出）、
        // 发电（能源出）→ 三类接口全部强制至少 1 个（各上限 2）；电堆仍强制（C 只认电池）。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(chemIn).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(fluidOut).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(energyOut).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1));
        TraceabilityPredicate c = Predicates.blocks(cell);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String[] layer : AISLES) {
            factory = factory.aisle(layer);
        }
        return factory
                .where('M', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('C', c)
                .where('.', Predicates.air())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        // ⚠ getPreview 内部是 for (i < fingerLength) repetition[i]，数组长度必须等于 aisle 数（层数），
        //   短一个就 ArrayIndexOutOfBoundsException → JEI「该配方已崩溃」。
        int[] repetition = new int[LAYERS];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }
}
