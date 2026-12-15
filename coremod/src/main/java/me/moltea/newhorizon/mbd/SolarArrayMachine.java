package me.moltea.newhorizon.mbd;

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
import com.lowdragmc.mbd2.api.block.RotationState;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「大型太阳能阵列」—— MBD2 多方块（2026-12-09 用户定稿）。
 *
 * <p><b>结构</b>：9×9×3，底下一层实心钛机壳、中层 7×7 收拢转轴 + 外圈机壳、
 * 顶层 7×7 光伏单元 + 外圈机壳，主控在顶层正前中央。前脸中层左右各嵌一个
 * <b>MV 通用接口</b>：电源输出口 {@link NHMvPorts#ENERGY_OUT} 与流体输入口
 * {@link NHMvPorts#FLUID_IN}（用户 2026-12-09 定稿：全部机器共用同一套接口，
 * 不再按机器单独注册）。
 *
 * <p><b>发电</b>：见天（{@code canSeeSky}）即可发电，按采样点当地光照 0~15 线性给
 * 1024 → 1560 FE/t；光照 0（夜里、被遮住）不发电。维度系数（2026-12-12 用户定）：
 * 月球 100%，地球 50%（{@link #DIM_FACTOR_EARTH}），其它维度不发电。
 * 能量存在主控的 {@code solar_energy} trait 里，结构里的通用电源输出口每 tick
 * 自动从主控抽电进自己的 1M FE 缓冲。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class SolarArrayMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("solar_array");
    /** 结构框架：通用钛机壳（普通方块，走原版渲染 → Fusion CTM 生效）。 */
    public static final ResourceLocation CASING_ID = rl("common_titanium_casing");
    /** 光伏单元（顶面是 GT 太阳能板贴图）。 */
    public static final ResourceLocation CELL_ID = rl("solar_cell");
    /** 收拢转轴。 */
    public static final ResourceLocation TRACKER_ID = rl("solar_tracker");

    /** 主控上的发电存储 trait 名。 */
    public static final String TRAIT_ENERGY = "solar_energy";

    /** 月球维度（发电 100%）。 */
    public static final ResourceLocation MOON = rl("moon", "unbound");
    /** 地球维度（主世界，发电 50%）。 */
    public static final ResourceLocation EARTH = rl("overworld", "minecraft");
    /** 地球发电效率系数：月球的一半（2026-12-12 用户定）。 */
    public static final double DIM_FACTOR_EARTH = 0.5D;
    /** 光照 0 档不发电；亮度 1 档给下限。 */
    public static final int FE_MIN = 1024;
    /** 满日照输出。 */
    public static final int FE_MAX = 1560;
    /** 内部缓冲：100 秒满输出的量（2026-12-11 上调对齐：1560 FE/t × 2000 tick），够线缆起停。 */
    public static final int FE_CAPACITY = 3_120_000;
    /** 抽出口径：主控最多放这么多给结构里的通用电源输出口。 */
    public static final int FE_MAX_EXTRACT = 4_096;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    private SolarArrayMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    private static ResourceLocation rl(String path, String namespace) {
        return ResourceLocation.fromNamespaceAndPath(namespace, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
        // 通用钛机壳是 NHBlocks 里的普通方块，**不能**再注册成 MBD part（同名 id 会撞注册表）。
        // 旧 solar_casing 已按用户要求彻底注销（不再注册、不再生成方块与物品）。
        event.register(part(CELL_ID));
        event.register(part(TRACKER_ID));
    }

    // ---------------- 主控 ----------------

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath(
                        NewHorizonCore.MODID, "block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                        .uiTemplate(MachineUiBuilder.solarArray())
        .build();
        // 发电存储：只出不进（外部不许往里灌电）；通用电源输出口会自动从这里抽电
        settings.addTraitDefinition(SolarArrayTraits.generator());

        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // 铁律：只允许水平朝向。ALL/NONE 会让 getFrontFacing 退化到 UP，
                        // 结构校验里 getCounterClockWise(UP) 抛异常 → onLoad 中断、方块消失。
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(java.util.List.of(
                                tr("tooltip.new_horizoncore.solar_array.line1"),
                                tr("tooltip.new_horizoncore.solar_array.line2"),
                                tr("tooltip.new_horizoncore.solar_array.line3"),
                                tr("tooltip.new_horizoncore.solar_array.line4")))
                        .build())
                .machineSettings(() -> settings);
        MultiblockMachineDefinition def = builder.build();

        // pattern 与结构预览都必须在 build() 之后挂（getPattern() 无 null 检查）
        def.blockPatternFactory(SolarArrayMachine::buildPattern);
        def.shapeInfoFactory(SolarArrayMachine::buildShapeInfos);
        return def;
    }

    private static Component tr(String key) {
        return Component.translatable(key);
    }

    // ---------------- 结构件（part） ----------------

    /**
     * 造一个结构件。
     *
     * <p>结构件自己不挂容器：进出料/能量全部走 {@link NHMvPorts} 的 6 个通用接口
     * （用户 2026-12-09 定稿：任何 MBD2 多方块都用同一套接口，不按机器单独注册）。
     */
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
        Block tracker = BuiltInRegistries.BLOCK.get(TRACKER_ID);
        Block energyPort = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_OUT);
        Block fluidPort = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        // 2026-12-15 用户定稿 · 模板规则：本机发电 → 能源输出口强制至少 1 个（上限 2）；
        // 本机不消耗流体，流体口不强制（保留可放、上限 2）。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(energyPort).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(fluidPort).setMaxGlobalLimited(2, 0));
        TraceabilityPredicate t = Predicates.blocks(tracker);
        TraceabilityPredicate p = Predicates.blocks(cell);

        return FactoryBlockPattern
                .start(RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP)
                // ===== L0：9x9 实心机壳底座 =====
                .aisle("XXXXXXXXX", "XXXXXXXXX", "XXXXXXXXX", "XXXXXXXXX", "XXXXXXXXX",
                        "XXXXXXXXX", "XXXXXXXXX", "XXXXXXXXX", "XXXXXXXXX")
                // ===== L1：外圈机壳 + 7x7 收拢转轴；前脸左右两个端口 =====
                .aisle("XXXXXXXXX",
                        "XTTTTTTTX", "XTTTTTTTX", "XTTTTTTTX", "XTTTTTTTX",
                        "XTTTTTTTX", "XTTTTTTTX", "XTTTTTTTX",
                        "XXXXXXXXX")
                // ===== L2：外圈机壳 + 7x7 光伏单元；前脸中央主控 =====
                .aisle("XXXXXXXXX",
                        "XPPPPPPPX", "XPPPPPPPX", "XPPPPPPPX", "XPPPPPPPX",
                        "XPPPPPPPX", "XPPPPPPPX", "XPPPPPPPX",
                        "XXXXCXXXX")
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('T', t)
                .where('P', p)
                .build();
    }

    /** JEI / 幽灵预览的结构快照（3 层，每层重复 1 次）。 */
    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[]{1, 1, 1};
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    // ---------------- 发电曲线 ----------------

    /**
     * 当场发电量（FE/t）。
     *
     * <p>判据顺序：月球维度 → 见天 → 当地光照 0~15。
     * 光照用 {@code getMaxLocalRawBrightness}，它已经把「夜晚/日落」的 skyDarken 扣掉，
     * 所以夜里自然是 0、清晨黄昏会落在中间档，不需要再单独判 isDay。
     *
     * @return 0 表示不发电
     */
    public static int fePerTick(Level level, BlockPos pos) {
        if (level == null || level.isClientSide) {
            return 0;
        }
        // 维度系数：月球 100%，地球 50%，其它维度不发电。
        ResourceLocation dim = level.dimension().location();
        double factor;
        if (MOON.equals(dim)) {
            factor = 1.0D;
        } else if (EARTH.equals(dim)) {
            factor = DIM_FACTOR_EARTH;
        } else {
            return 0;
        }
        final BlockPos skyPos = pos.above();
        if (!level.canSeeSky(skyPos)) {
            return 0;
        }
        final int light = level.getMaxLocalRawBrightness(skyPos);
        if (light <= 0) {
            return 0;
        }
        final double t = Math.min(1.0D, (light - 1) / 14.0D);
        int full = FE_MIN + (int) Math.round((FE_MAX - FE_MIN) * t);
        return (int) Math.round(full * factor);
    }
}
