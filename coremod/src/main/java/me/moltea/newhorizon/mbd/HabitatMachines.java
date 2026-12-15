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
import com.lowdragmc.mbd2.utils.ControllerBlockInfo;
import com.lowdragmc.lowdraglib2.utils.data.BlockInfo;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import java.util.ArrayList;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 月球基地维生舱 —— 两台 MBD2 多方块。
 *
 * <p>借 UNBOUND 原生机制：{@code Rooms.around()} flood-fill 密闭房间，
 * {@code AirZones.hold()} 把格子写成空气区；玩家眼睛被覆盖即跳过耗氧/窒息与极寒伤害。
 * 见 {@link HabitatLifeSupport}。</p>
 *
 * <p><b>v7 门单元重写（2026-12-12 第三轮实机反馈）</b>：</p>
 * <ul>
 * <li><b>不再逐格写死 FACING/INDEX</b>。存档实测：MBD2 的
 * {@code MultiblockState.getBlockState()} 会按主控朝向把世界方块状态反向旋转后再与
 * pattern 比较，且 {@code PatternPredicate.rotateFollowController} 默认 true。
 * v6 逐格写死 NORTH/WEST/EAST/SOUTH 后，门心被旋成一种朝向、部件被旋成另一种朝向，
 * 6 格碰撞体互相垂直 → 玩家开不了门、出不去。v7 只用
 * {@code Predicates.blocks(door)} / {@code Predicates.blocks(part)} 认方块种类，
 * 朝向与 INDEX 交给 {@code AirlockItem} 放置时统一写入，6 格天然一致。</li>
 * <li><b>门心/部件位置按 {@code AirlockBlock.cells()} 重排</b>：门心固定在 2×3 单元的一个角，
 * 部件必须落在 {@code heart.relative(side(facing), col).above(row)} 指定的另外 5 格；
 * v6 把 heart 与 col=1 的顺序写反，导致门整体错开一格。</li>
 * <li><b>v8 门正前方留空</b>：门洞左右是钛机壳门框；门正前方 2 格宽改成空气，
 * 让玩家能从外面直接走到门口，不再被一整排钛机壳挡住出不去。</li>
 * <li><b>v8 走廊两端开门</b>：z=0 与 z=23 两端各留一扇 2×3 气闸门，两头都能进出。</li>
 * <li><b>主控朝内</b>：预览中主控按「核心舱 SOUTH / 走廊 WEST」写入
 * {@link ControllerBlockInfo}；pattern 按主控朝向反旋转，实机与预览一致。</li>
 * </ul>
 *
 * <p><b>气闸门</b>：{@code unbound:airlock_door} 是 2 宽 × 3 高整体单元（1 门心+5 部件），
 * 用气闸门物品放置即可保证朝向/INDEX 一致；碰撞体由 {@code AirlockBlock.shape(FACING)}
 * 决定，开门后整组 6 格同时变为空。</p>
 *
 * <p>创造页：{@code unbound:devices}。</p>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class HabitatMachines {

    public static final ResourceLocation CORE_ID = rl("lunar_habitat_core");
    public static final ResourceLocation CORRIDOR_ID = rl("lunar_corridor");

    private static final ResourceLocation CASING = rl("common_titanium_casing");
    private static final ResourceLocation FRAME = rl("poc_frame");
    private static final ResourceLocation GLASS = rl("blast_glass");
    private static final ResourceLocation DOOR =
            ResourceLocation.fromNamespaceAndPath("unbound", "airlock_door");
    private static final ResourceLocation DOOR_PART =
            ResourceLocation.fromNamespaceAndPath("unbound", "airlock_part");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    // v12：三种导电机器外壳可插入结构的实心位（X/S/G/F），导电能力见 block/ConductiveCasing.java
    private static final ResourceLocation CASING_MODERN =
            ResourceLocation.fromNamespaceAndPath("kubejs", "modern_machine_casing");
    private static final ResourceLocation CASING_ELITE =
            ResourceLocation.fromNamespaceAndPath("kubejs", "elite_machine_casing");
    private static final ResourceLocation CASING_HIGH = rl("elite_high_casing");
    /** 每个结构最多可插入的机器外壳数量（三种合计）。 */
    private static final int MAX_INSERTED_CASING = 10;

    // v13：四种通用室内传输口可插入结构实心位（X/S/G/F），每种独立上限 4 个。
    private static final int MAX_INSERTED_PORT = 4;

    /** 每 20 tick 燃料消耗（mB 火箭燃料）/ FE。 */
    public static final int FUEL_PER_20T = 2;
    public static final int FE_PER_20T = 1280;
    public static final int FUEL_CAPACITY = 16_000;
    public static final int FE_CAPACITY = 16_000_000;

    public static final String TRAIT_ENERGY = "habitat_energy";
    public static final String TRAIT_FUEL = "habitat_fuel";

    private HabitatMachines() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(coreDefinition());
        event.register(corridorDefinition());
    }

    // ---------------- 主控定义 ----------------

    private static MultiblockMachineDefinition coreDefinition() {
        String[][] preview = coreLayers();
        // 主控在北墙、门也在北墙；实机朝 SOUTH 才是「朝内」，
        // pattern 按 SOUTH 反向旋转，使实机布局与预览完全一致。
        String[][] pattern = rotateForController(preview, 6, 17, Direction.SOUTH);
        return builder(CORE_ID, "月球基地核心舱", HabitatRecipes.RECIPE_TYPE_ID,
                preview, pattern, Direction.SOUTH,
                "球形核心舱 19×13×19：下半球钛机壳 + 上半球防爆玻璃穹顶 + 航天合金框架肋",
                "三扇 2×3 气闸门：门心在左格、部件在右格；门朝向按所在墙面分别安装",
                "门正前方留空可直接走进，门两侧钛机壳包框；主控在大门左侧墙面朝舱内",
                "顶盖/底盘实心封死，内腔全空且完全密封；门开即失压停机",
                "每 3200t 消耗 500mB 氧气 + 1000mB 燃料，运行中 1280 FE/t",
                "氧气二选一：MV 流体口接 c:oxygen 流体，或 MV/LV 化学品口接 MEK 气管氧气");
    }

    private static MultiblockMachineDefinition corridorDefinition() {
        String[][] preview = corridorLayers();
        // 走廊主控在东墙，朝 WEST 才是「朝内」；pattern 按 WEST 反向旋转。
        String[][] pattern = rotateForController(preview, 0, 12, Direction.WEST);
        return builder(CORRIDOR_ID, "月球基地走廊", HabitatRecipes.CORRIDOR_RECIPE_TYPE_ID,
                preview, pattern, Direction.WEST,
                "长条走廊 4×5×24：防爆玻璃侧墙 / 钛机壳地顶 / 每 4 格一道框架箍",
                "两端各一扇 2×3 气闸门，两头均可进出；内腔 2×3 贯通",
                "主控在侧墙正中且正面朝走廊内；密封房间可跨段共享，门开全段停机",
                "每 3200t 消耗 125mB 氧气 + 250mB 燃料，运行中 320 FE/t（核心舱 1/4）",
                "氧气二选一：MV 流体口接 c:oxygen 流体，或 MV/LV 化学品口接 MEK 气管氧气");
    }

    /**
     * MBD2 用主控朝向决定 pattern 展开方向；预览却始终按 NORTH 算坐标。
     * 这里把 pattern 按主控朝向反旋转，保证「预览长什么样，实机按朝内主控摆就长什么样」。
     */
    private static String[][] rotateForController(String[][] layers, int controllerCol,
                                                  int controllerRow, Direction facing) {
        int minC = Integer.MAX_VALUE;
        int maxC = Integer.MIN_VALUE;
        int minR = Integer.MAX_VALUE;
        int maxR = Integer.MIN_VALUE;
        // layers[y][row][col]：y 不变，只旋转水平面上的 (row, col)。
        for (String[] aisle : layers) {
            for (int row = 0; row < aisle.length; row++) {
                for (int col = 0; col < aisle[row].length(); col++) {
                    int[] nrnc = rotateCell(col - controllerCol, row - controllerRow, facing);
                    minC = Math.min(minC, nrnc[1]);
                    maxC = Math.max(maxC, nrnc[1]);
                    minR = Math.min(minR, nrnc[0]);
                    maxR = Math.max(maxR, nrnc[0]);
                }
            }
        }
        int height = maxR - minR + 1;
        int width = maxC - minC + 1;
        char[][][] cells = new char[layers.length][height][width];
        for (char[][] aisle : cells) {
            for (char[] row : aisle) {
                java.util.Arrays.fill(row, ' ');
            }
        }
        for (int y = 0; y < layers.length; y++) {
            for (int row = 0; row < layers[y].length; row++) {
                for (int col = 0; col < layers[y][row].length(); col++) {
                    int[] nrnc = rotateCell(col - controllerCol, row - controllerRow, facing);
                    cells[y][nrnc[0] - minR][nrnc[1] - minC] = layers[y][row].charAt(col);
                }
            }
        }
        String[][] out = new String[layers.length][height];
        for (int y = 0; y < layers.length; y++) {
            for (int row = 0; row < height; row++) {
                out[y][row] = new String(cells[y][row]);
            }
        }
        return out;
    }

    /** 返回 {newRowRel, newColRel}；使实机在主控 facing 下的布局等于预览 NORTH 布局。 */
    private static int[] rotateCell(int dc, int dr, Direction facing) {
        if (facing == Direction.SOUTH) {
            return new int[]{-dr, -dc};
        }
        if (facing == Direction.WEST) {
            return new int[]{dc, -dr};
        }
        if (facing == Direction.EAST) {
            return new int[]{-dc, dr};
        }
        return new int[]{dr, dc};
    }

    private static MultiblockMachineDefinition builder(ResourceLocation id, String cnName,
                                                        ResourceLocation recipeTypeId,
                                                        String[][] previewLayers,
                                                        String[][] patternLayers,
                                                        Direction controllerFacing,
                                                        String... tooltips) {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + id.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", w -> w.modelRenderer(rl("block/" + id.getPath() + "_active"))
                        .lightLevel(6))
                .child("waiting", w -> w.modelRenderer(rl("block/" + id.getPath())).lightLevel(0))
                .child("suspend", w -> w.modelRenderer(rl("block/" + id.getPath())).lightLevel(0))
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                // v10：专用纯流体界面（氧气罐/燃料罐/能量条/状态行），无物品格、无进度箭头
                .uiTemplate(MachineUiBuilder.habitat("block.new_horizoncore." + id.getPath()))
                .build();

        // v10：氧气/燃料罐与电力都来自结构里的 MV 接口 part，MBD2 会把 part 的
        // recipe handler 汇总到主控 holder，配方从接口读写；主控自身不再放重复 trait，
        // 避免同一路流体/能量被两个 handler 各扣一次。
        // 配件数量在 buildPattern 强制：1~2 个 MV 流体口（燃料/氧气）+ 1~2 个化学品口（MEK 氧）
        // + 严格 2 个 MV 能量口。

        // 运行配方逻辑：氧气+燃料+电力，无物品、无产物，按 priority 择优燃料。
        // 核心舱 / 走廊用各自配方类型，消耗量相差 4 倍。
        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(recipeTypeId)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        List<Component> tips = new ArrayList<>();
        tips.add(Component.literal("§7" + cnName + "§r"));
        for (String s : tooltips) {
            tips.add(Component.literal("§8" + s + "§r"));
        }

        MultiblockMachineDefinition.Builder b = MultiblockMachineDefinition.builder();
        b.id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(tips)
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);

        MultiblockMachineDefinition def = b.build();
        ResourceLocation machineId = id;
        def.blockPatternFactory(m -> buildPattern(m, patternLayers, machineId));
        // 预览用未旋转的设计图，主控正面朝房间中心：核心舱 SOUTH / 走廊 WEST。
        def.shapeInfoFactory(d -> shapeInfos(previewLayers, machineId, controllerFacing));
        return def;
    }

    // ---------------- pattern ----------------

    /*
     * 气闸门单元符号：D = 门心、P = 部件。
     * 两个符号用同一个「任意门方块」匹配器：只要 2x3 门洞 6 格是门心或部件即可，
     * 不写死哪格必须是门心、也不写死 FACING / INDEX。
     * 原因：① 朝向和 INDEX 由 unbound 的 AirlockItem 整体放置时统一写入，6 格天然一致；
     * ② MBD2 匹配时会按主控朝向反向旋转世界方块状态，写死 FACING 会被旋走，导致
     *    门心与部件碰撞体互相垂直、玩家开不了门。实测存档正是这个现象。
     */
    private static final char SYM_DOOR_HEART = 'D';
    private static final char SYM_DOOR_PART = 'P';

    private static BlockPattern buildPattern(MBDMultiblockMachine machine, String[][] layers,
                                             ResourceLocation id) {
        Block casing = BuiltInRegistries.BLOCK.get(CASING);
        Block frame = BuiltInRegistries.BLOCK.get(FRAME);
        Block glass = BuiltInRegistries.BLOCK.get(GLASS);
        Block door = BuiltInRegistries.BLOCK.get(DOOR);
        Block part = BuiltInRegistries.BLOCK.get(DOOR_PART);
        Block controller = BuiltInRegistries.BLOCK.get(id);

        // v14（2026-12-15 用户定稿 · 模板规则）：配方里存在流体输入、化学品输入（化学品氧版）
        // 与能量输入 → 三类接口全部强制至少 1 个：
        //   · 流体口 1~2 个（化学品氧版接燃料；流体氧版接氧气+燃料）；
        //   · 化学品口 1~2 个（MEK 氧气，MV/LV 都认）；
        //   · 能量口严格 2 个 MV（沿用 2026-12-12 定稿）。
        Block mvFluidIn = BuiltInRegistries.BLOCK.get(NHMvPorts.FLUID_IN);
        Block mvEnergyIn = BuiltInRegistries.BLOCK.get(NHMvPorts.ENERGY_IN);
        Block mvChemIn = BuiltInRegistries.BLOCK.get(NHMvPorts.CHEM_IN);
        Block lvChemIn = BuiltInRegistries.BLOCK.get(NHLvPorts.CHEM_IN);

        TraceabilityPredicate fluidIn = Predicates.blocks(mvFluidIn)
                .setMinGlobalLimited(1, 2).setMaxGlobalLimited(2, 2);
        // 2026-12-15 用户定稿 · 模板规则：化学品氧版配方需要化学品输入 → 化学品输入口强制
        // 至少 1 个（MV 与 LV 口都认，上限 2）。
        TraceabilityPredicate chemIn = Predicates.blocks(mvChemIn, lvChemIn)
                .setMinGlobalLimited(1, 1).setMaxGlobalLimited(2, 1);
        TraceabilityPredicate energyIn = Predicates.blocks(mvEnergyIn)
                .setMinGlobalLimited(2, 2).setMaxGlobalLimited(2, 2);
        // v12：三种导电机器外壳可插入结构实心位。四种外壳谓词都或进 X/G/S/F，
        // 共用同一个实例 → setMaxGlobalLimited 的计数在整个 pattern 内共享，
        // 也就是「核心舱/走廊各自最多 10 个机器外壳」（三种合计），与端口限制同理。
        Block casingModern = BuiltInRegistries.BLOCK.get(CASING_MODERN);
        Block casingElite = BuiltInRegistries.BLOCK.get(CASING_ELITE);
        Block casingHigh = BuiltInRegistries.BLOCK.get(CASING_HIGH);
        TraceabilityPredicate machineCasing = Predicates.blocks(casingModern, casingElite, casingHigh)
                .setMaxGlobalLimited(MAX_INSERTED_CASING, 0);

        // v13：四种通用室内传输口可插入结构实心位，每种独立上限 4 个（各自独立谓词 → 独立计数）。
        Block iFluidIn = BuiltInRegistries.BLOCK.get(IndoorPorts.FLUID_IN);
        Block iFluidOut = BuiltInRegistries.BLOCK.get(IndoorPorts.FLUID_OUT);
        Block iChemIn = BuiltInRegistries.BLOCK.get(IndoorPorts.CHEM_IN);
        Block iChemOut = BuiltInRegistries.BLOCK.get(IndoorPorts.CHEM_OUT);
        TraceabilityPredicate indoorFluidIn = Predicates.blocks(iFluidIn)
                .setMaxGlobalLimited(MAX_INSERTED_PORT, 0);
        TraceabilityPredicate indoorFluidOut = Predicates.blocks(iFluidOut)
                .setMaxGlobalLimited(MAX_INSERTED_PORT, 0);
        TraceabilityPredicate indoorChemIn = Predicates.blocks(iChemIn)
                .setMaxGlobalLimited(MAX_INSERTED_PORT, 0);
        TraceabilityPredicate indoorChemOut = Predicates.blocks(iChemOut)
                .setMaxGlobalLimited(MAX_INSERTED_PORT, 0);

        // X/G/S 壳位允许被能量/流体/化学品端口替换；F 框架；门、C 主控、空气不替换。
        // 四种实心结构位都额外接受机器外壳（10 个上限）与四种室内传输口（每种 4 个上限）。
        TraceabilityPredicate x = Predicates.blocks(casing).or(fluidIn).or(chemIn).or(energyIn)
                .or(machineCasing).or(indoorFluidIn).or(indoorFluidOut).or(indoorChemIn).or(indoorChemOut);
        TraceabilityPredicate g = Predicates.blocks(glass).or(fluidIn).or(chemIn).or(energyIn)
                .or(machineCasing).or(indoorFluidIn).or(indoorFluidOut).or(indoorChemIn).or(indoorChemOut);
        TraceabilityPredicate f = Predicates.blocks(frame).or(machineCasing)
                .or(indoorFluidIn).or(indoorFluidOut).or(indoorChemIn).or(indoorChemOut);
        TraceabilityPredicate s = Predicates.blocks(casing).or(fluidIn).or(chemIn).or(energyIn)
                .or(machineCasing).or(indoorFluidIn).or(indoorFluidOut).or(indoorChemIn).or(indoorChemOut);

        FactoryBlockPattern factory = FactoryBlockPattern.start(
                RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP);
        for (String[] rows : layers) {
            factory = factory.aisle(rows);
        }
        factory
                .where('C', Predicates.controller(Predicates.blocks(controller)))
                .where('X', x)
                .where('S', s)
                .where('G', g)
                .where('F', f)
                .where('.', Predicates.air())
                // 门洞 6 格只要求是门方块（门心或部件），不锁朝向/INDEX/具体格位；
                // 用气闸门物品整体放置即可保证 6 格状态一致、可正常开合与密封。
                .where(SYM_DOOR_HEART, Predicates.blocks(door, part))
                .where(SYM_DOOR_PART, Predicates.blocks(door, part));
        return factory.build();
    }

    private static MultiblockShapeInfo[] shapeInfos(String[][] layers, ResourceLocation id,
                                                    Direction controllerFacing) {
        int[] repetition = new int[layers.length];
        java.util.Arrays.fill(repetition, 1);
        BlockPattern pattern = buildPattern(null, layers, id);
        BlockInfo[][][] preview = pattern.getPreview(repetition);
        // 默认 ControllerBlockInfo 是 NORTH；改成面朝舱内的方向，预览里主控正面可见。
        for (BlockInfo[][] aisle : preview) {
            for (BlockInfo[] row : aisle) {
                for (BlockInfo info : row) {
                    if (info instanceof ControllerBlockInfo controller) {
                        controller.setFacing(controllerFacing);
                    }
                }
            }
        }
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(preview)};
    }

    // ---------------- 核心舱结构 ----------------

    /**
     * 13 层 y=0..12 × 19×19。半径 9×8 + 8/7/6/5/4 平滑收口；
     * y0 底盘、y12 顶盖实心封死。壳圈厚度约 1.3 格，框架肋只在壳圈生成，
     * 内腔完全留空。三扇门：大门 z=8 面 x=-1..0、左右小门 x=±8 面 z=-1..0，
     * 各为 2×3 单门单元，门两侧是钛机壳门框、门正前方与门内各挖空可通行。
     * 主控在大门左侧墙面 x=-3,z=8,y=2。
     */
    private static String[][] coreLayers() {
        int[] radius = {9, 9, 9, 9, 9, 9, 9, 9, 8, 7, 6, 5, 4};
        String[][] layers = new String[13][];
        for (int y = 0; y < 13; y++) {
            int r = radius[y];
            String[] rows = new String[19];
            for (int zi = 0; zi < 19; zi++) {
                int z = zi - 9;
                StringBuilder row = new StringBuilder(19);
                for (int xi = 0; xi < 19; xi++) {
                    int x = xi - 9;
                    row.append(coreCell(x, y, z, r, radius));
                }
                rows[zi] = row.toString();
            }
            layers[y] = rows;
        }
        return layers;
    }

    private static char coreCell(int x, int y, int z, int r, int[] radius) {
        double dh = Math.sqrt(x * x + z * z);
        if (dh > r) {
            return ' '; // 球外：不检查
        }
        // 底盘 / 顶盖实心封死
        if (y == 0 || y == 12) {
            return 'S';
        }
        char c;
        if (dh > r - 1.3) {
            // 壳体圈：下半钛机壳，上半防爆玻璃，经/纬向框架肋
            c = y >= 7 ? 'G' : 'X';
            if (x == 0 || z == 0 || Math.abs(x) == Math.abs(z) || y == 7) {
                c = 'F';
            }
        } else {
            c = '.'; // 内腔全空
        }

        // ===== 三扇 2×3 气闸门 =====
        // 保留实机已建好的门位：门心(D)在 2 格跨度中坐标较大的那格，另一格是部件(P)。
        // pattern 只认方块种类、不锁 FACING/INDEX，避免 MBD2 按主控朝向反向旋转
        // 世界状态后把门心和部件旋成互相垂直的碰撞体。
        // 大门 z=8 面：x=0 门心、x=-1 部件
        if (y >= 1 && y <= 3 && z == 8 && (x == -1 || x == 0)) {
            return x == 0 ? SYM_DOOR_HEART : SYM_DOOR_PART;
        }
        // x=8 面：z=-1 门心、z=0 部件
        if (y >= 1 && y <= 3 && x == 8 && (z == -1 || z == 0)) {
            return z == -1 ? SYM_DOOR_HEART : SYM_DOOR_PART;
        }
        // x=-8 面：z=0 门心、z=-1 部件
        if (y >= 1 && y <= 3 && x == -8 && (z == -1 || z == 0)) {
            return z == 0 ? SYM_DOOR_HEART : SYM_DOOR_PART;
        }
        // 门内侧 2 格深空气，保证开门后能直接走进舱内（不再额外挖旁侧空格）
        if (y >= 1 && y <= 3 && (z == 7 || z == 6) && (x == -1 || x == 0)) {
            return '.';
        }
        if (y >= 1 && y <= 3 && (x == 7 || x == 6) && (z == -1 || z == 0)) {
            return '.';
        }
        if (y >= 1 && y <= 3 && (x == -7 || x == -6) && (z == -1 || z == 0)) {
            return '.';
        }
        // 门正前方那一列必须留空，否则一整排钛机壳堵在门外，玩家出不去。
        // 大门在 z=8 面，正前方 z=9 的 x=-1..0 两格挖空；
        // x=8 / x=-8 两扇侧门的正前方分别是 x=9 / x=-9 的 z=-1..0 两格挖空。
        if (y >= 1 && y <= 3) {
            if (z == 9 && (x == -1 || x == 0)) return '.';
            if (x == 9 && (z == -1 || z == 0)) return '.';
            if (x == -9 && (z == -1 || z == 0)) return '.';
        }
        // 门两侧紧贴的格子保留钛机壳（不留空、不立框架），只作门框不挡门洞。
        if (y >= 1 && y <= 3) {
            if (z == 8 && (x == -2 || x == 1)) return 'X';
            if (x == 8 && (z == -2 || z == 1)) return 'X';
            if (x == -8 && (z == -2 || z == 1)) return 'X';
        }

        // 主控：大门左侧墙面 x=-3,z=8,y=2，正面朝舱内
        if (x == -3 && z == 8 && y == 2) {
            return 'C';
        }
        return c;
    }

    // ---------------- 走廊结构 ----------------

    /** 5 层 y=0..4 × 24 行 z=0..23 × 4 列 x=-2..1；两端各一门，主控在侧墙。 */
    private static String[][] corridorLayers() {
        String[][] layers = new String[5][];
        for (int y = 0; y < 5; y++) {
            String[] rows = new String[24];
            for (int z = 0; z < 24; z++) {
                StringBuilder row = new StringBuilder(4);
                for (int xi = 0; xi < 4; xi++) {
                    int x = xi - 2;
                    row.append(corridorCell(x, y, z));
                }
                rows[z] = row.toString();
            }
            layers[y] = rows;
        }
        return layers;
    }

    private static char corridorCell(int x, int y, int z) {
        // z=0 端：一扇门 x=-1..0, y=1..3；门心 x=-1、部件 x=0，不锁 FACING/INDEX
        if (z == 0) {
            if (-1 <= x && x <= 0 && y >= 1 && y <= 3) {
                return x == -1 ? SYM_DOOR_HEART : SYM_DOOR_PART;
            }
            return 'X';
        }
        // z=23 另一端：同样留一扇 2×3 气闸门，走廊两头都能进出
        if (z == 23) {
            if (-1 <= x && x <= 0 && y >= 1 && y <= 3) {
                return x == -1 ? SYM_DOOR_HEART : SYM_DOOR_PART;
            }
            return 'X';
        }
        boolean shell = (y == 0 || y == 4 || x == -2 || x == 1);
        if (!shell) {
            return '.'; // 内腔全空
        }
        char c = (y == 0 || y == 4) ? 'X' : 'G';
        if (z == 4 || z == 8 || z == 12 || z == 16 || z == 20
                || ((x == -2 || x == 1) && (y == 0 || y == 4))) {
            c = 'F';
        }
        // 主控在左侧墙正中 x=-2, y=2, z=12
        if (x == -2 && y == 2 && z == 12) {
            return 'C';
        }
        return c;
    }
}
