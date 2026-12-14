package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Button;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import me.moltea.newhorizon.item.FreightAddressCardItem;
import net.minecraft.network.chat.Component;
import org.appliedenergistics.yoga.YogaOverflow;
import org.appliedenergistics.yoga.YogaPositionType;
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
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.MultiblockMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigPartSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「太空无人机发射船坞」—— MBD2 多方块机器（2026-12-07 阶段一：结构成型）。
 *
 * <p>结构 12 层（自下而上）：L0/L1 地基8x8 → L2 圆台底8x8(4电池+主控+接口位) → L3 圆台中6x6
 * → L4 圆台顶4x4 → L5 孤立2x2对接口 → L6 底推送2x2 → L7-L10 滑轨2x2 → L11 顶推送2x2；
 * 紫色支撑钢架从 L1 四角斜撑内收至 L7 环台。
 *
 * <p>pattern 方向：start(LEFT, FRONT, UP) · 字符沿 LEFT(x) · 字符串间 FRONT(y) · aisle调用间 UP(层高)。
 * 每次 aisle() = 一层(8字符串×8字符)，共 12 次调用自下而上；全 12 层前后/左右均以 3.5 为中心镜像对称。
 *
 * <p>接口：圆台机身 H/I 位可替换为「物品/化学品/流体 输入接口」或「三种输出接口」或「能量接口」part
 * （MMCR 式位置任意、数量可变、可混插），capability 由 controller 自动聚合。
 *
 * <p>船坞仓库：<b>必装</b>，固定在主控正右一格（L2 的 'W' 位，玩家面对主控时的右手边）；
 * 该格不放仓库方块 → 结构不成形。仓库不可插到其它 H/I 位。
 *
 * <p>阶段二待做：无人机物品注册 + 锁定/解锁/耗电逻辑 + 旋转星球按钮交互 + 电池悬停条。
 */
@EventBusSubscriber(modid = "new_horizoncore", bus = EventBusSubscriber.Bus.MOD)
public final class DroneDockMachine {

    public static final ResourceLocation ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_controller");
    public static final ResourceLocation RECIPE_TYPE_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_docking");

    /** 物品接口 part。 */
    public static final ResourceLocation ITEM_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_item_port");
    /** 化学品接口 part（MEK 化学品）。 */
    public static final ResourceLocation CHEM_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_chem_port");
    /** 流体接口 part。 */
    public static final ResourceLocation FLUID_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_fluid_port");
    /** 能量接口 part（MMCR 式独立电源口，2026-12-07 用户要求）。 */
    public static final ResourceLocation ENERGY_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_energy_port");
    /** 船坞仓库 part（进货仓：22 格物品 + 4 流体 + 4 化学品，2026-12-07 用户定稿）。 */
    public static final ResourceLocation WAREHOUSE_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_warehouse");
    /** 物品输出接口（把主控卸货区接到结构侧面，只出，无 GUI）。 */
    public static final ResourceLocation ITEM_OUT_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_item_out_port");
    /** 流体输出接口。 */
    public static final ResourceLocation FLUID_OUT_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_fluid_out_port");
    /** 化学品输出接口。 */
    public static final ResourceLocation CHEM_OUT_PORT_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_chem_out_port");

    /** 主控的维度卡槽 trait 名（1 格；跨维度运输时插「本端维度所属族」的卡）。 */
    public static final String DIM_CARD_TRAIT = "item_dim_card";

    private static final ResourceLocation MODEL_IDLE =
            ResourceLocation.fromNamespaceAndPath("unbound", "block/drone_dock_controller");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    // ---- 界面资源（2026-12-07 阶段二：288x256 专用面板，见 tmp_tex/dock_gui/gen_dock_gui.py）----
    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/drone_dock_panel.png");
    private static final ResourceLocation BTN_BASE =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/drone_dock_button.png");
    private static final ResourceLocation BTN_HOVER =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/drone_dock_button_hover.png");
    private static final ResourceLocation BTN_PRESSED =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/drone_dock_button_pressed.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");
    /** 船坞仓库面板（进货仓，2026-12-07 用户定稿，见 tmp_tex/dock_gui/gen_warehouse_gui.py）。 */
    private static final ResourceLocation WAREHOUSE_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/drone_dock_warehouse_panel.png");

    // ---- 界面几何：全部数值与 gen_dock_gui.py 的布局常量 1:1 对应，改一边必须同步另一边 ----
    private static final float W = 288.0F;
    private static final float H = 242.0F;
    private static final float DIV_X = 238.0F;

    /** 22 个卸货输出物品格：11 列 x 2 行（2026-12-07 用户要求 16 → 22）。 */
    private static final int OUT_COLS = 11;
    private static final int OUT_ROWS = 2;
    private static final int OUT_N = OUT_COLS * OUT_ROWS;

    /** 4 个流体罐 + 4 个化学品罐：与物品格同一起点，第 5 个前留 3px 空档做分隔。 */
    private static final int TANKS_EACH = 4;

    // ---- 船坞仓库（进货仓）布局：与 tmp_tex/dock_gui/gen_warehouse_gui.py 1:1 对应 ----
    private static final float WH_W = 288.0F;
    private static final float WH_H = 224.0F;
    /** 进货仓物品格：11 列 x 2 行 = 22 格（用户定稿，22 格即「22 种」上限）。 */
    private static final int WH_COLS = 11;
    private static final int WH_ROWS = 2;
    private static final int WH_ITEM_N = WH_COLS * WH_ROWS;
    /** 进货仓流体罐 / 化学品罐各 4 个（4 种上限）。 */
    private static final int WH_TANKS = 4;

    private static final int TROUGH_OUTLINE = 0xFF0D0D11;
    private static final int TROUGH_RING = 0xFF231C26;
    private static final int TROUGH_FILL = 0xFF2F2A34;

