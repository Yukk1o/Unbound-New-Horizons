package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.fluids.FluidStack;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 「基础内燃机」—— <b>MBD2 单方块机器</b>（2026-12-10 用户定稿：机器一律走 MBD2 注册，
 * 否则进不了「UNBOUND-新视野：设备」页）。
 *
 * <p><b>形态</b>：普通方块机器（2026-12-10 改回）。一套 16³ 金属外壳 + overlay 层的
 * 方块模型，配色灰黑；工作时顶面燃烧口切换成帧动画贴图（与格雷科技内燃机同一做法：
 * 状态变体换模型，而不是画 3D 部件）。
 *
 * <p><b>端口（用户 2026-12-10：「流体输入口和电源输出口只能是你设计的方向」）</b>：
 * <table border="1">
 *   <caption>接口只在这一面存在，其它五面完全没有该能力</caption>
 *   <tr><th>能力</th><th>MBD2 相对面</th><th>模型上的位置</th></tr>
 *   <tr><td>燃油进</td><td>{@code LEFT}</td><td>左侧面（铜色进油口 overlay）</td></tr>
 *   <tr><td>电力出</td><td>{@code BACK}</td><td>背面（蓝灰色电力口 overlay）</td></tr>
 * </table>
 * {@code RelativeDirection.LEFT = front.getCounterClockWise()}、
 * {@code BACK = front.getOpposite()}，而渲染器把模型 <b>-X → LEFT、+Z → BACK</b>，
 * 两边是同一套映射 —— 法兰在哪、能力就在哪，不会错位。
 *
 * <p><b>发电</b>：MBD2 配方逻辑，四种流体燃料各一条配方
 * （{@code data/new_horizoncore/recipe/engine_combustion/*.json}），
 * 1000mB 烧 {@code duration} tick、每 tick 出 {@code forge_energy} FE。
 *
 * <p><b>⚠ 配方里的流体必须写「平铺」形式</b>（2026-12-10 踩过的坑）：
 * {@code FluidRecipeCapability} 挂的是 {@code SerializerSizedFluidIngredient}，
 * 它的 codec 是 {@code SizedFluidIngredient.FLAT_CODEC}，所以 {@code fluid}/{@code tag}
 * 要与 {@code amount} <b>同级</b>：
 * <pre>{@code {"content": {"fluid": "unbound:rocket_fuel", "amount": 1000}}}</pre>
 * 如果写成嵌套的 {@code {"ingredient": {...}, "amount": 1000}}，MBD2 <b>不报错</b>，
 * 静默降级成 {@code EmptyFluidIngredient}（= 空原料），而它的
 * {@code test(stack)} 实现是 {@code stack.isEmpty()} —— <b>只匹配空罐</b>。
 * 结果就是：配方照跑、照样出电，但燃料一毫升都不消耗，空机器放下就无限发电。
 * 表照搬大型斯特林机组的流体档（用户 2026-12-10：只用流体，不要物品发电）：
 * <table border="1">
 *   <caption>1000mB 燃料</caption>
 *   <tr><th>燃料</th><th>功率</th><th>时长</th><th>总量</th></tr>
 *   <tr><td>杂酚油 c:creosote</td><td>256 FE/t</td><td>320 t</td><td>81,920 FE</td></tr>
 *   <tr><td>生物柴油 c:biodiesel</td><td>768 FE/t</td><td>1333 t</td><td>1,023,744 FE</td></tr>
 *   <tr><td>高十六烷值 c:high_power_biodiesel</td><td>1024 FE/t</td><td>1111 t</td><td>1,137,664 FE</td></tr>
 *   <tr><td>UNBOUND 火箭燃料</td><td>1536 FE/t</td><td>2667 t</td><td>4,096,512 FE</td></tr>
 * </table>
 *
 * <p><b>界面（用户 2026-12-10）</b>：只放四样东西 —— 流体入槽、工作状态、发电量、流体剩余量。
 * 版面沿用装配机那套 176×166 原版面板，动态文字由 {@link CombustionEngineUiBinding} 绑。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class CombustionEngineMachine {

    /** 机器 / 方块 / 物品 id（MBD2 由它派生方块与物品）。 */
    public static final ResourceLocation ID = rl("basic_combustion_engine");

    /** 配方类型：{@code new_horizoncore:engine_combustion}（JEI 显示为「内燃机燃烧」）。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("engine_combustion");

    /** 燃油输入 trait 名（GUI 控件 id 是 {@code ui:fluid_input_0}）。 */
    public static final String TRAIT_FLUID = "fluid_input";
    /** 电力输出 trait 名。 */
    public static final String TRAIT_ENERGY = "energy";

    /** 油罐容量（mB）：8 桶，正好 8 条 1000mB 配方。 */
    public static final int TANK_CAPACITY = 8_000;
    /** 内部储能（FE）：按最高档 1536 FE/t 缓冲 78 tick，管道抖动不会停机。 */
    public static final int FE_CAPACITY = 120_000;
    /** 对外最大输出（FE/t）= 最高档燃料的功率。 */
    public static final int FE_MAX = 1_536;

    /** 创造页：UNBOUND-新视野：设备（与全包机器同一张）。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    /** 统一机器面板（176×166）。 */
    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/machine_panel.png");
    /** 原版槽位贴图（#373737 上左 / 白 下右 / #8B8B8B 填充）—— 与装配机、固化机同一张。 */
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    /** JEI 配方页背景（176×92），与机器面板同一批九宫格。 */
    private static final ResourceLocation JEI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");

    /** 凹槽配色（与装配机/固化机逐像素一致，也与 MBD2 流体槽同色）。 */
    private static final int TROUGH_OUTLINE = 0xFF0D0D11;
    private static final int TROUGH_RING = 0xFF231C26;
    private static final int TROUGH_FILL = 0xFF2F2A34;

    // ---- 界面几何（176×166） ----
    private static final float SLOT_X = 10.0F;
    private static final float SLOT_Y = 20.0F;
    private static final float SLOT_W = 20.0F;
    private static final float SLOT_H = 54.0F;
    private static final float TEXT_X = 36.0F;
    private static final float TEXT_W = 132.0F;
    private static final float TEXT_H = 10.0F;

    // ---- 燃料标签（与 data/new_horizoncore/recipe/engine_combustion/*.json 一一对应） ----
    public static final TagKey<Fluid> CREOSOTE =
            TagKey.create(Registries.FLUID, ResourceLocation.fromNamespaceAndPath("c", "creosote"));
    public static final TagKey<Fluid> BIODIESEL =
            TagKey.create(Registries.FLUID, ResourceLocation.fromNamespaceAndPath("c", "biodiesel"));
    public static final TagKey<Fluid> HIGH_POWER_BIODIESEL =
            TagKey.create(Registries.FLUID, ResourceLocation.fromNamespaceAndPath("c", "high_power_biodiesel"));

    private CombustionEngineMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    // ── 注册 ─────────────────────────────────────────────────────────────────

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(buildDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 1, 0, 0, 0))));
    }

    // ── 定义 ─────────────────────────────────────────────────────────────────

    public static MBDMachineDefinition buildDefinition() {
        // 外观已改回「方块机器」：MC 方块模型 + 贴图，与格雷科技同一套构图
        // （金属外壳 cube + overlay 层 + overlay 层，工作时顶面燃烧口换帧动画贴图）。
        // base = 停机，working = 燃烧中；两个状态只是模型不同，无自定义渲染代码。
        final MachineState rootState = MachineState.baseBuilder()
                .modelRenderer(rl("block/basic_combustion_engine"))
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", working -> working
                        .modelRenderer(rl("block/basic_combustion_engine_active"))
                        .lightLevel(7))
                .build();

        // 燃油进：只有 LEFT 面有流体能力，配方侧只读输入
        final FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName(TRAIT_FLUID);
        fluid.setTankSize(1);
        fluid.setCapacity(TANK_CAPACITY);
        fluid.setRecipeHandlerIO(IO.IN);
        // 界面上允许把罐里剩的油用桶舀出来：1000mB 一条配方，罐底可能剩几百 mB 烧不掉，
        // 不给舀就永久锁死。注意这不等于「接口」—— 对外的流体能力仍然只有 LEFT 一面。
        fluid.setGuiIO(IO.BOTH);
        fluid.getCapabilityIO().setAllIO(IO.NONE);
        fluid.getCapabilityIO().setLeftIO(IO.IN);

        // 电力出：只有 BACK 面有能量能力；maxReceive 只是留给配方逻辑往里写，
        // 外部因为 capabilityIO = NONE / OUT 而灌不进来
        final ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName(TRAIT_ENERGY);
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(FE_MAX);
        // 关键：maxExtract 是「每次被抽/被推的上限」，不是发电速率上限。
        // 之前写 FE_MAX(1536) → 每 tick 最多只让外面拿走 1536，恰好等于产出，
        // 缓冲一旦积压就再也排不空，Jade 永远显示「输出不足」。
        // 给成整罐容量，让管道/邻居一次能把积压全部带走。
        energy.setMaxExtract(FE_CAPACITY);
        energy.setRecipeHandlerIO(IO.OUT);
        // 界面上不放能量条（用户只要四项），所以关掉 GUI 绑定，免得 MBD2 找不到 ui:energy
        energy.setGuiIO(IO.NONE);
        // 对外能力：六面全关，只开后面 OUT（管子从后侧能抽电）
        energy.getCapabilityIO().setAllIO(IO.NONE);
        energy.getCapabilityIO().setBackIO(IO.OUT);
        // 主动输出：用户 2026-12-10 报「机内有电、实际不输出」。
        // MBD2 默认不推送（ToggleAutoIO.enable = false），只能靠外部管道来抽；
        // 一旦接的是不主动抽的线缆，电就永远堆在缓冲里、堆满后变成「输出受阻」。
        // 这里让机器自己往后侧邻居推 —— 也只推后侧，与模型上的接线盒一致。
        final ToggleAutoIO autoIO = energy.getAutoIO();
        autoIO.setAllIO(IO.NONE);
        autoIO.setBackIO(IO.OUT);
        // interval 默认 20 tick —— 20 tick 才推一次，产出却是每 tick 1536，
        // 推得比产得慢，缓冲必满。改成每 tick 推。
        autoIO.setInterval(1);
        autoIO.setEnable(true);

        final ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildUI())
                .build();
        settings.addTraitDefinition(fluid);
        settings.addTraitDefinition(energy);

        final ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                // 一条 1000mB 配方开始时把油一次抽走，然后烧满 duration —— 与「一桶油烧多久」一致
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // 铁律：只允许水平朝向。ALL/NONE 会让 getFrontFacing 退化到 UP，
                        // RelativeDirection 对 UP 求 CCW 抛异常 → onLoad 中断、方块消失。
                        .rotationState(RotationState.NON_Y_AXIS)
                        // 形状不靠烘焙模型，不能当实心立方体去遮挡邻居，否则透过机体缝隙
                        // 会看到「邻居的贴面被剔掉」的黑洞（旧版方块用的也是 noOcclusion）
                        .canOcclude(false)
                        .destroyTime(5.0F)
                        .explosionResistance(10.0F)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        // 物品是 3D 网格（renderItem 自己画），不是平面图标：
                        // useBlockLight 让 LDLib2 的 ItemRendererMixin 切到 setupFor3DItems()，
                        // 否则会被当成平面物品打光，GUI 里发黑发平；isGui3d 让 JEI/界面按 3D 摆。
                        .useBlockLight(true)
                        .isGui3d(true)
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic)
                .build();
    }

    // ── 机器界面 ─────────────────────────────────────────────────────────────

    /** 176×166：左边一个流体入槽，右边三行字（状态 / 发电量 / 剩余量），底部玩家背包。 */
    private static UITemplate buildUI() {
        final UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(166.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        final Label title = staticLabel("gui.new_horizoncore.basic_combustion_engine.title", 0xFF404040);
        absolute(title, 6.0F, 3.0F, 140.0F, 10.0F);
        root.addChild(title);

        root.addChild(rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 凹槽底 + 流体入槽（MBD2 按 trait 名自动绑 ui:fluid_input_0）
        root.addChild(rect(SLOT_X - 1.0F, SLOT_Y - 1.0F, SLOT_W + 2.0F, SLOT_H + 2.0F, TROUGH_OUTLINE));
        root.addChild(rect(SLOT_X, SLOT_Y, SLOT_W, SLOT_H, TROUGH_RING));
        final FluidSlot fluidSlot = new FluidSlot();
        fluidSlot.setId("ui:" + TRAIT_FLUID + "_0");
        fluidSlot.amountLabel.setDisplay(false);   // 具体 mB 写在右边那行字里，槽里不叠字
        absolute(fluidSlot, SLOT_X, SLOT_Y, SLOT_W, SLOT_H);
        root.addChild(fluidSlot);

        // 三行动态文字（内容由 CombustionEngineUiBinding 每帧刷新）
        root.addChild(dynamicLabel(CombustionEngineUiBinding.STATE_ID, 22.0F));
        root.addChild(dynamicLabel(CombustionEngineUiBinding.RATE_ID, 38.0F));
        root.addChild(dynamicLabel(CombustionEngineUiBinding.TANK_ID, 54.0F));

        // 2026-12-10 用户指出这里有一条多余的灰线（横在「燃料剩余」与「物品栏」之间）→ 去掉

        final Label invLabel = staticLabel("gui.new_horizoncore.basic_combustion_engine.inventory", 0xFF404040);
        absolute(invLabel, 8.0F, 74.0F, 60.0F, 9.0F);
        root.addChild(invLabel);

        final UIElement inventory = new InventorySlots()
                .apply(slot -> slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX))));
        absolute(inventory, 8.0F, 84.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /**
     * JEI 配方页（176×92）：流体输入槽 + 发电量条 + 持续时间。
     *
     * <p>控件 id 是 MBD2 {@code bindCapIOUI} 的固定规则
     * {@code ^@<capName>_<ioName>_<index>$}（capName = fluid / forge_energy，
     * ioName = import / export），MBD2 会把配方内容自动灌进去：
     * 流体槽可点开看用途，能量条 label 写「256FE/t」。
     */
    private static UITemplate buildRecipeUI() {
        final UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(92.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(JEI_PANEL)));

        final FluidSlot fluidSlot = new FluidSlot();
        fluidSlot.setId("@fluid_import_0");
        absolute(fluidSlot, 19.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(fluidSlot);

        // 发电量：只留 label（红框按 2026-12-05 定案一律清成透明）
        final ProgressBar energy = new ProgressBar();
        energy.setId("@forge_energy_export_0");
        energy.progressBarStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
        energy.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energy.barBackground.style(style -> style.background(IGuiTexture.EMPTY));
        energy.bar.style(style -> style.background(IGuiTexture.EMPTY));
        energy.label(label -> label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT)));
        absolute(energy, 46.0F, 8.0F, 80.0F, 12.0F);
        root.addChild(energy);

        // 持续时间（文案由 MBD2 按 recipe.duration 覆盖，这里只占位）
        final Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, 46.0F, 26.0F, 90.0F, 10.0F);
        root.addChild(duration);

        return UITemplate.of(root);
    }

    // ── 燃料表（界面显示用；配方本身在 data/.../engine_combustion/*.json） ────

    /**
     * 查流体燃料的额定功率（FE/t）。查不到返回 0 —— 界面显示「—」。
     *
     * <p>标签优先、ID 兜底（与旧版方块实体的判定完全一致）：
     * 老整合包里标签没铺全也不至于界面全空。
     */
    public static int rateOf(FluidStack stack) {
        if (stack == null || stack.isEmpty()) {
            return 0;
        }
        if (stack.is(CREOSOTE)) {
            return 256;
        }
        if (stack.is(BIODIESEL)) {
            return 768;
        }
        if (stack.is(HIGH_POWER_BIODIESEL)) {
            return 1_024;
        }
        return switch (BuiltInRegistries.FLUID.getKey(stack.getFluid()).toString()) {
            case "immersiveengineering:creosote" -> 256;
            case "immersiveengineering:biodiesel" -> 768;
            case "immersiveengineering:high_power_biodiesel" -> 1_024;
            case "unbound:rocket_fuel" -> 1_536;
            default -> 0;
        };
    }

    // ── 小工具 ───────────────────────────────────────────────────────────────

    private static Label staticLabel(String translationKey, int color) {
        final Label label = new Label();
        label.setValue(net.minecraft.network.chat.Component.translatable(translationKey));
        label.textStyle(style -> style.fontSize(8.0F)
                .textColor(color)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT));
        return label;
    }

    private static Label dynamicLabel(String id, float y) {
        final Label label = new Label();
        label.setId(id);
        label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT));
        absolute(label, TEXT_X, y, TEXT_W, TEXT_H);
        return label;
    }

    private static UIElement rect(float x, float y, float width, float height, int color) {
        final UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, width, height);
        return element;
    }

    private static void absolute(UIElement element, float x, float y, float width, float height) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(width).height(height));
    }
}
