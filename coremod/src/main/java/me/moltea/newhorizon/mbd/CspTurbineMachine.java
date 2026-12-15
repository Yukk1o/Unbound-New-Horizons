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
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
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
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import java.util.ArrayList;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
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
 * 「蒸汽轮机」—— MBD2 多方块，CSP 三件套的第三件（2026-12-09）。
 *
 * <p><b>结构</b>：13×7×6。底下一层 13×7 床板 = <b>通用航天级复合合金机壳</b>
 * （唯一新增的机壳方块，贴图复用已定稿的那套紫黑锻造斜纹）；床板上横躺着
 * <b>直径 5 的整个圆柱缸体</b>（横剖面 3/5/5/5/3 阶梯圆），壳是通用钛机壳，1 格厚，
 * 内部空；x=3、x=9 两道直径 7 的法兰箍（合金框架）；两端轴承座托住轴头；
 * 轴线上一条 13 格的转子（{@code csp_rotor}）贯穿全长；前脸 x=5~7 在轴线高度开一格
 * 观察窗能看见转子；主控嵌在床板正面中央，右侧一格是<b>通用电源输出口</b>。
 *
 * <p><b>作用</b>：蒸汽→电。从结构里的通用流体输入口抽 {@code mekanism:steam}
 * （蒸汽流体，即「液态蒸汽」，走 {@code c:steam} 标签），按 {@link #FE_PER_STEAM}
 * 折算成 FE 推进结构里的通用电源输出口。没蒸汽就停机。
 *
 * <p><b>数值（用户定稿 2048 FE/t）</b>：1mB 蒸汽 → {@link #FE_PER_STEAM} = 4 FE，
 * 满负荷抽 {@link #STEAM_PER_TICK} = 512mB 蒸汽/t → <b>2048 FE/t</b>。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class CspTurbineMachine {

    /** 主控。 */
    public static final ResourceLocation ID = rl("csp_turbine");
    /** 缸体壳 / 轴承座内衬：通用钛机壳。 */
    public static final ResourceLocation CASING = rl("common_titanium_casing");
    /** 床板基座：通用航天级复合合金机壳（唯一新增方块）。 */
    public static final ResourceLocation BASE = rl("alloy_casing");
    /** 法兰箍 / 轴承座：通用航天级复合合金框架。 */
    public static final ResourceLocation FRAME = rl("poc_frame");
    /** 转子（13 格一整条）。 */
    public static final ResourceLocation ROTOR = rl("csp_rotor");
    /** 防爆玻璃（两端端盖 + 侧面观察窗）。 */
    public static final ResourceLocation GLASS = rl("blast_glass");

    /** 折算比：1mB 蒸汽 = 4 FE（用户定稿）。 */
    public static final int FE_PER_STEAM = 4;
    /** 满负荷抽蒸汽速率（mB/t）。 */
    public static final int STEAM_PER_TICK = 512;
    /** 额定发电（FE/t）。 */
    public static final int FE_MAX = STEAM_PER_TICK * FE_PER_STEAM;

    /** 重扫转子位置的间隔（tick）。结构不会天天变，1 秒问一次足够。 */
    private static final int ROTOR_RESCAN = 100;

    /** 「在工作」的判定窗口（tick）：这个时间内送出过电就算在转，避免逐 tick 抖动。 */
    private static final long WORKING_WINDOW = 10L;

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /**
     * 结构：6 层 × 7 行 × 13 列。
     *
     * <p>字符：M = 合金机壳床板 · B = 通用钛机壳缸壁 · F = 合金框架（法兰箍/轴承座）
     * · R = 转子 · G = 防爆玻璃（两端端盖 + 侧面观察窗）· C = 主控 · W = 通用流体输入口（蒸汽）
     * · E = 通用电源输出口 · {@code .} = 不检查（缸体内部空腔，不填）。
     */
    private static final String[] LAYERS = {
            "MMMMMMMMMMMMM|MMMMMMMMMMMMM|MMMMMMMMMMMMM|MMMMMMMMMMMMM|MMMMMMMMMMMMM|MMMMMMMMMMMMM|MMMMMMCMMMMMM",
            ".............|...F.....F...|FBBBBBBBBBBBF|FBBBBBBBBBBBF|FBBBBBBBBBBBF|...F.....F...|.............",
            "...F.....F...|GBBBBBBBBBBBG|F...........F|F...........F|F...........F|GBBBBBBBBBBBG|...F.....F...",
            "...F.....F...|GBBBBBBBBBBBG|F...........F|RRRRRRRRRRRRR|F...........F|GBBBBGGGBBBBG|...F.....F...",
            "...F.....F...|GBBBBBBBBBBBG|G...........G|F...........F|G...........G|GBBBBBBBBBBBG|...F.....F...",
            ".............|...F.....F...|GBBBBBBBBBBBG|GBBBBBBBBBBBG|GBBBBBBBBBBBG|...F.....F...|.............",
    };

    private CspTurbineMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(controllerDefinition());
    }

    /**
     * JEI 展示用配方类型（2026-12-12 用户定稿）：本机实际发电是 {@link #convert} 逐 tick
     * 抽蒸汽折算的，不跑配方逻辑；但 JEI 里必须能查到「蒸汽 → 2048 FE/t」这条运行说明。
     * 配方 JSON 见 {@code data/new_horizoncore/recipe/steam_power/}。
     */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("steam_power");

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 1 流体进（蒸汽）→ 输出是 forge_energy，功率由配方页输出能量条显示
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 1, 0, 0, 0))));
    }

    // ---------------- 主控 ----------------

    private static MultiblockMachineDefinition controllerDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                        .uiTemplate(MachineUiBuilder.cspTurbine())
        .build();
        settings.addTraitDefinition(new SteamGeneratorDefinition());

        // JEI 关联：声明本机运行 steam_power 配方类型，使 JEI 把机器登记为该类型的催化剂
        // （分类图标取本物品、点机器/搜机器名可查配方）。enable(false) 保证 MBD 配方逻辑
        // 不实际运行——发电仍完全由 convert()/serverTick 逐 tick 抽蒸汽折算，玩法不变。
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
                                Component.translatable("tooltip.new_horizoncore.csp_turbine.line1"),
                                Component.translatable("tooltip.new_horizoncore.csp_turbine.line2"),
                                Component.translatable("tooltip.new_horizoncore.csp_turbine.line3"),
                                Component.translatable("tooltip.new_horizoncore.csp_turbine.line4")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        def.blockPatternFactory(CspTurbineMachine::buildPattern);
        def.shapeInfoFactory(CspTurbineMachine::buildShapeInfos);
        return def;
    }

    // ---------------- pattern ----------------

    private static BlockPattern buildPattern(MBDMultiblockMachine machine) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block base = BuiltInRegistries.BLOCK.get(BASE);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block rotor = BuiltInRegistries.BLOCK.get(ROTOR);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block fluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block energyPort = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_OUT);
        Block controller = BuiltInRegistries.BLOCK.get(ID);

        TraceabilityPredicate b = Predicates.blocks(casing);
        // 2026-12-15 用户定稿 · 模板规则：steam_power 配方有蒸汽输入、电力输出
        // → 流体进 / 能源出 全部强制至少 1 个（各上限 2），其余部位不可替换。
        TraceabilityPredicate m = Predicates.blocks(base)
                .or(Predicates.blocks(fluidIn).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1))
                .or(Predicates.blocks(energyPort).setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1));
        TraceabilityPredicate f = Predicates.blocks(frame);
        TraceabilityPredicate r = Predicates.blocks(rotor);
        TraceabilityPredicate g = Predicates.blocks(glass);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        // ⚠ aisle(String...) 一次调用 = 一整层（参数是该层从后到前的各行）。
        for (String layer : LAYERS) {
            factory = factory.aisle(layer.split("\\|"));
        }
        return factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('M', m)
                .where('B', b)
                .where('F', f)
                .where('R', r)
                .where('G', g)
                .where('.', Predicates.any())
                .build();
    }

    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[LAYERS.length];
        java.util.Arrays.fill(repetition, 1);
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    // ---------------- 蒸汽发电 trait ----------------

    /** 发电缓冲 trait 名。 */
    public static final String TRAIT_ENERGY = "turbine_energy";

    /** 机内发电缓冲：约 50 秒满负荷的量。 */
    public static final int FE_CAPACITY = 102_400;

    /**
     * 蒸汽流体（mekanism 的「液态蒸汽」，走 {@code c:steam} 标签），懒加载。
     */
    private static Fluid steamFluid() {
        return BuiltInRegistries.FLUID.get(
                ResourceLocation.fromNamespaceAndPath("mekanism", "steam"));
    }

    private static final class SteamGeneratorDefinition extends ForgeEnergyCapabilityTraitDefinition {
        SteamGeneratorDefinition() {
            setName(TRAIT_ENERGY);
            setCapacity(FE_CAPACITY);
            setMaxReceive(FE_MAX);
            setMaxExtract(FE_CAPACITY);
            setRecipeHandlerIO(IO.OUT);
            setGuiIO(IO.OUT);
            getCapabilityIO().setAllIO(IO.OUT);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new SteamGeneratorTrait(machine, this);
        }
    }

    private static final class SteamGeneratorTrait extends ForgeEnergyCapabilityTrait {
        /** 结构里那 13 格转子的世界坐标（成型时扫出来，定期刷新）。 */
        private final List<BlockPos> rotors = new ArrayList<>();
        /** 转轴方向：由转子坐标的展开方向推断。 */
        private Direction.Axis rotorAxis;
        /** 转子坐标重扫倒计时。 */
        private int rotorScan;
        /** 上一 tick 是否成型（用于捕捉成型 / 散架的瞬间）。 */
        private boolean formedLast;
        /** 最近一次真正把电送出去的时刻：用来判断「机器在工作」。 */
        private long lastWork;

        SteamGeneratorTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public net.neoforged.neoforge.energy.IEnergyStorage getCapContent(IO io) {
            return storage;
        }

        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine machine = getMachine();
            if (machine == null || storage == null) {
                return;
            }
            final Level level = machine.getLevel();
            if (level == null || level.isClientSide) {
                return;
            }
            final boolean formed = machine instanceof MBDMultiblockMachine multi && multi.isFormed();
            if (formed) {
                if (!formedLast) {
                    rotorScan = 0;
                }
                convert(level, machine);
                driveRotors(level, (MBDMultiblockMachine) machine);
            } else if (formedLast) {
                // 散架：转子退回普通方块外观（不然会留下一根定格不转的 3D 轴）
                CspRotorDrive.release(level, rotors);
                rotors.clear();
                rotorAxis = null;
            }
            formedLast = formed;
        }

        /**
         * 驱动转子：每 tick 刷一遍（只有转速变化时才发包），每 {@link #ROTOR_RESCAN} tick
         * 重新问一次结构里转子的位置。
         */
        private void driveRotors(Level level, MBDMultiblockMachine multi) {
            // ⚠ 这里**绝不能**写 `|| rotors.isEmpty()` 来「没找到就赶紧重试」。
            // scan 内部要对 271 格 pattern 按最多 3 个候选朝向各做一遍 collectTrackedPositions，
            // 扫不到时 rotors 恒空 → 条件每 tick 成立 → 每 tick 3 次全结构匹配，
            // 服务端 tick 直接被拖垮。
            if (--rotorScan <= 0) {
                rotorScan = ROTOR_RESCAN;
                rotorAxis = CspRotorDrive.scan(level, multi, rotors);
            }
            if (rotors.isEmpty() || rotorAxis == null) {
                return;
            }
            CspRotorDrive.paint(level, rotors, rotorAxis, isWorking(level, multi) ? CspRotorDrive.SPEED : 0.0F);
        }

        /**
         * 机器是否「正在工作」——转子跟着它转 / 停。
         *
         * <p>判据：真的在送电（{@link #lastWork} 在 {@link #WORKING_WINDOW} tick 内被刷新过）。
         */
        private boolean isWorking(Level level, MBDMachine machine) {
            final RecipeLogic logic = machine.getRecipeLogic();
            if (logic != null && logic.isWorking()) {
                return true;
            }
            return level.getGameTime() - lastWork <= WORKING_WINDOW;
        }

        /**
         * 蒸汽 → FE：从结构里的通用流体输入口抽 {@code mekanism:steam}，按
         * {@link #FE_PER_STEAM} 折算，推进结构里<b>其它</b>能量 trait（电源输出口）。
         */
        private void convert(Level level, MBDMachine machine) {
            final Fluid steam = steamFluid();
            if (steam == null || steam == Fluids.EMPTY) {
                return;
            }
            final int energySpace = storage.getMaxEnergyStored() - storage.getEnergyStored();
            if (energySpace <= 0) {
                return;
            }
            // 满负荷折算：最多 STEAM_PER_TICK mB 蒸汽 → FE_MAX FE
            final int wantSteam = Math.min(STEAM_PER_TICK, energySpace / FE_PER_STEAM);
            if (wantSteam <= 0) {
                return;
            }
            final int drained = drainSteam(machine, steam, wantSteam);
            if (drained <= 0) {
                return;
            }
            final int fe = drained * FE_PER_STEAM;
            storage.receiveEnergy(fe, false);
            final int pushed = pushPower(machine, fe);
            if (pushed > 0) {
                // 真的把电送出去了 = 「机器在工作」，转子该转
                lastWork = level.getGameTime();
            }
            // 推不出去的电留着自己缓冲里（storage 已 receive），不凭空损耗
        }

        /** 从结构里的流体输入口抽走指定量蒸汽，返回实际抽到多少 mB。 */
        private int drainSteam(MBDMachine machine, Fluid steam, int amount) {
            int left = amount;
            for (ITrait trait : machine.getRecipeLogicTraits()) {
                if (!(trait instanceof FluidTankCapabilityTrait fluid)) {
                    continue;
                }
                for (FluidStorage tank : fluid.storages) {
                    if (left <= 0) {
                        return amount;
                    }
                    final FluidStack stack = tank.getFluid();
                    if (stack.isEmpty() || stack.getFluid() != steam) {
                        continue;
                    }
                    final FluidStack out = tank.drain(left, IFluidHandler.FluidAction.EXECUTE);
                    left -= out.getAmount();
                }
            }
            return amount - left;
        }

        /** 把 FE 塞进结构里的通用电源输出口。 */
        private int pushPower(MBDMachine machine, int fe) {
            for (ITrait trait : machine.getRecipeLogicTraits()) {
                if (!(trait instanceof ForgeEnergyCapabilityTrait other) || other == this) {
                    continue;
                }
                if (other.storage == null) {
                    continue;
                }
                final int got = other.storage.receiveEnergy(fe, false);
                if (got > 0) {
                    return got;
                }
            }
            return 0;
        }
    }

    /** 供 Jade 显示额定值。 */
    public static int steamPerTick() {
        return STEAM_PER_TICK;
    }

    /** 供 Jade 显示额定值。 */
    public static int feMax() {
        return FE_MAX;
    }
}
