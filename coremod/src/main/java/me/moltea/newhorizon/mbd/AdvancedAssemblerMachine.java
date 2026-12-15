package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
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
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import org.appliedenergistics.yoga.YogaOverflow;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 「高级装配机」—— MBD2 单方块机器（2026-12-06 用户定稿，整体复制自基础装配机）。
 *
 * <p>与基础机的差异：储电量 100000→150000（1.5 倍）、接收速率 2048→5120（2.5 倍）、
 * 独立配方类型 unbound:advanced_assembling（配方 forge_energy 统一 80 FE/t = 基础机 2.5 倍）、
 * 外壳五面改用 kubejs:block/elite_casing_*，正面窗口/动画完全复用基础机。
 *
 * <p>规格：9 个物品输入槽 + 1 个流体输入槽 + 1 个输出槽；FE 与流体任意面均可输入。
 * 机身复用现代化机器外壳材质，正面窗口为「传送带 + 上方机械臂」，
 * 待机/工作两个状态分别使用静态贴图与 mcmeta 帧动画贴图。
 *
 * <p>GUI：原版（vanilla）容器风格 —— #C6C6C6 面板 + 原版槽位；
 * 进度指示是「单个」箭头，灰色为底、白色自左向右填充（与原版熔炉一致）。
 *
 * <p>注册时机：MBD2 在 {@code FMLConstructModEvent} 里 post
 * {@link MBDRegistryEvent.Machine}，本类用 {@code @EventBusSubscriber(Bus.MOD)}
 * 在冻结前把定义塞进 {@code MBDRegistries.MACHINE_DEFINITIONS}，
 * 随后 MBD2 的 {@code RegisterEvent} 会自动完成 block/item/方块实体注册。
 */
