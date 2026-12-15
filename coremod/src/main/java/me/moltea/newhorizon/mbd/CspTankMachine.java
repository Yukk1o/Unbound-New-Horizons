package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.FactoryBlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockShapeInfo;
import com.lowdragmc.mbd2.api.pattern.Predicates;
import com.lowdragmc.mbd2.api.pattern.TraceabilityPredicate;
import com.lowdragmc.mbd2.api.pattern.util.RelativeDirection;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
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
 * 「球形储热罐」—— MBD2 多方块，CSP 三件套的第二件（2026-12-09）。
 *
 * <p><b>结构</b>：7×7×10。⌀7 球罐（半径 3.2）的壳是通用钛机壳（113 格），
 * 球心 3×3×3 是月壤烧结块（33 格）= 热芯；底部 5×5 一圈合金框架（16 格）
 * 加对角 4 条 1×1 框架腿（y1~y4，32 格）把球托住；主控嵌在赤道正面（z=6 中央）。
 *
 * <p><b>作用</b>：蒸汽缓冲。一只大容量流体罐，存 {@code mekanism:steam}
 * （蒸汽流体，走 {@code c:steam} 标签），主控自身带大容量流体 trait，
 * 结构里挂通用流体输入口（进）与流体输出口（出）。聚光塔白天产蒸汽灌进来，
 * 汽轮机从这里抽蒸汽发电 —— 夜里塔停了靠罐里的存货继续跑。
 *
 * <p><b>数值（用户定稿）</b>：容量 {@link #STEAM_CAPACITY} mB 蒸汽，
 * 约等于汽轮机满负荷（512mB/t）连续 20 分钟的量。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class CspTankMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("csp_tank");
    /** 球壳：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 热芯：月壤烧结块。 */
    public static final ResourceLocation CORE = rl("regolith_brick");
    /** 底圈与 4 条腿：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");

    /** 主控上的蒸汽流体 trait 名。 */
    public static final String TRAIT_STEAM = "tank_steam";

    /** 蒸汽容量（mB）：用户定稿 500 桶 = 500,000 mB。 */
    public static final int STEAM_CAPACITY = 500_000;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：10 层 × 7 行 × 7 列。
     *
     * <p>字符：S = 通用钛机壳 · K = 月壤烧结块 · F = 合金框架 · C = 主控
     * · W = 通用流体输入口（蒸汽进）· V = 通用流体输出口（蒸汽出）。
     * {@code .} 在运行时换成空格 = MBD 不检查该位置（罐可以立在起伏地形上）。
     */
    private static final String[] LAYERS = {
            ".......|.FFFFF.|.F...F.|.F...F.|.F...F.|.FFFFF.|.......",
            ".......|.F...F.|.......|.......|.......|.F...F.|.......",
            ".......|.F...F.|.......|.......|.......|.F...F.|.......",
            ".......|.F...F.|...S...|..SSS..|...S...|.F...F.|.......",
            ".......|.FSSSF.|.SSSSS.|.SSKSS.|.SSSSS.|.FSSSF.|.......",
            "...S...|.SSSSS.|.SKKKS.|SSKKKSS|.SKKKS.|.SSSSS.|...S...",
            "..SSS..|.SSKSS.|SSKKKSS|SKKKKKS|SSKKKSS|.SSKSS.|..WCV..",
            "...S...|.SSSSS.|.SKKKS.|SSKKKSS|.SKKKS.|.SSSSS.|...S...",
            ".......|..SSS..|.SSSSS.|.SSKSS.|.SSSSS.|..SSS..|.......",
            ".......|.......|...S...|..SSS..|...S...|.......|.......",
    };

    private CspTankMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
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
                        .uiTemplate(MachineUiBuilder.cspTank())
        .build();
        settings.addTraitDefinition(new SteamTankDefinition());

        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.translatable("tooltip.new_horizoncore.csp_tank.line1"),
                                Component.translatable("tooltip.new_horizoncore.csp_tank.line2"),
                                Component.translatable("tooltip.new_horizoncore.csp_tank.line3"),
                                Component.translatable("tooltip.new_horizoncore.csp_tank.line4")))
                        .build())
                .machineSettings(() -> settings);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(CspTankMachine::buildPattern);
        def.shapeInfoFactory(CspTankMachine::buildShapeInfos);
        return def;
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block core = BuiltInRegistries.BLOCK.get(CORE);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block fluidOut = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_OUT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        TraceabilityPredicate s = Predicates.blocks(casing);
        TraceabilityPredicate k = Predicates.blocks(core);
        TraceabilityPredicate f = Predicates.blocks(frame);
        // 2026-12-15 用户定稿 · 模板规则：储热罐的功能就是蒸汽进/出 → 两个流体口各强制 1 个。
        TraceabilityPredicate w = Predicates.blocks(fluidIn).setMinGlobalLimited(1, 1).setMaxGlobalLimited(1, 1);
        TraceabilityPredicate v = Predicates.blocks(fluidOut).setMinGlobalLimited(1, 1).setMaxGlobalLimited(1, 1);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        // ⚠ aisle(String...) 一次调用 = 一整层；每行调一次会把手指数变成 层数×行数，
        //   getPreview 的 repetition[] 立刻越界（V1 就是这么崩的）。
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('S', s)
                .where('K', k)
                .where('F', f)
                .where('W', w)
                .where('V', v)
                .where('.', Predicates.any())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    // ---------------- 蒸汽罐 trait ----------------

    /**
     * 蒸汽罐：主控自身带一只大容量流体罐（存 {@code mekanism:steam}），
     * serverTick 里从结构里的通用流体输入口抽蒸汽进罐、把蒸汽推到通用流体输出口。
     */
    private static final class SteamTankDefinition extends FluidTankCapabilityTraitDefinition {
        SteamTankDefinition() {
            setName(TRAIT_STEAM);
            setTankSize(1);
            setCapacity(STEAM_CAPACITY);
            setRecipeHandlerIO(IO.BOTH);
            setGuiIO(IO.BOTH);
            getCapabilityIO().setAllIO(IO.BOTH);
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

        /** 蒸汽流体（mekanism「液态蒸汽」），懒加载。 */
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
            final Fluid steam = steamFluid();
            if (steam == null || steam == Fluids.EMPTY) {
                return;
            }
            // 1) 从输入口抽蒸汽进来（还有空间时）
            final int room = (int) (tank.getCapacity() - tank.getFluidAmount());
            if (room > 0) {
                for (ITrait trait : machine.getRecipeLogicTraits()) {
                    if (!(trait instanceof FluidTankCapabilityTrait fluid) || trait == this) {
                        continue;
                    }
                    if (pullFromPort(fluid, tank, steam, room) > 0) {
                        break;
                    }
                }
            }
            // 2) 把蒸汽推到输出口（罐里有存货时）
            final long have = tank.getFluidAmount();
            if (have > 0) {
                for (ITrait trait : machine.getRecipeLogicTraits()) {
                    if (!(trait instanceof FluidTankCapabilityTrait fluid) || trait == this) {
                        continue;
                    }
                    if (pushToPort(tank, fluid, steam, (int) have) > 0) {
                        break;
                    }
                }
            }
        }

        /** 是否指定方块 id 的接口（输入口/输出口都是通用流体口，靠方块 id 区分）。 */
        private static boolean isPort(FluidTankCapabilityTrait port, ResourceLocation id) {
            final MBDMachine pm = port.getMachine();
            return pm != null && pm.getHolder() != null
                    && id.equals(BuiltInRegistries.BLOCK.getKey(pm.getHolder().getBlockState().getBlock()));
        }

        /** 从端口（流体 trait）抽蒸汽灌进主控罐，返回搬了多少 mB。 */
        private int pullFromPort(FluidTankCapabilityTrait port, FluidStorage tank, Fluid steam, int amount) {
            if (port.storages == null || port.storages.length == 0) {
                return 0;
            }
            // 2026-12-15：只从流体输入口抽（输出口里的蒸汽是待外送的，不能倒吸回来）
            if (!isPort(port, NHMvPorts.FLUID_IN)) {
                return 0;
            }
            int moved = 0;
            for (FluidStorage src : port.storages) {
                if (amount - moved <= 0) {
                    break;
                }
                final FluidStack stack = src.getFluid();
                if (stack.isEmpty() || stack.getFluid() != steam) {
                    continue;
                }
                final FluidStack out = src.drain(amount - moved, IFluidHandler.FluidAction.EXECUTE);
                if (out.isEmpty()) {
                    continue;
                }
                final int filled = tank.fill(out, IFluidHandler.FluidAction.EXECUTE);
                moved += filled;
                // 填不进去的部分退回源罐
                if (filled < out.getAmount()) {
                    src.fill(new FluidStack(steam, out.getAmount() - filled),
                            IFluidHandler.FluidAction.EXECUTE);
                }
            }
            return moved;
        }

        /** 从主控罐抽蒸汽灌进端口（流体 trait），返回搬了多少 mB。 */
        private int pushToPort(FluidStorage tank, FluidTankCapabilityTrait port, Fluid steam, int amount) {
            if (port.storages == null || port.storages.length == 0) {
                return 0;
            }
            // 2026-12-15：只往流体输出口推（别灌进输入口）
            if (!isPort(port, NHMvPorts.FLUID_OUT)) {
                return 0;
            }
            int moved = 0;
            for (FluidStorage dst : port.storages) {
                if (amount - moved <= 0) {
                    break;
                }
                final FluidStack stack = tank.getFluid();
                if (stack.isEmpty() || stack.getFluid() != steam) {
                    break;
                }
                final FluidStack out = tank.drain(amount - moved, IFluidHandler.FluidAction.EXECUTE);
                if (out.isEmpty()) {
                    break;
                }
                final int filled = dst.fill(out, IFluidHandler.FluidAction.EXECUTE);
                moved += filled;
                // 填不进去的部分退回主控罐
                if (filled < out.getAmount()) {
                    tank.fill(new FluidStack(steam, out.getAmount() - filled),
                            IFluidHandler.FluidAction.EXECUTE);
                }
            }
            return moved;
        }
    }
}