    /** 主控自备 IO：22 输出物品格 / 4 流体 / 4 化学品 / 无人机槽 / FE 缓冲。 */
    private static final int OUT_SLOTS = OUT_N;
    /** 每个流体罐 / 化学品罐的容量：300 B（2026-12-07 用户定稿，与单趟运输上限对齐）。 */
    private static final int TANK_CAPACITY = 300_000;
    private static final long CHEM_CAPACITY = 300_000L;
    private static final int FE_CAPACITY = 16_000_000;
    /** 主控充能速率（用户定稿：电源接口输入量 ≥ 1M 的一半，这里直接给满 1M FE/t）。 */
    private static final int FE_RECEIVE = 1_000_000;
    /** 能量接口 part 的缓冲与过流：接口只是「接线口」，能量靠 transport 每 tick 抽进主控。 */
    private static final int PORT_FE_CAPACITY = 4_000_000;
    private static final int PORT_FE_TRANSFER = 1_000_000;

    // 严禁写成 static final Block 字段：@EventBusSubscriber 类在 mod construction
    // 阶段就会被加载，早于 KubeJS startup 脚本注册方块，那时 get() 只会拿到 Blocks.AIR，
    // predicate 变成“要求该位置是空气”→ 结构永远匹配不上。必须在 buildPattern()（运行时）现取。
    // ---- 船坞方块 ID（COREMOD 自家命名空间）----
    // 2026-12-08 迁移收尾：原先这 7 个方块住在 kubejs/startup_scripts/unbound_drone_dock.js
    // （kubejs:drone_dock_*），方块本体已进 NHBlocks（new_horizoncore:dock_*），
    // 这里必须同步切过来，否则结构认的还是 KubeJS 那套、COREMOD 那套变成空壳（游戏里两套方块并存）。
    // 旧的 kubejs 脚本与资源已删除，别再指回 kubejs 命名空间。
    private static final String NH = "new_horizoncore";
    private static final ResourceLocation RL_FOUNDATION = rl("dock_foundation");
    /**
     * 机身方块（2026-12-09 用户定稿）：船坞不再用专属钛机壳，机身统一用「通用钛机壳」，
     * 与再生燃料电池 / 大型太阳能阵列同一块壳板；船坞只保留「接口」是自己的专属方块。
     */
    private static final ResourceLocation RL_HULL = rl("common_titanium_casing");
    private static final ResourceLocation RL_RAIL = rl("dock_rail");
    private static final ResourceLocation RL_PUSHER = rl("dock_pusher");
    private static final ResourceLocation RL_BATTERY = rl("dock_battery");
    private static final ResourceLocation RL_PORT = rl("dock_port");
    /**
     * 支撑框架方块（2026-12-09 用户指定）：S 位改用最初的 POC 验证框架（镂空 X 撑角梁），
     * 与再生燃料电池的四角拉杆是同一块，视觉上整个多方块家族统一成同一套骨架。
     */
    private static final ResourceLocation RL_FRAME = rl("poc_frame");

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NH, path);
    }

    /** 运行时解析方块；未注册时返回 AIR（pattern 里会用 blocksOnly 过滤并报错）。 */
    private static Block block(ResourceLocation id) {
        return BuiltInRegistries.BLOCK.get(id);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        // 1) 三种输入接口（无暂存，货直接进船坞仓库）+ 独立电源口
        event.register(buildPortDefinition(ITEM_PORT_ID, "item"));
        event.register(buildPortDefinition(CHEM_PORT_ID, "chem"));
        event.register(buildPortDefinition(FLUID_PORT_ID, "fluid"));
        event.register(buildPortDefinition(ENERGY_PORT_ID, "energy"));
        // 2) 三种输出接口（无 GUI：把主控卸货区接到结构侧面）
        event.register(buildPortDefinition(ITEM_OUT_PORT_ID, "item_out"));
        event.register(buildPortDefinition(CHEM_OUT_PORT_ID, "chem_out"));
        event.register(buildPortDefinition(FLUID_OUT_PORT_ID, "fluid_out"));
        // 3) 船坞仓库（进货仓 part，固定在主控正右一格、必装）
        event.register(buildWarehouseDefinition());
        // 4) 主控多方块 + pattern
        event.register(buildControllerDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(2, 3, 1, 0, 1, 0))));
    }

    /**
     * 可插拔接口 part 通用构造（2026-12-07 用户定稿后的语义）。
     *
     * <p>kind：
     * <ul>
     *   <li>"item" / "fluid" / "chem" —— <b>输入接口</b>：自身没有任何容器，
     *       能力由 {@link DockPortTraits} 代理到「船坞仓库」的进货仓（只进）；无 GUI。</li>
     *   <li>"item_out" / "fluid_out" / "chem_out" —— <b>输出接口</b>：无容器、无 GUI，
     *       能力代理到主控卸货区（只出），让管道能在结构侧面直接抽货。</li>
     *   <li>"energy" —— 独立电源口（MMCR 式），本机就是一个 FE 缓冲，transport 每 tick 抽给主控。</li>
     * </ul>
     * 模型路径由 id 推导：unbound:block/&lt;id 的 path&gt;。
     */
    private static MBDMachineDefinition buildPortDefinition(ResourceLocation id, String kind) {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath("unbound", "block/" + id.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(false)
                .build();

        switch (kind) {
            // ---- 输入接口：货直接落进船坞仓库，接口自身零暂存 ----
            case "item" -> settings.addTraitDefinition(DockPortTraits.item("port_item_in", DockPortTraits.Side.IN));
            case "fluid" -> settings.addTraitDefinition(DockPortTraits.fluid("port_fluid_in", DockPortTraits.Side.IN));
            case "chem" -> settings.addTraitDefinition(DockPortTraits.chem("port_chemical_in", DockPortTraits.Side.IN));
            // ---- 输出接口：从主控卸货区抽，接口自身零暂存 ----
            case "item_out" -> settings.addTraitDefinition(DockPortTraits.item("port_item_out", DockPortTraits.Side.OUT));
            case "fluid_out" -> settings.addTraitDefinition(DockPortTraits.fluid("port_fluid_out", DockPortTraits.Side.OUT));
            case "chem_out" -> settings.addTraitDefinition(DockPortTraits.chem("port_chemical_out", DockPortTraits.Side.OUT));
            // ---- 独立电源口 ----
            case "energy" -> {
                ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
                energy.setName("port_energy");
                energy.setCapacity(PORT_FE_CAPACITY);
                energy.setMaxReceive(PORT_FE_TRANSFER);
                energy.setMaxExtract(PORT_FE_TRANSFER);
                energy.setRecipeHandlerIO(IO.IN);
                energy.getCapabilityIO().setAllIO(IO.IN);
                settings.addTraitDefinition(energy);
            }
            default -> {
            }
        }

        ConfigPartSettings partSettings = ConfigPartSettings.builder()
                .enable(true)
                .canShare(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // [2026-12-07 修致命 BUG] 原来写 NONE：方块不带 facing 属性，
                        // MBDMachine.getFrontFacing() 退化成 UP，BlockPattern 在
                        // RelativeDirection.getActualFacing 里对 UP 调 getCounterClockWise()
                        // 直接抛 IllegalStateException("Unable to get CCW facing of up")，
                        // 每次放置/破坏方块时 MBDMultiblockMachine.onLoad 都会中断 →
                        // 仓库"消失"、方块实体残留"幽灵重现"。只有水平朝向不会触发。
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .partSettings(() -> partSettings)
                .build();
    }

    /**
     * 船坞仓库（进货仓）part 定义。2026-12-07 用户定稿（20:29 修订）：
     * <ul>
     *   <li><b>必装</b>：pattern 里固定在主控正右一格（'W' 位），不放仓库方块 → 结构不成形；
     *       不再允许插到任意 H/I 位；</li>
     *   <li>持有<b>唯一</b>的进货容器：22 格物品 + 4 流体罐 + 4 化学品罐；</li>
     *   <li>22 格即「最多 22 种物品」的上限 —— 塞满时输入口的 insert 返回原样，管道自然背压；</li>
     *   <li>管道只能进（capabilityIO = IN），GUI 里玩家可以进也可以拿回（guiIO = BOTH）。</li>
     * </ul>
     */
    private static MBDMachineDefinition buildWarehouseDefinition() {
        MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(ResourceLocation.fromNamespaceAndPath("unbound", "block/" + WAREHOUSE_ID.getPath()))
                .shape(Shapes.block())
                .lightLevel(0)
                .build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildWarehouseUI())
                .build();
        settings.addTraitDefinition(warehouseItemTrait());
        settings.addTraitDefinition(warehouseFluidTrait());
        settings.addTraitDefinition(warehouseChemTrait());

        ConfigPartSettings partSettings = ConfigPartSettings.builder()
                .enable(true)
                .canShare(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(WAREHOUSE_ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // [2026-12-07 修致命 BUG] 原来写 NONE：方块不带 facing 属性，
                        // MBDMachine.getFrontFacing() 退化成 UP，BlockPattern 在
                        // RelativeDirection.getActualFacing 里对 UP 调 getCounterClockWise()
                        // 直接抛 IllegalStateException("Unable to get CCW facing of up")，
                        // 每次放置/破坏方块时 MBDMultiblockMachine.onLoad 都会中断 →
                        // 仓库"消失"、方块实体残留"幽灵重现"。只有水平朝向不会触发。
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .partSettings(() -> partSettings)
                .build();
    }

    /** 进货仓物品：22 格（= 22 种上限）。 */
    private static ItemSlotCapabilityTraitDefinition warehouseItemTrait() {
        ItemSlotCapabilityTraitDefinition item = new ItemSlotCapabilityTraitDefinition();
        item.setName(DockPortPool.WAREHOUSE_ITEM);
        item.setSlotSize(WH_ITEM_N);
        item.setRecipeHandlerIO(IO.IN);
        item.setGuiIO(IO.BOTH);
        item.getCapabilityIO().setAllIO(IO.IN);
        return item;
    }

    /** 进货仓流体：4 罐（= 4 种上限），每罐 300 B（与单趟运输上限对齐）。 */
    private static FluidTankCapabilityTraitDefinition warehouseFluidTrait() {
        FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName(DockPortPool.WAREHOUSE_FLUID);
        fluid.setTankSize(WH_TANKS);
        fluid.setCapacity(TANK_CAPACITY);
        fluid.setRecipeHandlerIO(IO.IN);
        fluid.setGuiIO(IO.BOTH);
        fluid.getCapabilityIO().setAllIO(IO.IN);
        return fluid;
    }

    /** 进货仓化学品：4 罐（= 4 种上限）。 */
    private static ChemicalTankCapabilityTraitDefinition warehouseChemTrait() {
        ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
        chem.setName(DockPortPool.WAREHOUSE_CHEM);
        chem.setTankSize(WH_TANKS);
        chem.setCapacity(CHEM_CAPACITY);
        chem.setRecipeHandlerIO(IO.IN);
        chem.setGuiIO(IO.BOTH);
        chem.getCapabilityIO().setAllIO(IO.IN);
        return chem;
    }

    /**
     * 船坞仓库界面（288x224）：进货仓 22 格物品 + 4 流体 + 4 化学品 + 完整玩家背包。
     *
     * <p>布局常量与 {@code tmp_tex/dock_gui/gen_warehouse_gui.py} 1:1 对应，改一边必须同步另一边。
     * 动态文字（种类 / 是否满）在 {@code DockWarehouseUiBinding} 里挂。
     */
    private static UITemplate buildWarehouseUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(WH_W).height(WH_H));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(WAREHOUSE_PANEL)));

        Label title = label("gui.unbound.drone_dock.warehouse_title", 0xFF303030);
        absolute(title, 8.0F, 4.0F, 220.0F, 10.0F);
        root.addChild(title);

        Label itemLabel = label("gui.unbound.drone_dock.warehouse_items", 0xFF404040);
        absolute(itemLabel, 8.0F, 15.0F, 272.0F, 9.0F);
        root.addChild(itemLabel);

        for (int i = 0; i < WH_ITEM_N; i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("ui:" + DockPortPool.WAREHOUSE_ITEM + "_" + i);
            vanillaSlot(slot);
            absolute(slot, 8.0F + (i % WH_COLS) * 18.0F, 25.0F + (i / WH_COLS) * 18.0F, 18.0F, 18.0F);
            root.addChild(slot);
        }

        Label tankLabel = label("gui.unbound.drone_dock.warehouse_tanks", 0xFF404040);
        absolute(tankLabel, 8.0F, 65.0F, 272.0F, 9.0F);
        root.addChild(tankLabel);

        for (int i = 0; i < WH_TANKS * 2; i++) {
            final float x = 8.0F + i * 24.0F + (i >= WH_TANKS ? 3.0F : 0.0F);
            root.addChild(rect(x, 76.0F, 22.0F, 30.0F, TROUGH_OUTLINE));
            root.addChild(rect(x + 1.0F, 77.0F, 20.0F, 28.0F, TROUGH_RING));
            if (i < WH_TANKS) {
                FluidSlot fluidSlot = new FluidSlot();
                fluidSlot.setId("ui:" + DockPortPool.WAREHOUSE_FLUID + "_" + i);
                fluidSlot.slotStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
                fluidSlot.amountLabel.setDisplay(false);
                absolute(fluidSlot, x, 76.0F, 22.0F, 30.0F);
                root.addChild(fluidSlot);
            } else {
                ChemicalSlot chemSlot = new ChemicalSlot();
                chemSlot.setId("ui:" + DockPortPool.WAREHOUSE_CHEM + "_" + (i - WH_TANKS));
                chemSlot.setFillDirection(FillDirection.DOWN_TO_UP);
                chemSlot.amountLabel.setDisplay(false);
                absolute(chemSlot, x, 76.0F, 22.0F, 30.0F);
                root.addChild(chemSlot);
            }
        }
        // 流体 / 化学品之间的竖直分隔线
        root.addChild(rect(8.0F + WH_TANKS * 24.0F + 1.0F, 76.0F, 1.0F, 30.0F, 0xFF969696));

        Label status = dynLabel(DockWarehouseUiBinding.STATUS_ID);
        absolute(status, 8.0F, 111.0F, 272.0F, 9.0F);
        root.addChild(status);

        Label hint = dynLabel(DockWarehouseUiBinding.HINT_ID);
        hint.textStyle(style -> style.fontSize(8.0F).textColor(0xFF808080)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        absolute(hint, 8.0F, 121.0F, 272.0F, 9.0F);
        root.addChild(hint);

        // 完整玩家背包（3 行 + 快捷栏）：进货要能直接从背包塞
        InventorySlots inventory = new InventorySlots();
        inventory.apply(DroneDockMachine::vanillaSlot);
        absolute(inventory, 63.0F, 136.0F, 162.0F, 77.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /** 主控多方块定义：12 层 pattern + 结构容错 + 聚合 IO。 */
    private static MultiblockMachineDefinition buildControllerDefinition() {
        MachineState.Builder<? extends MachineState> rootBuilder = MachineState.baseBuilder();
        rootBuilder.modelRenderer(MODEL_IDLE);
        rootBuilder.shape(Shapes.block());
        rootBuilder.lightLevel(0);
        MachineState rootState = rootBuilder.build();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildUI())
                .build();
        // 主控自身持有「卸货产物」与「无人机槽」：圆台上的接口 part 只是对外搬运的口子，
        // 卸下来的货落在主控这 22 格 / 4 流体 / 4 化学品里（MMCR 式：主控有自己的容器）。
        settings.addTraitDefinition(droneSlotTrait());
        settings.addTraitDefinition(linkSlotTrait());
        settings.addTraitDefinition(dimCardSlotTrait());
        settings.addTraitDefinition(itemOutputTrait());
        settings.addTraitDefinition(fluidOutputTrait());
        settings.addTraitDefinition(chemOutputTrait());
        settings.addTraitDefinition(energyTrait());

        ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                .consumeInputsAfterWorking(false)
                // 2026-12-07 用户定稿：放入无人机不自动开始，必须玩家点「启动」。
                // 默认关掉整条 recipe logic，按钮按下时把 machine.getRecipeLogicEnabled() 打开。
                .enable(false)
                .build();

        // 注意：链式调用父类方法后静态类型会退化成 MBDMachineDefinition.Builder，
        // 其 build() 返回父类；必须用子类类型的局部变量接住 builder 再 build()。
        MultiblockMachineDefinition.Builder builder = MultiblockMachineDefinition.builder();
        builder.id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // [2026-12-07 修致命 BUG] ALL 允许玩家朝上/下放置 → facing=UP →
                        // 同样触发 "Unable to get CCW facing of up"。主控只允许水平朝向。
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        // 物品栏 TIPS：结构限制 / 仓库容量 / 维度卡规则（与 Jade 提示同一套口径）
                        .itemTooltips(java.util.List.of(
                                Component.translatable("tooltip.unbound.drone_dock.line1")
                                        .withStyle(net.minecraft.ChatFormatting.GRAY),
                                Component.translatable("tooltip.unbound.drone_dock.line2")
                                        .withStyle(net.minecraft.ChatFormatting.GRAY),
                                Component.translatable("tooltip.unbound.drone_dock.line3")
                                        .withStyle(net.minecraft.ChatFormatting.GRAY),
                                Component.translatable("tooltip.unbound.drone_dock.line4")
                                        .withStyle(net.minecraft.ChatFormatting.DARK_GRAY)))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic);
        MultiblockMachineDefinition def = builder.build();

        // pattern 必须在 build() 之后设置；getPattern() 无 null 检查，漏设会崩。
        def.blockPatternFactory(DroneDockMachine::buildPattern);
        // ⚠ shapeInfoFactory 绝不能返回 null：
        //   1) JEI 多方块页 MultiblockInfoCategory 会自动遍历所有 MultiblockMachineDefinition，
        //      PatternPreview 构造里 Arrays.stream(shapeInfoFactory().apply(def)) 遇 null 直接 NPE
        //      （本次日志已坐实：MultiblockInfoCategory:70 → PatternPreview.<init>:97）。
        //   2) 世界内 shift+右键 的幽灵结构预览 MultiblockInWorldPreviewRenderer.showPreview
        //      同样在 shapeInfos != null && length != 0 时就静默 return，等于没有结构检测。
        // 这里直接用 pattern.getPreview(每层重复1次) 生成真实预览（含 ControllerBlockInfo 定位主控）。
        def.shapeInfoFactory(DroneDockMachine::buildShapeInfos);
        return def;
    }

    /**
     * 从 pattern 生成 JEI / 幽灵预览用的结构快照。
     *
     * <p>12 层每个 aisle() 都是 aisleRepeatable(1,1)，所以每个 repetition 都是 1。
     * getPreview() 会把 controller 谓词编译成 ControllerBlockInfo，幽灵预览据此定位主控方块。
     */
    private static MultiblockShapeInfo[] buildShapeInfos(MultiblockMachineDefinition def) {
        BlockPattern pattern = buildPattern(null);
        int[] repetition = new int[]{1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1};
        return new MultiblockShapeInfo[]{new MultiblockShapeInfo(pattern.getPreview(repetition))};
    }

    /** 12 层结构 pattern。方向 start(LEFT, FRONT, UP)。 */
    private static BlockPattern buildPattern(com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine machine) {
        // ---- 运行时解析方块（绝不能放 static final，见字段区注释）----
        Block hullBlock = block(RL_HULL);
        Block foundationBlock = block(RL_FOUNDATION);
        Block batteryBlock = block(RL_BATTERY);
        Block pusherBlock = block(RL_PUSHER);
        Block portBlock = block(RL_PORT);
        Block railBlock = block(RL_RAIL);
        Block supportBlock = block(RL_FRAME);
        Block itemPortBlock = BuiltInRegistries.BLOCK.get(ITEM_PORT_ID);
        Block chemPortBlock = BuiltInRegistries.BLOCK.get(CHEM_PORT_ID);
        Block fluidPortBlock = BuiltInRegistries.BLOCK.get(FLUID_PORT_ID);
        Block energyPortBlock = BuiltInRegistries.BLOCK.get(ENERGY_PORT_ID);
        Block warehouseBlock = BuiltInRegistries.BLOCK.get(WAREHOUSE_ID);
        Block itemOutPortBlock = BuiltInRegistries.BLOCK.get(ITEM_OUT_PORT_ID);
        Block chemOutPortBlock = BuiltInRegistries.BLOCK.get(CHEM_OUT_PORT_ID);
        Block fluidOutPortBlock = BuiltInRegistries.BLOCK.get(FLUID_OUT_PORT_ID);
        Block controllerBlock = BuiltInRegistries.BLOCK.get(ID);

        // 机身/接口位：机身方块 或 可插拔 part（MMCR 式任意替换）。
        // ⚠ 合并谓词绝不能设限 —— H/I 位合计 80 个位置，把上限压到 80 以下会让
        //   PatternPredicate.testGlobal() 在 count>max 时直接 return false，结构永远不成形。
        //   所以只对「单独拆出来的能量口谓词」设限：它只匹配能量口，且 or() 后进 limited 列表，
        //   globalCount 按该 PatternPredicate 实例独立累加 —— 第 5 个能量口处直接不匹配 → 结构不成形。
        // H/I 位 = 机身 或 输入/输出接口（仓库不在此列：它被固定在主控右边那一格 W）
        TraceabilityPredicate hullOrIO = Predicates.blocks(
                        hullBlock,
                        itemPortBlock, chemPortBlock, fluidPortBlock,
                        itemOutPortBlock, chemOutPortBlock, fluidOutPortBlock)
                // 能量接口：全结构最多 4 个（第 5 个位置直接不匹配 → 结构不成形）
                // 第二参数 = JEI 结构预览里放几个：0 → 预览不填能量口，回落显示机身
                .or(Predicates.blocks(energyPortBlock).setMaxGlobalLimited(4, 0));
        // 船坞仓库：固定主控正右一格，只有一个位置，缺它结构不成形（必装）
        TraceabilityPredicate warehouse = Predicates.blocks(warehouseBlock);
        TraceabilityPredicate foundation = Predicates.blocks(foundationBlock);
        TraceabilityPredicate battery = Predicates.blocks(batteryBlock);
        TraceabilityPredicate pusher = Predicates.blocks(pusherBlock);
        TraceabilityPredicate port = Predicates.blocks(portBlock);
        TraceabilityPredicate rail = Predicates.blocks(railBlock);
        TraceabilityPredicate support = Predicates.blocks(supportBlock);

        return FactoryBlockPattern
                .start(RelativeDirection.LEFT, RelativeDirection.FRONT, RelativeDirection.UP)
                // ===== L0 地基 =====
                .aisle("FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF")
                // ===== L1 地基+四角钢架 =====
                .aisle("SFFFFFFS","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","FFFFFFFF","SFFFFFFS")
                // ===== L2 圆台底+4电池+主控+右侧仓库（W 位）+接口位 =====
                .aisle("S.HIIH.S",".HHHHHH.","HBHHHHBH","IHHHHHHI","HHHHHHHH","HBHHHHBH",".HHHHHH.","S.ICWI.S")
                // ===== L3 圆台中6x5 =====
                .aisle("........",".SHIIHS.",".HHHHHH.",".IHHHHI.",".IHHHHI.",".HHHHHH.",".SHIIHS.","........")
                // ===== L4 圆台顶4x4 =====
                .aisle("........",".S....S.","...HH...","..HHHH..","..HHHH..","...HH...",".S....S.","........")
                // ===== L5 孤立2x2对接口 =====
                .aisle("........","........","..S..S..","...PP...","...PP...","..S..S..","........","........")
                // ===== L6 底推送2x2 =====
                .aisle("........","........","..S..S..","...UU...","...UU...","..S..S..","........","........")
                // ===== L7 滑轨2x2+外围钢架环 =====
                .aisle("........","........","..SSSS..","..SRRS..","..SRRS..","..SSSS..","........","........")
                // ===== L8 滑轨 =====
                .aisle("........","........","........","...RR...","...RR...","........","........","........")
                // ===== L9 滑轨 =====
                .aisle("........","........","........","...RR...","...RR...","........","........","........")
                // ===== L10 滑轨 =====
                .aisle("........","........","........","...RR...","...RR...","........","........","........")
                // ===== L11 顶推送2x2 =====
                .aisle("........","........","........","...UU...","...UU...","........","........","........")
                .where('C', Predicates.controller(Predicates.blocks(controllerBlock)))
                .where('F', foundation)
                .where('H', hullOrIO)
                .where('I', hullOrIO)
                .where('W', warehouse)
                .where('B', battery)
                .where('P', port)
                .where('U', pusher)
                .where('R', rail)
                .where('S', support)
                .where('.', Predicates.air())
                .build();
    }

    // ---------------- 主控自备 capability traits ----------------

    /** 无人机槽：1 格。玩家手动放入/取出，漏斗/管道也能塞（是不是无人机由按钮逻辑把关）。 */
    private static ItemSlotCapabilityTraitDefinition droneSlotTrait() {
        ItemSlotCapabilityTraitDefinition drone = new ItemSlotCapabilityTraitDefinition();
        drone.setName("item_drone");
        drone.setSlotSize(1);
        drone.setRecipeHandlerIO(IO.BOTH);
        drone.setGuiIO(IO.BOTH);
        drone.getCapabilityIO().setAllIO(IO.BOTH);
        return drone;
    }

    /** 链路槽：1 格，只放「货运地址卡」。配对数据存在卡上，机器侧零存储。 */
    private static ItemSlotCapabilityTraitDefinition linkSlotTrait() {
        ItemSlotCapabilityTraitDefinition link = new ItemSlotCapabilityTraitDefinition();
        link.setName(FreightAddressCardItem.LINK_TRAIT);
        link.setSlotSize(1);
        link.setRecipeHandlerIO(IO.BOTH);
        link.setGuiIO(IO.BOTH);
        link.getCapabilityIO().setAllIO(IO.BOTH);
        return link;
    }

    /** 维度卡槽：1 格，只收维度卡；纯玩家手动（管道与配方都不碰）。 */
    private static ItemSlotCapabilityTraitDefinition dimCardSlotTrait() {
        ItemSlotCapabilityTraitDefinition dim = new ItemSlotCapabilityTraitDefinition();
        dim.setName(DIM_CARD_TRAIT);
        dim.setSlotSize(1);
        dim.setRecipeHandlerIO(IO.NONE);
        dim.setGuiIO(IO.BOTH);
        dim.getCapabilityIO().setAllIO(IO.NONE);
        return dim;
    }

    /** 主控维度卡槽里的物品（没有槽/槽空 → {@link ItemStack#EMPTY}）。 */
    public static ItemStack dimCardStack(MBDMachine machine) {
        if (machine == null) {
            return ItemStack.EMPTY;
        }
        final var trait = machine.getTraitByName(
                com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait.class, DIM_CARD_TRAIT);
        if (trait == null) {
            return ItemStack.EMPTY;
        }
        final var handler = trait.getCapContent(IO.BOTH);
        return handler == null ? ItemStack.EMPTY : handler.getStackInSlot(0);
    }

    /** 22 个卸货输出格：配方只写，GUI 只能取，管道/漏斗可抽。 */
    private static ItemSlotCapabilityTraitDefinition itemOutputTrait() {
        ItemSlotCapabilityTraitDefinition out = new ItemSlotCapabilityTraitDefinition();
        out.setName("item_output");
        out.setSlotSize(OUT_SLOTS);
        out.setRecipeHandlerIO(IO.OUT);
        out.setGuiIO(IO.OUT);
        out.getCapabilityIO().setAllIO(IO.OUT);
        return out;
    }

    /** 4 个卸货输出流体罐。 */
    private static FluidTankCapabilityTraitDefinition fluidOutputTrait() {
        FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName("fluid_output");
        fluid.setTankSize(TANKS_EACH);
        fluid.setCapacity(TANK_CAPACITY);
        fluid.setRecipeHandlerIO(IO.OUT);
        fluid.setGuiIO(IO.OUT);
        fluid.getCapabilityIO().setAllIO(IO.OUT);
        return fluid;
    }

    /** 4 个卸货输出化学品罐（MEK）。 */
    private static ChemicalTankCapabilityTraitDefinition chemOutputTrait() {
        ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
        chem.setName("chemical_output");
        chem.setTankSize(TANKS_EACH);
        chem.setCapacity(CHEM_CAPACITY);
        chem.setRecipeHandlerIO(IO.OUT);
        chem.setGuiIO(IO.OUT);
        chem.getCapabilityIO().setAllIO(IO.OUT);
        return chem;
    }

    /** FE 缓冲：只进不出（无人机电池由船坞充）。 */
    private static ForgeEnergyCapabilityTraitDefinition energyTrait() {
        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName("energy");
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(FE_RECEIVE);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.getCapabilityIO().setAllIO(IO.IN);
        return energy;
    }

    /**
     * 主控界面（288x256）：左侧能量条 + 无人机槽/电量 + 22 个卸货输出物品格 +
     * 4 流体/4 化学品罐 + 玩家背包，右侧控制栏（卸货进度箭头 / 启动·停止 / 召回）。
     *
     * <p>所有动态部分（状态文字、电量、百分比、按钮文案、点击）都在
     * {@link DroneDockUiBinding} 里挂，模板里只放静态元素 —— UITemplate 走 NBT 同步，
     * 塞进模板的 Java 监听器会在反序列化时被丢掉。
     *
     * <p>控件 id 必须与 trait 的 {@code uiId()} 对齐（{@code ui:<traitName>_<index>}），
     * 否则 MBD2 的 {@code initTraitUI} 找不到控件、不会绑定数据。
     */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(W).height(H));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = label("gui.unbound.drone_dock.title", 0xFF303030);
        absolute(title, 8.0F, 4.0F, 200.0F, 10.0F);
        root.addChild(title);

        // ---- 左侧：能量条（自下而上） ----
        root.addChild(rect(7.0F, 19.0F, 12.0F, 130.0F, TROUGH_OUTLINE));
        root.addChild(rect(8.0F, 20.0F, 10.0F, 128.0F, TROUGH_RING));
        ProgressBar energy = new ProgressBar();
        energy.setId("ui:energy");
        energy.progressBarStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
        energy.barContainer(container -> container
                .layout(layout -> layout.paddingAll(2.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energy.barBackground.style(style -> style.backgroundTexture(new ColorRectTexture(TROUGH_FILL)));
        energy.bar.style(style -> style.backgroundTexture(new ColorRectTexture(0xFFC62C2C)));
        energy.label(l -> l.setDisplay(false));
        absolute(energy, 8.0F, 20.0F, 10.0F, 128.0F);
        root.addChild(energy);

        // ---- 无人机槽 + 自带电量条 ----
        Label droneLabel = label("gui.unbound.drone_dock.drone", 0xFF404040);
        absolute(droneLabel, 22.0F, 19.0F, 40.0F, 9.0F);
        root.addChild(droneLabel);

        ItemSlot droneSlot = new ItemSlot();
        droneSlot.setId("ui:item_drone_0");
        vanillaSlot(droneSlot);
        absolute(droneSlot, 22.0F, 30.0F, 18.0F, 18.0F);
        root.addChild(droneSlot);

        Label battLabel = label("gui.unbound.drone_dock.battery", 0xFF404040);
        absolute(battLabel, 50.0F, 19.0F, 40.0F, 9.0F);
        root.addChild(battLabel);

        root.addChild(rect(45.0F, 29.0F, 102.0F, 12.0F, TROUGH_OUTLINE));
        root.addChild(rect(46.0F, 30.0F, 100.0F, 10.0F, TROUGH_RING));
        ProgressBar battery = new ProgressBar();
        battery.setId(DroneDockUiBinding.BATTERY_BAR_ID);
        battery.progressBarStyle(style -> style.fillDirection(FillDirection.LEFT_TO_RIGHT));
        battery.barContainer(container -> container
                .layout(layout -> layout.paddingAll(2.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        battery.barBackground.style(style -> style.backgroundTexture(new ColorRectTexture(TROUGH_FILL)));
        battery.bar.style(style -> style.backgroundTexture(new ColorRectTexture(0xFF3ECFDC)));
        battery.label(l -> l.setDisplay(false));
        absolute(battery, 46.0F, 30.0F, 100.0F, 10.0F);
        root.addChild(battery);

        Label battText = dynLabel(DroneDockUiBinding.BATTERY_TEXT_ID);
        absolute(battText, 46.0F, 42.0F, 110.0F, 9.0F);
        root.addChild(battText);

        // ---- 状态行（右侧留白处；宽度放到 132px，容得下「状态：被 XXXXXX 占用」） ----
        Label status = dynLabel(DroneDockUiBinding.STATUS_ID);
        absolute(status, 152.0F, 30.0F, 132.0F, 9.0F);
        root.addChild(status);

        Label hint = dynLabel(DroneDockUiBinding.HINT_ID);
        hint.textStyle(style -> style.fontSize(8.0F).textColor(0xFF808080)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        absolute(hint, 152.0F, 42.0F, 132.0F, 9.0F);
        root.addChild(hint);

        // ---- 22 个卸货输出物品格（11 x 2） ----
        Label outLabel = label("gui.unbound.drone_dock.output_items", 0xFF404040);
        absolute(outLabel, 22.0F, 61.0F, 160.0F, 9.0F);
        root.addChild(outLabel);

        for (int i = 0; i < OUT_N; i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("ui:item_output_" + i);
            vanillaSlot(slot);
            absolute(slot, 22.0F + (i % OUT_COLS) * 18.0F, 72.0F + (i / OUT_COLS) * 18.0F, 18.0F, 18.0F);
            root.addChild(slot);
        }

        // ---- 4 流体 + 4 化学品罐 ----
        Label tankLabel = label("gui.unbound.drone_dock.output_fluids", 0xFF404040);
        absolute(tankLabel, 22.0F, 111.0F, 200.0F, 9.0F);
        root.addChild(tankLabel);

        for (int i = 0; i < TANKS_EACH * 2; i++) {
            final float x = 22.0F + i * 24.0F + (i >= TANKS_EACH ? 3.0F : 0.0F);
            root.addChild(rect(x, 126.0F, 22.0F, 30.0F, TROUGH_OUTLINE));
            root.addChild(rect(x + 1.0F, 127.0F, 20.0F, 28.0F, TROUGH_RING));
            if (i < TANKS_EACH) {
                FluidSlot fluidSlot = new FluidSlot();
                fluidSlot.setId("ui:fluid_output_" + i);
                fluidSlot.slotStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
                fluidSlot.amountLabel.setDisplay(false);
                absolute(fluidSlot, x, 126.0F, 22.0F, 30.0F);
                root.addChild(fluidSlot);
            } else {
                ChemicalSlot chemSlot = new ChemicalSlot();
                chemSlot.setId("ui:chemical_output_" + (i - TANKS_EACH));
                chemSlot.setFillDirection(FillDirection.DOWN_TO_UP);
                chemSlot.amountLabel.setDisplay(false);
                absolute(chemSlot, x, 126.0F, 22.0F, 30.0F);
                root.addChild(chemSlot);
            }
        }
        // 流体 / 化学品之间的竖直分隔线
        root.addChild(rect(22.0F + TANKS_EACH * 24.0F + 1.0F, 126.0F, 1.0F, 30.0F, 0xFF969696));

        // ---- 右侧控制栏：进度箭头 + 百分比 + 两个按钮 ----
        Label progressLabel = label("gui.unbound.drone_dock.progress", 0xFF404040);
        absolute(progressLabel, 244.0F, 61.0F, 40.0F, 9.0F);
        root.addChild(progressLabel);

        ProgressBar progress = arrowBar(DroneDockUiBinding.PROGRESS_ID);
        absolute(progress, 252.0F, 72.0F, 20.0F, 20.0F);
        root.addChild(progress);

        Label percent = dynLabel(DroneDockUiBinding.PERCENT_ID);
        percent.textStyle(style -> style.fontSize(8.0F).textColor(0xFF606060)
                .textShadow(false).textAlignHorizontal(Horizontal.CENTER));
        absolute(percent, 250.0F, 94.0F, 24.0F, 9.0F);
        root.addChild(percent);

        Button start = button(DroneDockUiBinding.START_BTN_ID, "gui.unbound.drone_dock.start");
        absolute(start, 244.0F, 108.0F, 36.0F, 16.0F);
        root.addChild(start);

        Button recall = button(DroneDockUiBinding.RECALL_BTN_ID, "gui.unbound.drone_dock.recall");
        absolute(recall, 244.0F, 128.0F, 36.0F, 16.0F);
        root.addChild(recall);

        // ---- 链路 / 配对（原来的玩家背包已去掉：货从接口进，界面只显示库存） ----
        Label linkLabel = label("gui.unbound.drone_dock.link", 0xFF404040);
        absolute(linkLabel, 22.0F, 158.0F, 120.0F, 9.0F);
        root.addChild(linkLabel);

        ItemSlot linkSlot = new ItemSlot();
        linkSlot.setId("ui:item_link_0");
        vanillaSlot(linkSlot);
        absolute(linkSlot, 22.0F, 170.0F, 18.0F, 18.0F);
        root.addChild(linkSlot);

        Label selfId = dynLabel(DroneDockUiBinding.SELF_ID_ID);
        absolute(selfId, 46.0F, 169.0F, 170.0F, 9.0F);
        root.addChild(selfId);

        Label peerId = dynLabel(DroneDockUiBinding.PEER_ID_ID);
        absolute(peerId, 46.0F, 180.0F, 170.0F, 9.0F);
        root.addChild(peerId);

        Label linkHint = dynLabel(DroneDockUiBinding.LINK_HINT_ID);
        linkHint.textStyle(style -> style.fontSize(8.0F).textColor(0xFF808080)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        absolute(linkHint, 22.0F, 193.0F, 210.0F, 9.0F);
        root.addChild(linkHint);

        // ---- 维度卡槽（跨维度运输准入；2026-12-07 用户定稿：插在主控里）----
        Label dimCardLabel = label("gui.unbound.drone_dock.dim_card", 0xFF404040);
        absolute(dimCardLabel, 216.0F, 158.0F, 68.0F, 9.0F);
        root.addChild(dimCardLabel);

        ItemSlot dimCardSlot = new ItemSlot();
        dimCardSlot.setId("ui:item_dim_card_0");
        vanillaSlot(dimCardSlot);
        absolute(dimCardSlot, 216.0F, 170.0F, 18.0F, 18.0F);
        root.addChild(dimCardSlot);

        Label dimState = dynLabel(DroneDockUiBinding.DIM_CARD_ID);
        dimState.textStyle(style -> style.fontSize(7.0F).textColor(0xFF808080)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        absolute(dimState, 236.0F, 168.0F, 48.0F, 20.0F);
        root.addChild(dimState);

        // ---- 玩家快捷栏（最底部一行，2026-12-07 用户要求）----
        // 只显示快捷栏：主背包 3 行 setDisplay(false)，否则 27 个空槽会占掉版面。
        // 有了这一行，玩家才能把货运无人机和地址卡从快捷栏拖进上面的槽位。
        InventorySlots hotbar = new InventorySlots();
        hotbar.apply(DroneDockMachine::vanillaSlot);
        for (InventorySlots.Row row : hotbar.rows) {
            row.setDisplay(false);
        }
        absolute(hotbar, 63.0F, 208.0F, 162.0F, 20.0F);
        root.addChild(hotbar);

        return UITemplate.of(root);
    }

    /** 进度箭头：灰箭头打底，白色箭头按进度从左往右揭开（同基础装配机）。 */
    private static ProgressBar arrowBar(String id) {
        ProgressBar bar = new ProgressBar();
        bar.setId(id);
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.progressBarStyle(style -> style.fillDirection(FillDirection.LEFT_TO_RIGHT));
        bar.barBackground.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_EMPTY)));
        bar.label(l -> l.setDisplay(false));
        bar.bar(fillBar -> {
            fillBar.style(style -> style.background(IGuiTexture.EMPTY));
            fillBar.setOverflow(YogaOverflow.HIDDEN);
            fillBar.setOverflowVisible(false);
            UIElement white = new UIElement();
            white.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_FULL)));
            absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        return bar;
    }

    /** 原版皮按钮（36x16，三态贴图来自 gen_dock_gui.py）。 */
    private static Button button(String id, String translationKey) {
        Button button = new Button();
        button.setId(id);
        button.setText(Component.translatable(translationKey));
        button.textStyle(style -> style.fontSize(8.0F).textColor(0xFF3C3C3C)
                .textShadow(false).textAlignHorizontal(Horizontal.CENTER));
        button.buttonStyle(style -> style
                .baseTexture(SpriteTexture.of(BTN_BASE))
                .hoverTexture(SpriteTexture.of(BTN_HOVER))
                .pressedTexture(SpriteTexture.of(BTN_PRESSED)));
        return button;
    }

    /** 静态文字标签（文字取自语言文件）。 */
    private static Label label(String translationKey, int color) {
        Label label = new Label();
        label.setValue(Component.translatable(translationKey));
        label.textStyle(style -> style.fontSize(8.0F).textColor(color)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        return label;
    }

    /** 动态文字标签：模板里留空，文本由 {@link DroneDockUiBinding} 每帧刷新。 */
    private static Label dynLabel(String id) {
        Label label = new Label();
        label.setId(id);
        label.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040)
                .textShadow(false).textAlignHorizontal(Horizontal.LEFT));
        return label;
    }

    /** 统一槽位皮肤：原版槽位贴图。 */
    private static void vanillaSlot(ItemSlot slot) {
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    /** 纯色块（凹槽、分隔线）。 */
    private static UIElement rect(float x, float y, float width, float height, int color) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, width, height);
        return element;
    }

    private static void absolute(UIElement element, float x, float y, float width, float height) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(width).height(height));
    }

    private DroneDockMachine() {
    }
}