@EventBusSubscriber(modid = "new_horizoncore", bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedAssemblerMachine {

    public static final ResourceLocation ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "advanced_assembler");

    /** 配方类型：unbound:advanced_assembling（JEI 会显示为「装配」）。 */
    public static final ResourceLocation RECIPE_TYPE_ID =
            ResourceLocation.fromNamespaceAndPath("unbound", "advanced_assembling");

    private static final ResourceLocation MODEL_IDLE =
            ResourceLocation.fromNamespaceAndPath("unbound", "block/advanced_assembler");
    private static final ResourceLocation MODEL_WORKING =
            ResourceLocation.fromNamespaceAndPath("unbound", "block/advanced_assembler_working");

    /** 创造页：UNBOUND-新视野：设备。 */
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    /** 统一机器面板（176x166，固化机 / JEI 共用同一张，保证风格一致）。 */
    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/machine_panel.png");

    /** JEI 配方页背景（176x92，与机器面板同一批九宫格拉伸，风格一致）。 */
    private static final ResourceLocation JEI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");

    /** 原版槽位贴图（#373737 上左 / 白 下右 / #8B8B8B 填充）——固化机那边画的是同一张。 */
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");

    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    private static final int FE_CAPACITY = 150_000;
    private static final int FE_RECEIVE = 5_120;
    // 2026-12-05：8_000 → 32_000。ltxi:impulse_tech_part 单条要 16_000 mB 氢，
    // 原容量装不下（配方能登记但跑不动）；留一倍余量方便管道预灌与多份连跑。
    private static final int TANK_CAPACITY = 32_000;

    // 2026-12-05：新增 Mekanism 化学品输入（mek_chemical 能力）。
    // 目前用量最大的是石板钢线圈 10mB 锡，8000 足够预灌数百次。
    private static final long CHEM_CAPACITY = 8_000L;

    // ---- 界面几何（与固化机同一套：能量 10 宽 + 4px 间距 + 流体槽 20 宽） ----
    private static final float FE_X = 8.0F;
    private static final float FE_Y = 20.0F;
    private static final float FE_W = 10.0F;
    private static final float FE_H = 54.0F;

    private static final float TANK_X = 22.0F;
    private static final float TANK_Y = 20.0F;
    private static final float TANK_W = 20.0F;
    private static final float TANK_H = 54.0F;

    // 化学品罐：与输出槽并排（右侧 150~170，顶端与流体槽对齐、底沿到背包标签上沿）
    private static final float CHEM_X = 150.0F;
    private static final float CHEM_Y = 20.0F;
    private static final float CHEM_W = 20.0F;
    private static final float CHEM_H = 54.0F;

    private static final float SLOT_X = 46.0F;
    private static final float SLOT_Y = 20.0F;

    private static final float ARROW_X = 106.0F;
    private static final float ARROW_Y = 37.0F;

    private static final float OUT_X = 132.0F;
    private static final float OUT_Y = 38.0F;

    /** 两条竖条的凹槽配色（与固化机手绘 trough() 逐像素一致，也与 MBD2 流体槽同色）。 */
    private static final int TROUGH_OUTLINE = 0xFF0D0D11;
    private static final int TROUGH_RING = 0xFF231C26;
    private static final int TROUGH_FILL = 0xFF2F2A34;

    private AdvancedAssemblerMachine() {
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(buildDefinition());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // 2026-12-05：MBD2 默认配方模板只有一个 "Recipe" 标签 + 进度条 + 持续时间，
        // 所以 JEI 里既看不到材料也不看不到流体/能量。这里给配方类型挂上专用模板：
        // 3x3 物品输入 + 流体槽 + 能量条 + 输出槽 + 持续时间，
        // 控件 id 按 MBD2 的 bindCapIOUI 约定写死为 "@<cap>_<io>_<index>"，
        // 由 MBD2 在 createRecipeUI 时自动把配方内容灌进去（无需自己写 JEI 分类）。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID).setUiTemplate(buildRecipeUI()));
    }

    private static MBDMachineDefinition buildDefinition() {
        MachineState.Builder<? extends MachineState> rootBuilder = MachineState.baseBuilder();
        rootBuilder.modelRenderer(MODEL_IDLE);
        rootBuilder.shape(Shapes.block());
        rootBuilder.lightLevel(0);
        rootBuilder.child("working", working -> working.modelRenderer(MODEL_WORKING));
        MachineState rootState = rootBuilder.build();

        // 9 个物品输入槽：配方处理只读，GUI 只能放不能取
        ItemSlotCapabilityTraitDefinition itemInput = new ItemSlotCapabilityTraitDefinition();
        itemInput.setName("item_input");
        itemInput.setSlotSize(9);
        itemInput.setRecipeHandlerIO(IO.IN);
        itemInput.setGuiIO(IO.IN);
        itemInput.getCapabilityIO().setAllIO(IO.IN);

        // 1 个输出槽：只写，六面均可被管道/漏斗抽出
        ItemSlotCapabilityTraitDefinition itemOutput = new ItemSlotCapabilityTraitDefinition();
        itemOutput.setName("item_output");
        itemOutput.setSlotSize(1);
        itemOutput.setRecipeHandlerIO(IO.OUT);
        itemOutput.setGuiIO(IO.OUT);
        itemOutput.getCapabilityIO().setAllIO(IO.OUT);
        // 2026-12-15：输出槽每 tick 主动外推（修复「输出口不会自动输出」）。
        ToggleAutoIO outAuto = itemOutput.getAutoIO();
        outAuto.setAllIO(IO.OUT);
        outAuto.setInterval(1);
        outAuto.setEnable(true);

        // 1 个流体输入罐：六面均可注入
        FluidTankCapabilityTraitDefinition fluidInput = new FluidTankCapabilityTraitDefinition();
        fluidInput.setName("fluid_input");
        fluidInput.setTankSize(1);
        fluidInput.setCapacity(TANK_CAPACITY);
        fluidInput.setRecipeHandlerIO(IO.IN);
        fluidInput.setGuiIO(IO.IN);
        fluidInput.getCapabilityIO().setAllIO(IO.IN);

        // FE：六面均可输入，不接受抽出
        ForgeEnergyCapabilityTraitDefinition energy = new ForgeEnergyCapabilityTraitDefinition();
        energy.setName("energy");
        energy.setCapacity(FE_CAPACITY);
        energy.setMaxReceive(FE_RECEIVE);
        energy.setMaxExtract(0);
        energy.setRecipeHandlerIO(IO.IN);
        energy.getCapabilityIO().setAllIO(IO.IN);

        // 1 个 Mekanism 化学品输入罐（2026-12-05）：六面均可注入，按 mek_chemical 能力参与配方
        ChemicalTankCapabilityTraitDefinition chemicalInput = new ChemicalTankCapabilityTraitDefinition();
        chemicalInput.setName("chemical_input");
        chemicalInput.setTankSize(1);
        chemicalInput.setCapacity(CHEM_CAPACITY);
        chemicalInput.setRecipeHandlerIO(IO.IN);
        chemicalInput.setGuiIO(IO.IN);
        chemicalInput.getCapabilityIO().setAllIO(IO.IN);

        final UITemplate ui = buildUI();

        final ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .uiTemplate(ui)
                .build();
        settings.addTraitDefinition(itemInput);
        settings.addTraitDefinition(itemOutput);
        settings.addTraitDefinition(fluidInput);
        settings.addTraitDefinition(chemicalInput);
        settings.addTraitDefinition(energy);

        final ConfigRecipeLogicSettings recipeLogic = ConfigRecipeLogicSettings.builder()
                .recipeType(RECIPE_TYPE_ID)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(rootState)
                .blockProperties(ConfigBlockProperties.builder()
                        // [2026-12-07 修致命 BUG] ALL 允许朝上/下放置 → facing=UP →
                        // RelativeDirection.getActualFacing 对 UP 调 getCounterClockWise 抛
                        // IllegalStateException，onLoad 中断 → 方块实体残留。只允许水平朝向。
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(recipeLogic)
                .build();
    }

    /**
     * 原版风格 176x166 界面：左侧「能量条 + 4px 间距 + 流体槽」并排、3x3 输入、
     * 单个进度箭头、输出槽、箭头下方进度百分比、底部玩家背包（与固化机同一套外观）。
     * 元素 id 必须与 trait 的 {@code uiId()} 对齐，
     * 否则 MBD2 的 {@code initTraitUI} 找不到控件、不会绑定数据。
     */
    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(166.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        // 标题 + 原版分隔线
        Label title = label("gui.unbound.advanced_assembler.title", 0xFF404040);
        absolute(title, 6.0F, 3.0F, 120.0F, 10.0F);
        root.addChild(title);

        root.addChild(rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 左侧两条并排（与固化机同一套几何）：能量条 10 宽 → 4px 间距 → 流体槽 20 宽
        // 直角凹槽先铺两层底色，能量条 ProgressBar 再压在上面（barContainer padding 2，露出 2px 边框）
        root.addChild(rect(FE_X, FE_Y, FE_W, FE_H, TROUGH_OUTLINE));
        root.addChild(rect(FE_X + 1.0F, FE_Y + 1.0F, FE_W - 2.0F, FE_H - 2.0F, TROUGH_RING));

        FluidSlot fluidSlot = new FluidSlot();
        fluidSlot.setId("ui:fluid_input_0");
        absolute(fluidSlot, TANK_X, TANK_Y, TANK_W, TANK_H);
        root.addChild(fluidSlot);

        // 3x3 输入（原版槽位，间距 18）
        for (int i = 0; i < 9; i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("ui:item_input_" + i);
            vanillaSlot(slot);
            absolute(slot, SLOT_X + (i % 3) * 18.0F, SLOT_Y + (i / 3) * 18.0F, 18.0F, 18.0F);
            root.addChild(slot);
        }

        // 单个进度箭头：灰底 + 白色自左向右揭开
        ProgressBar progress = arrowBar("ui:progress_bar");
        absolute(progress, ARROW_X, ARROW_Y, 20.0F, 20.0F);
        root.addChild(progress);

        // 箭头下方的进度百分比：模板里只放一个静态 Label，真正的刷新在
        // BasicAssemblerUiBinding 里做（UITemplate 走 NBT 同步，Lambda 监听器会被丢掉）
        Label percentLabel = label("gui.unbound.advanced_assembler.progress", 0xFF606060, Horizontal.CENTER);
        percentLabel.setId(BasicAssemblerUiBinding.PERCENT_ID);
        absolute(percentLabel, ARROW_X - 2.0F, ARROW_Y + 21.0F, 24.0F, 9.0F);
        root.addChild(percentLabel);

        // 输出槽
        ItemSlot outputSlot = new ItemSlot();
        outputSlot.setId("ui:item_output_0");
        vanillaSlot(outputSlot);
        absolute(outputSlot, OUT_X, OUT_Y, 18.0F, 18.0F);
        root.addChild(outputSlot);
        Label outLabel = label("gui.unbound.advanced_assembler.output", 0xFF404040);
        absolute(outLabel, OUT_X - 2.0F, 58.0F, 20.0F, 9.0F);
        root.addChild(outLabel);

        // 化学品罐（右侧，与输出槽并排）：Mekanism 化学品输入。
        // 与流体槽一样不放数值文字，靠悬停看具体 mB（2026-12-05 用户定案）。
        ChemicalSlot chemicalSlot = new ChemicalSlot();
        chemicalSlot.setId("ui:chemical_input_0");
        chemicalSlot.setFillDirection(FillDirection.DOWN_TO_UP);
        chemicalSlot.amountLabel.setDisplay(false);
        absolute(chemicalSlot, CHEM_X, CHEM_Y, CHEM_W, CHEM_H);
        root.addChild(chemicalSlot);

        // 能量条（自下向上填充，直角凹槽 + 纯红填充，与流体槽并排、上下沿完全对齐）
        ProgressBar energyBar = new ProgressBar();
        energyBar.setId("ui:energy");
        energyBar.progressBarStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
        energyBar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(2.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energyBar.barBackground.style(style -> style.backgroundTexture(new ColorRectTexture(TROUGH_FILL)));
        energyBar.bar.style(style -> style.backgroundTexture(new ColorRectTexture(0xFFC62C2C)));
        energyBar.label(label -> label.setDisplay(false));
        absolute(energyBar, FE_X, FE_Y, FE_W, FE_H);
        root.addChild(energyBar);

        // 能量条 hover 描边：外扩 1px 的 4 条白线（与固化机 outline() 逐像素一致）。
        // 模板里只放静态元素，显隐由 BasicAssemblerUiBinding 按 isSelfOrChildHover() 同步
        // （和百分比一样：Lambda 监听器写进模板会被 NBT 序列化丢掉）。
        final float hx = FE_X - 1.0F;
        final float hy = FE_Y - 1.0F;
        final float hw = FE_W + 2.0F;
        final float hh = FE_H + 2.0F;
        UIElement[] outlines = {
                rect(hx, hy, hw, 1.0F, 0xFFFFFFFF),
                rect(hx, hy + hh - 1.0F, hw, 1.0F, 0xFFFFFFFF),
                rect(hx, hy, 1.0F, hh, 0xFFFFFFFF),
                rect(hx + hw - 1.0F, hy, 1.0F, hh, 0xFFFFFFFF)
        };
        for (UIElement line : outlines) {
            line.setId(BasicAssemblerUiBinding.ENERGY_HOVER_ID);
            line.setDisplay(false);
            line.style(style -> style.zIndex(20));
            root.addChild(line);
        }

        // 背包：行位置与固化机完全一致（84/102/120 + 142）
        Label invLabel = label("gui.unbound.advanced_assembler.inventory", 0xFF404040);
        absolute(invLabel, 8.0F, 74.0F, 60.0F, 9.0F);
        root.addChild(invLabel);

        InventorySlots inventory = new InventorySlots();
        inventory.apply(AdvancedAssemblerMachine::vanillaSlot);
        absolute(inventory, 8.0F, 84.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /**
     * JEI 配方页（176x92）：3x3 物品输入 + 流体槽 + 能量条 + 输出槽 + 持续时间。
     *
     * <p>控件 id 是 MBD2 {@code MBDRecipeType.bindCapIOUI} 写死的规则：
     * {@code ^@<capName>_<ioName>_<index>$}，其中 capName = item / fluid / forge_energy，
     * ioName = import（输入）/ export（输出）。命中后 MBD2 会按配方内容绑定：
     * <ul>
     *   <li>item / fluid → 往 ItemSlot / FluidSlot 塞物品或流体，并注册 JEI 槽位（可点击查看用途）；</li>
     *   <li>forge_energy → 往 ProgressBar 的 label 写 "80FE/t"（perTick 时带 /t）。</li>
     * </ul>
     * {@code @duration} 由 {@code bindXEIRecipeUI} 自动填「持续时间」文案，
     * {@code @progress_bar} 会被做成来回扫动的箭头并附带同一句持续时间 tooltip。
     */
    private static UITemplate buildRecipeUI() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(92.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(JEI_PANEL)));

        // 3x3 物品输入（与机器 GUI 同一套原版槽位皮肤）
        for (int i = 0; i < 9; i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("@item_import_" + i);
            vanillaSlot(slot);
            absolute(slot, 19.0F + (i % 3) * 18.0F, 8.0F + (i / 3) * 18.0F, 18.0F, 18.0F);
            root.addChild(slot);
        }

        // 流体输入槽（与机器左侧液罐同一尺寸，JEI 里悬停可看具体 mB）
        FluidSlot fluidSlot = new FluidSlot();
        fluidSlot.setId("@fluid_import_0");
        absolute(fluidSlot, 77.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(fluidSlot);

        // 化学品输入槽（2026-12-05 新增）：mek_chemical 能力，悬停可看具体 mB
        ChemicalSlot chemicalSlot = new ChemicalSlot();
        chemicalSlot.setId("@mek_chemical_import_0");
        chemicalSlot.setFillDirection(FillDirection.DOWN_TO_UP);
        chemicalSlot.amountLabel.setDisplay(false);
        absolute(chemicalSlot, 101.0F, 8.0F, 20.0F, 54.0F);
        root.addChild(chemicalSlot);

        // 进度箭头：灰底 + 白色自左向右揭开（MBD2 自动给 @progress_bar 绑 0→1 的动画与 tooltip）
        ProgressBar progress = arrowBar("@progress_bar");
        absolute(progress, 127.0F, 25.0F, 20.0F, 20.0F);
        root.addChild(progress);

        // 输出槽
        ItemSlot outputSlot = new ItemSlot();
        outputSlot.setId("@item_export_0");
        vanillaSlot(outputSlot);
        absolute(outputSlot, 151.0F, 26.0F, 18.0F, 18.0F);
        root.addChild(outputSlot);

        // 耗能：只要一行文字 "32FE/t"（红色框太丑，2026-12-05 用户定案）
        //   能力绑定只认 ProgressBar（bindXEIWidget 里 instanceof ProgressBar 才写 label），
        //   所以仍用 ProgressBar，但底框与填充全部清成透明，只剩它的 label。
        ProgressBar energyBar = new ProgressBar();
        energyBar.setId("@forge_energy_import_0");
        energyBar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        energyBar.barBackground.style(style -> style.background(IGuiTexture.EMPTY));
        energyBar.bar.style(style -> style.background(IGuiTexture.EMPTY));
        energyBar.label(label -> label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.LEFT)));
        absolute(energyBar, 19.0F, 68.0F, 60.0F, 12.0F);
        root.addChild(energyBar);

        // 持续时间（文案由 MBD2 按 recipe.duration 覆盖，这里只占位）
        Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, 85.0F, 69.0F, 72.0F, 10.0F);
        root.addChild(duration);

        return UITemplate.of(root);
    }

    /**
     * 进度箭头（机器 GUI 与 JEI 共用）：灰箭头打底，白色箭头按进度「从左往右揭开」。
     *
     * <p>⚠ 不能用 {@code bar} 直接贴白箭头贴图 —— LDLib2 的 ProgressBar 是把 {@code bar}
     * 的宽度按进度收窄，贴图会被**整张压扁**（进度 10% 时白箭头变成一条 2px 细线），
     * 看着就不像「慢慢变白」。这里改成：{@code bar} 背景清空 + 关掉 overflow 可见性，
     * 里面放一张**固定 20x20** 的白箭头，靠父元素的 scissor 裁掉超出部分，
     * 于是白箭头是被「揭开」而不是被压缩。
     */
    private static ProgressBar arrowBar(String id) {
        ProgressBar bar = new ProgressBar();
        bar.setId(id);
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.progressBarStyle(style -> style.fillDirection(FillDirection.LEFT_TO_RIGHT));
        bar.barBackground.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_EMPTY)));
        bar.label(label -> label.setDisplay(false));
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

    /** 原版风格的深灰小字标签（文字取自语言文件，默认中文）。 */
    private static Label label(String translationKey, int color) {
        return label(translationKey, color, Horizontal.LEFT);
    }

    /** 同上，可指定水平对齐（进度百分比居中在箭头下方）。 */
    private static Label label(String translationKey, int color, Horizontal align) {
        Label label = new Label();
        label.setValue(Component.translatable(translationKey));
        label.textStyle(style -> style.fontSize(8.0F)
                .textColor(color)
                .textShadow(false)
                .textAlignHorizontal(align));
        return label;
    }

    /** 统一槽位皮肤：换成原版槽位贴图（ItemSlot 默认是圆角现代风，这里覆盖掉）。 */
    private static void vanillaSlot(ItemSlot slot) {
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    /** 纯色块（分隔线、能量条填充等）。 */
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
}
