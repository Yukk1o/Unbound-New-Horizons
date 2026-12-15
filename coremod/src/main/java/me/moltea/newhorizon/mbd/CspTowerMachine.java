package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.level.material.Fluids;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;

/**
 * 「聚光储热塔」—— MBD2 多方块，CSP 三件套的第一件（2026-12-09）。
 *
 * <p><b>结构</b>：15×15×9。底层是 ⌀15 的定日镜圆环（r=3.6~7.15，124 面）
 * 围着 ⌀7 的塔基圆盘；塔身是 <b>1 格厚圆筒壳</b>的 ⌀7 圆柱，9 层直上；
 * 4 条对角框架肋从 y0 贯通到 y8，顶层整圈框架把筒口框死，内圈 13 格是吸热器采光口；
 * L6/L7 外圈 20 面也是吸热器。主控嵌在 L1 正面的筒壳上（x=7,z=10），
 * 它右侧一格是<b>通用电源输入口</b>（{@link NHMvPorts#ENERGY_IN}）。
 *
 * <p><b>发电</b>：烧水产蒸汽。见天的白昼按光照 0~15 线性产 0~{@link #STEAM_MAX}
 * mB 蒸汽/t（消耗等量水），灌进主控的蒸汽罐（容量 {@link #STEAM_CAPACITY}）。
 * 结构里的通用电源输入口能抽电供给镜场跟踪电机，有电时额外 +{@link #STEAM_BOOST}
 * mB 蒸汽/t。蒸汽由玩家经通用流体输出口接管道输给储罐 / 汽轮机。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class CspTowerMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("csp_tower");
    /** 通用钛机壳（塔基圆盘 + 筒壳）。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 通用航天级复合合金框架（4 条对角肋 + 顶层框圈）。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 定日镜（镜场）。 */
    public static final ResourceLocation MIRROR = rl("heliostat");
    /** 吸热器（L6/L7 外圈 + 顶口）。 */
    public static final ResourceLocation ABSORBER = rl("receiver");

    /** 主控上的蒸汽流体 trait 名。 */
    public static final String TRAIT_STEAM = "tower_steam";

    /** 蒸汽罐容量：约 2 分钟满功率，够玩家接管子。 */
    public static final int STEAM_CAPACITY = 64_000;
    /** 满日照基础产蒸汽（mB/t）：对齐汽轮机满负荷 512mB/t。 */
    public static final int STEAM_MAX = 512;
    /** 通电后的额外产蒸汽（mB/t）。 */
    public static final int STEAM_BOOST = 256;
    /** 镜场跟踪电机耗电（FE/t）；抽得到多少按比例给加成。 */
    public static final int POWER_PER_TICK = 32;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：9 层 × 15 行 × 15 列。
     *
     * <p>用 {@code |} 把一层里的 15 行压成一行源码，运行时再拆 —— 纯为了可读性与防错位。
     * {@code .} = 不检查（MBD 的空格语义），所以塔可以贴着地形/山体建，不会因为
     * 外围有别的方块而拼不起来。
     *
     * <p>字符：X = 通用钛机壳 · F = 合金框架 · M = 定日镜 · R = 吸热器 ·
     * C = 主控 · E = 通用电源输入口 · W = 通用流体输入口（水）· V = 通用流体输出口（蒸汽）。
     */
    private static final String[] LAYERS = {
            "......MMM......|....MMMMMMM....|..MMMMMMMMMMM..|..MMMMMMMMMMM..|.MMMMMXXXMMMMM.|.MMMMXXXXXMMMM.|MMMMXXXXXXXMMMM|MMMMXXXXXXXMMMM|MMMMXXXXXXXMMMM|.MMMMXXXXXMMMM.|.MMMMMXXXMMMMM.|..MMMMMMMMMMM..|..MMMMMMMMMMM..|....MMMMMMM....|......MMM......",
            "...............|...............|...............|...............|......XXX......|.....FX.XF.....|....XX...XX....|....X.....X....|....XX...XX....|.....FX.XF.....|......XCX......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......XXX......|.....FX.XF.....|....XX...XX....|....X.....X....|....XX...XX....|.....FX.XF.....|......XXX......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......XXX......|.....FX.XF.....|....XX...XX....|....X.....X....|....XX...XX....|.....FX.XF.....|......XXX......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......XXX......|.....FX.XF.....|....XX...XX....|....X.....X....|....XX...XX....|.....FX.XF.....|......XXX......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......XXX......|.....FX.XF.....|....XX...XX....|....X.....X....|....XX...XX....|.....FX.XF.....|......XXX......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......RRR......|.....FR.RF.....|....RR...RR....|....R.....R....|....RR...RR....|.....FR.RF.....|......RRR......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......RRR......|.....FR.RF.....|....RR...RR....|....R.....R....|....RR...RR....|.....FR.RF.....|......RRR......|...............|...............|...............|...............",
            "...............|...............|...............|...............|......FFF......|.....FFRFF.....|....FFRRRFF....|....FRRRRRF....|....FFRRRFF....|.....FFRFF.....|......FFF......|...............|...............|...............|...............",
    };

    private CspTowerMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
    }

    /**
     * JEI 展示用配方类型（2026-12-12 用户定稿）：本机实际产汽是 {@code serverTick} 按光照
     * 实时算的，不跑配方逻辑；但 JEI 里必须能查到「水 → 蒸汽」这条运行说明。
     * 配方 JSON 见 {@code data/new_horizoncore/recipe/solar_steam/}。
     */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("solar_steam");

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 1 流体进（水）→ 1 流体出（蒸汽），底部能量条显示耗电（镜场跟踪电机）
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 1, 1, 0, 0))));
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
                // 留 UI：玩家要靠它看结构预览 / 手动组装，366 格靠肉眼对不现实
                .hasUI(true)
                        .uiTemplate(MachineUiBuilder.cspTower())
        .build();
        settings.addTraitDefinition(new SteamTankDefinition());

        // JEI 关联：声明本机运行 solar_steam 配方类型，使 JEI 把机器登记为该类型的催化剂
        // （分类图标取本物品、点机器/搜机器名可查配方）。enable(false) 保证 MBD 配方逻辑
        // 不实际运行——产汽仍完全由 serverTick 硬编码驱动，玩法不变。
        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .enable(false)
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
                                Component.translatable("tooltip.new_horizoncore.csp_tower.line1"),
                                Component.translatable("tooltip.new_horizoncore.csp_tower.line2"),
                                Component.translatable("tooltip.new_horizoncore.csp_tower.line3"),
                                Component.translatable("tooltip.new_horizoncore.csp_tower.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(CspTowerMachine::buildPattern);
        def.shapeInfoFactory(CspTowerMachine::buildShapeInfos);
        return def;
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block mirror = BuiltInRegistries.BLOCK.get(MIRROR);
        Block absorber = BuiltInRegistries.BLOCK.get(ABSORBER);
        Block energyPort = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

                // 2026-12-15 用户定稿 · 模板规则：solar_steam 配方有水输入、蒸汽输出、跟踪电输入
        // → 流体进 / 流体出 / 能源进 全部强制至少 1 个（各上限 2），其余部位不可替换。
        TraceabilityPredicate x = Predicates.blocks(casing)
                .or(Predicates.blocks(energyPort).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(fluidIn).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(fluidOut).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate m = Predicates.blocks(mirror);
        TraceabilityPredicate r = Predicates.blocks(absorber);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        // ⚠ aisle(String...) 一次调用 = 一整层（参数是该层从后到前的各行），
        //   绝不能每行调一次 —— 那会把每一行当成一层，fingerLength 变成 层数×行数，
        //   getPreview 的 repetition[] 长度随之对不上，直接 ArrayIndexOutOfBounds。
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('F', f)
                .where('M', m)
                .where('R', r)
                // '.' = 任意方块（不检查）：塔可以贴着地形/山体建
                .where('.', Predicates.any())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        // getPreview 内部是 for (i < fingerLength) repetition[i]，长度必须等于 aisle 数（= 层数）
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    // ---------------- 产蒸汽曲线 ----------------

    /**
     * 当场产蒸汽量（mB/t）。判据与太阳能阵列一致：见天 + 当地光照 0~15。
     *
     * <p>采样点是主控上方 8 格（= L9，塔顶框圈之上），也就是吸热器采光口正上方。
     *
     * @return 0 表示不产蒸汽（夜间 / 被遮住 / 不在服务端）
     */
    public static int steamPerTick(Level level, BlockPos pos) {
        if (level == null || level.isClientSide) {
            return 0;
        }
        final BlockPos sky = pos.above(8);
        if (!level.canSeeSky(sky)) {
            return 0;
        }
        final int light = level.getMaxLocalRawBrightness(sky);
        if (light <= 0) {
            return 0;
        }
        final double t = Math.min(1.0D, (light - 1) / 14.0D);
        return (int) Math.round(STEAM_MAX * t);
    }

    // ---------------- 蒸汽罐 trait ----------------

    /**
     * 蒸汽罐：主控自身带一只流体罐（存 {@code mekanism:steam}），
     * serverTick 白天见天时抽水烧蒸汽、灌进自己的罐，再推到通用流体输出口。
     */
    private static final class SteamTankDefinition extends FluidTankCapabilityTraitDefinition {
        SteamTankDefinition() {
            setName(TRAIT_STEAM);
            setTankSize(1);
            setCapacity(STEAM_CAPACITY);
            setRecipeHandlerIO(IO.OUT);
            setGuiIO(IO.BOTH);
            getCapabilityIO().setAllIO(IO.NONE);
        }

        @Override
        public FluidTankCapabilityTrait createTrait(MBDMachine machine) {
            return new SteamTankTrait(machine, this);
        }
    }

    private static final class SteamTankTrait extends FluidTankCapabilityTrait {
        SteamTankTrait(MBDMachine machine, FluidTankCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        private static Fluid steamFluid() {
            return BuiltInRegistries.FLUID.get(
                    ResourceLocation.fromNamespaceAndPath("mekanism", "steam"));
        }

        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine machine = getMachine();
            if (machine == null || storages == null || storages.length == 0) {
                return;
            }
            final Level level = machine.getLevel();
            if (level == null || level.isClientSide) {
                return;
            }
            if (!(machine instanceof MBDMultiblockMachine multi) || !multi.isFormed()) {
                return;
            }
            final FluidStorage tank = storages[0];
            final Fluid steamType = steamFluid();
            if (steamType == null || steamType == Fluids.EMPTY) {
                return;
            }
            int steam = steamPerTick(level, machine.getPos());
            if (steam <= 0) {
                return;
            }
            // 镜场跟踪电机：从结构里的通用电源输入口抽电，抽到多少按比例给加成
            final int power = drawPower(machine, POWER_PER_TICK);
            if (power > 0) {
                steam += (int) Math.round((double) STEAM_BOOST * power / POWER_PER_TICK);
            }
            // 产蒸汽受限于：水供应量 + 自己罐的剩余空间
            final int room = (int) (tank.getCapacity() - tank.getFluidAmount());
            if (room <= 0) {
                return;
            }
            steam = Math.min(steam, room);
            final int water = drainWater(machine, steam);
            if (water <= 0) {
                return;
            }
            tank.fill(new FluidStack(steamType, water), IFluidHandler.FluidAction.EXECUTE);
            pushSteam(machine, steam);
        }

        /** 是否指定方块 id 的接口（输入口/输出口都是通用流体口，靠方块 id 区分）。 */
        private static boolean isPort(FluidTankCapabilityTrait port, ResourceLocation id) {
            final MBDMachine pm = port.getMachine();
            return pm != null && pm.getHolder() != null
                    && id.equals(BuiltInRegistries.BLOCK.getKey(pm.getHolder().getBlockState().getBlock()));
        }

        /** 从结构里的通用流体输入口抽水，返回抽到多少 mB（不足则产多少算多少）。 */
        private int drainWater(MBDMachine machine, int amount) {
            int got = 0;
            for (ITrait trait : machine.getRecipeLogicTraits()) {
                if (!(trait instanceof FluidTankCapabilityTrait fluid) || trait == this) {
                    continue;
                }
                // 2026-12-15：只从流体输入口抽水（输出口只出蒸汽，别混进来）
                if (!isPort(fluid, NHMvPorts.FLUID_IN)) {
                    continue;
                }
                for (FluidStorage src : fluid.storages) {
                    if (got >= amount) {
                        return got;
                    }
                    final FluidStack stack = src.getFluid();
                    if (stack.isEmpty() || stack.getFluid() != Fluids.WATER) {
                        continue;
                    }
                    final FluidStack out = src.drain(amount - got, IFluidHandler.FluidAction.EXECUTE);
                    got += out.getAmount();
                }
            }
            return got;
        }

        /** 把蒸汽推到结构里的通用流体输出口（推得出去的才留，推不出去的留在自己罐里）。 */
        private void pushSteam(MBDMachine machine, int amount) {
            int left = amount;
            for (ITrait trait : machine.getRecipeLogicTraits()) {
                if (!(trait instanceof FluidTankCapabilityTrait fluid) || trait == this) {
                    continue;
                }
                // 2026-12-15：只推给流体输出口；输入口同时存在时绝不能把蒸汽灌进输入口（会卡死）
                if (!isPort(fluid, NHMvPorts.FLUID_OUT)) {
                    continue;
                }
                for (FluidStorage dst : fluid.storages) {
                    if (left <= 0) {
                        return;
                    }
                    final int filled = dst.fill(new FluidStack(steamFluid(), left),
                            IFluidHandler.FluidAction.EXECUTE);
                    left -= filled;
                }
            }
        }

        /**
         * 从结构里的<b>其它</b>能量 trait（也就是通用电源输入口）抽电。
         *
         * <p>与再生燃料电池「往外推电」是同一套做法：MBD2 的 part 只暴露自己的容器，
         * autoIO 找的是相邻方块，而多方块里邻居全是结构件，所以必须显式跨 trait 抽。
         */
        private int drawPower(MBDMachine machine, int max) {
            final List<ITrait> traits = machine.getRecipeLogicTraits();
            for (ITrait trait : traits) {
                if (!(trait instanceof ForgeEnergyCapabilityTrait other)) {
                    continue;
                }
                if (other.storage == null) {
                    continue;
                }
                final int got = other.storage.extractEnergy(max, false);
                if (got > 0) {
                    return got;
                }
            }
            return 0;
        }
    }
}
