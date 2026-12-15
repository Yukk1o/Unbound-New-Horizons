package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Button;
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import org.appliedenergistics.yoga.YogaOverflow;

/**
 * 六台机器的精修界面模板（2026-12-11 重做，替代 12-10 的粗糙版）。
 *
 * <p>与 RFC 同一套规格：176×212 加高面板、竖直储条（凹槽+悬停白线）、
 * 状态文字行、原版式背包。模板只放可序列化的布局；所有数据绑定在
 * {@link NHUiBinding} 的 {@code MachineUIEvent} 分发里做，id 一一对应本类常量。
 *
 * <p><b>id 为什么避开 trait 名</b>：MBD2 会按 {@code ui:<trait名>} 抢绑控件
 * （part 走 {@code part:<trait>@ui:} 且同名 part 互相覆盖），模板一律用
 * {@code ui:nh_*} 自定义 id，由绑定代码按「结构里实际接口」手动绑。
 * 唯一例外是焦化机/真空加热器的进度箭头 {@code ui:progress_bar} ——
 * 那是 MBD2 官方约定 id，让它自动绑进度与持续时间 tooltip。
 */
public final class MachineUiBuilder {

    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");
    /** 氧气立场发生器专用自有素材（不用 UNBOUND 任何现成素材）。 */
    private static final ResourceLocation NH_ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_arrow_empty.png");
    private static final ResourceLocation NH_ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_arrow_full.png");
    private static final ResourceLocation NH_BTN_BASE =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_button_base.png");
    private static final ResourceLocation NH_BTN_HOVER =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_button_hover.png");
    private static final ResourceLocation NH_BTN_PRESSED =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_button_pressed.png");

    /** 共用 id：能量口合计条 / 行。 */
    public static final String ENERGY_BAR = "ui:nh_energy_bar";
    public static final String HEAT_BAR = "ui:nh_heat_bar";
    public static final String STEAM_BAR = "ui:nh_steam_bar";
    /** MBD2 官方进度 id（自动绑定，不要改）。 */
    public static final String PROGRESS_BAR = "ui:progress_bar";

    public static final String ITEM_IN_PREFIX = "ui:nh_item_in_";
    public static final String ITEM_OUT_PREFIX = "ui:nh_item_out_";
    public static final String FLUID_IN_PREFIX = "ui:nh_fluid_in_";
    public static final String FLUID_OUT_PREFIX = "ui:nh_fluid_out_";
    /** 多方块通用端口页：化学品进/出（接口 2 罐）。 */
    public static final String CHEM_IN_PREFIX = "ui:nh_chem_in_";
    public static final String CHEM_OUT_PREFIX = "ui:nh_chem_out_";
    public static final String STEAM_PREFIX = "ui:nh_steam_";
    /** 单方块高级系列：化学品槽 / 模具槽。 */
    public static final String CHEM_PREFIX = "ui:nh_chem_";
    public static final String MOLD_PREFIX = "ui:nh_mold_";

    /** 各机器状态行 id（绑定端一一对应）。 */
    public static final String ROW_ENERGY = "ui:nh_row_energy";
    public static final String ROW_HEAT = "ui:nh_row_heat";
    public static final String ROW_STEAM = "ui:nh_row_steam";
    public static final String ROW_OUT = "ui:nh_row_out";
    public static final String ROW_POWER = "ui:nh_row_power";
    public static final String ROW_PROGRESS = "ui:nh_row_progress";
    public static final String ROW_HINT = "ui:nh_row_hint";
    /** 接口型多方块「纯状态页」：运行状态行（待机 / 运行中 / 缺料）。 */
    public static final String ROW_STATUS = "ui:nh_row_status";

    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");

    private MachineUiBuilder() {
    }

    // ═══════════════ 六台机器 ═══════════════

    /**
     * 焦化机：能量口 | 物品进 3×2 → 箭头 → 物品出 3×2 | 流体进/出。
     * 接口本身 6 格，GUI 全部铺出来，不留摸不到的格子。
     */
    public static UITemplate coking() {
        UIElement root = frame("block.new_horizoncore.coking_unit");
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        for (int i = 0; i < 6; i++) {
            root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + i,
                    26.0F + (i % 2) * 18.0F, 20.0F + (i / 2) * 18.0F));
        }
        root.addChild(arrowBar(PROGRESS_BAR, 76.0F, 34.0F));
        for (int i = 0; i < 6; i++) {
            root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + i,
                    100.0F + (i % 2) * 18.0F, 20.0F + (i / 2) * 18.0F));
        }
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 142.0F, 20.0F, 18.0F, 18.0F));
        root.addChild(UiBind.fluidSlot(FLUID_OUT_PREFIX + 0, 142.0F, 42.0F, 18.0F, 18.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    /**
     * 真空燃烧器（2026-12-12 重做）：热量条 | 能量条 | 流体进 → 箭头 → 流体出。
     *
     * <p>配方是纯流体（燃料 + 纯氧 → 烟气 + 冷凝水），旧版铺的物品接口槽
     * 在结构里没接物品口时会整片隐藏、留下空洞——直接不画。
     */
    public static UITemplate vacuumCombustor() {
        UIElement root = frame("block.new_horizoncore.vacuum_combustor");
        UiBind.verticalBar(root, HEAT_BAR, 8.0F, 20.0F, UiBind.FILL_HEAT);
        UiBind.verticalBar(root, ENERGY_BAR, 24.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 60.0F, 20.0F, 20.0F, 54.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 96.0F, 38.0F));
        root.addChild(UiBind.fluidSlot(FLUID_OUT_PREFIX + 0, 132.0F, 20.0F, 20.0F, 54.0F));
        row(root, ROW_HEAT, 80.0F);
        row(root, ROW_ENERGY, 90.0F);
        row(root, ROW_PROGRESS, 100.0F);
        return finish(root);
    }

    /** CSP 熔盐储罐：蒸汽条 + 大蒸汽罐（同一罐的两个视图；本机没有能量口）。 */
    public static UITemplate cspTank() {
        UIElement root = frame("block.new_horizoncore.csp_tank");
        UiBind.verticalBar(root, STEAM_BAR, 8.0F, 20.0F, UiBind.FILL_STEAM);
        root.addChild(UiBind.fluidSlot(STEAM_PREFIX + 0, 26.0F, 20.0F, 20.0F, 54.0F));
        row(root, ROW_STEAM, 78.0F);
        return finish(root);
    }

    /** CSP 聚热塔：蒸汽条 + 蒸汽罐（产出的蒸汽）。 */
    public static UITemplate cspTower() {
        UIElement root = frame("block.new_horizoncore.csp_tower");
        UiBind.verticalBar(root, STEAM_BAR, 8.0F, 20.0F, UiBind.FILL_STEAM);
        root.addChild(UiBind.fluidSlot(STEAM_PREFIX + 0, 26.0F, 20.0F, 20.0F, 54.0F));
        row(root, ROW_STEAM, 78.0F);
        row(root, ROW_ENERGY, 88.0F);
        return finish(root);
    }

    /** CSP 汽轮机：机内发电缓冲条 + 蒸汽进口（接口上的罐）。 */
    public static UITemplate cspTurbine() {
        UIElement root = frame("block.new_horizoncore.csp_turbine");
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.fluidSlot(STEAM_PREFIX + 0, 26.0F, 20.0F, 20.0F, 54.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_OUT, 88.0F);
        row(root, ROW_STEAM, 98.0F);
        return finish(root);
    }

    /** 太阳能阵列：发电缓冲条 + 三行（电量 / 当前功率 / 输出口）。 */
    public static UITemplate solarArray() {
        UIElement root = frame("block.new_horizoncore.solar_array");
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_POWER, 88.0F);
        row(root, ROW_OUT, 98.0F);
        row(root, ROW_HINT, 108.0F);
        return finish(root);
    }

    // ═══════════════ 单方块高级系列（2026-12-11）═══════════════

    /**
     * 高级激光切割器：能量口 | 物品进×2 | 化学品 + 流体进 | 箭头 | 物品出×2 | 流体出。
     * 槽位都在主控上（单方块），绑定按 trait 名直接取。
     */
    public static UITemplate advancedLaserCutter() {
        return laserCutterLayout("block.new_horizoncore.advanced_laser_cutter");
    }

    /** 基础激光切割机：布局与高级版相同（基础系列，2026-12-11）。 */
    public static UITemplate basicLaserCutter() {
        return laserCutterLayout("block.new_horizoncore.basic_laser_cutter");
    }

    private static UITemplate laserCutterLayout(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 0, 26.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 1, 26.0F, 42.0F));
        root.addChild(UiBind.chemSlot(CHEM_PREFIX + 0, 66.0F, 20.0F));
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 66.0F, 42.0F, 18.0F, 18.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 92.0F, 34.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 120.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 1, 120.0F, 42.0F));
        root.addChild(UiBind.fluidSlot(FLUID_OUT_PREFIX + 0, 142.0F, 20.0F, 18.0F, 18.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    /** 高级车床：能量口 | 物品进×2 → 箭头 → 物品出×2（牵拉/拉长类配方，T3 接入）。 */
    public static UITemplate advancedLathe() {
        return latheLayout("block.new_horizoncore.advanced_lathe");
    }

    /** 基础车床：布局与高级版相同。 */
    public static UITemplate basicLathe() {
        return latheLayout("block.new_horizoncore.basic_lathe");
    }

    private static UITemplate latheLayout(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 0, 26.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 1, 26.0F, 42.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 80.0F, 34.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 112.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 1, 112.0F, 42.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    /** 高级冲压机：能量口 | 物品进×2 | 模具槽（独立，带标注）| 箭头 | 物品出×2。 */
    public static UITemplate advancedPress() {
        return pressLayout("block.new_horizoncore.advanced_press");
    }

    /** 基础冲压机：布局与高级版相同（含独立模具槽）。 */
    public static UITemplate basicPress() {
        return pressLayout("block.new_horizoncore.basic_press");
    }

    private static UITemplate pressLayout(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 0, 26.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 1, 26.0F, 42.0F));
        root.addChild(UiBind.itemSlot(MOLD_PREFIX + 0, 68.0F, 30.0F));
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label moldLabel =
                UiBind.label("gui.new_horizoncore.slot.mold", 0xFF707070, Horizontal.CENTER);
        UiBind.absolute(moldLabel, 60.0F, 51.0F, 34.0F, 9.0F);
        root.addChild(moldLabel);
        root.addChild(arrowBar(PROGRESS_BAR, 92.0F, 34.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 120.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 1, 120.0F, 42.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    // ═══════════════ 电弧炉（2026-12-11）═══════════════

    /** 基础电弧炉：6 物品栏（进3 + 出3）+ 3 流体格。 */
    public static UITemplate basicArcFurnace() {
        return arcFurnaceLayout("block.new_horizoncore.basic_arc_furnace");
    }

    /** 高级电弧炉：布局与基础版相同（高级等级）。 */
    public static UITemplate advancedArcFurnace() {
        return arcFurnaceLayout("block.new_horizoncore.advanced_arc_furnace");
    }

    private static UITemplate arcFurnaceLayout(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 物品进 ×3（上排）
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 0, 26.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 1, 46.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 2, 66.0F, 20.0F));
        // 流体格 ×3（中排）
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 26.0F, 42.0F, 18.0F, 18.0F));
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 1, 46.0F, 42.0F, 18.0F, 18.0F));
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 2, 66.0F, 42.0F, 18.0F, 18.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 92.0F, 34.0F));
        // 物品出 ×3（右列纵排）
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 120.0F, 20.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 1, 120.0F, 42.0F));
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 2, 120.0F, 64.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    // ═══════════════ 高级流体固化机（2026-12-11）═══════════════

    /**
     * 高级流体固化机：能量条 | 模具槽（带标注）| 流体/化学品仓（二选一，同基础固化机语义）
     * → 箭头 → 产物槽。布局语义对齐基础固化机 Panel（模具/产物/液量表/能量/状态）。
     */
    /**
     * 灌装器（基础/高级同布局）：能量条 | 流体槽 + 化学品槽 | 物品进槽
     * → 进度箭头 → 物品出槽。标题按机器传入。
     */
    public static UITemplate fillingMachine(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 流体槽 + 化学品槽（氧气两种来路，上下并排）
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 28.0F, 20.0F, 18.0F, 18.0F));
        root.addChild(UiBind.chemSlot(CHEM_PREFIX + 0, 28.0F, 42.0F));
        // 物品进槽（待灌装物品 / 宇航服 / 氧气罐）
        root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + 0, 54.0F, 30.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 88.0F, 34.0F));
        // 物品出槽
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 120.0F, 30.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    /**
     * 氧气立场发生器（2026-12-13 定稿）：与全部高级机同一套骨架（frame / 竖条 / 状态行 / 背包）。
     * 布局：能量条 | 氧气流体槽 + MEK 化学品槽 → 进度箭头 → 立场范围按钮；两行状态 + 背包。
     * 素材全部用 new_horizoncore 自有，不引用 UNBOUND 任何现成资源。
     */
    public static UITemplate oxygenField() {
        UIElement root = frame("block.new_horizoncore.oxygen_field_generator");
        // 电量竖条（与其他高级机完全一致的凹槽 + 悬停白线）
        UiBind.verticalBar(root, OxygenFieldMachine.ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 输入标签
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label inLabel =
                UiBind.label("jei.unbound.label.input", 0xFF2E4C6B, Horizontal.LEFT);
        UiBind.absolute(inLabel, 26.0F, 18.0F, 60.0F, 9.0F);
        root.addChild(inLabel);
        // 氧气两种来路：流体槽（c:oxygen，竖高槽）+ MEK 化学品槽（正下方），顶部对齐、等宽
        root.addChild(UiBind.fluidSlot(OxygenFieldMachine.OXY_PREFIX + "0", 26.0F, 30.0F, 18.0F, 54.0F));
        root.addChild(UiBind.chemSlot(OxygenFieldMachine.CHEM_PREFIX + "0", 50.0F, 30.0F));
        // 进度箭头（自有素材）
        root.addChild(ownArrowBar(OxygenFieldMachine.PROGRESS_BAR, 80.0F, 46.0F));
        // 立场范围按钮（放大到 72×22，文字不溢出）
        Button show = new Button();
        show.setId(OxygenFieldMachine.SHOW_BTN);
        // 2026-12-14：默认 NBT=关，初始文字同步为"显示：关"（TICK 也会校正）
        show.setText(Component.translatable("gui.new_horizoncore.oxygen_field.hide"));
        show.textStyle(s -> s.fontSize(8.0F).textColor(0xFF3C3C3C).textShadow(false)
                .textAlignHorizontal(Horizontal.CENTER));
        show.buttonStyle(s -> s.baseTexture(SpriteTexture.of(NH_BTN_BASE))
                .hoverTexture(SpriteTexture.of(NH_BTN_HOVER))
                .pressedTexture(SpriteTexture.of(NH_BTN_PRESSED)));
        UiBind.absolute(show, 104.0F, 42.0F, 72.0F, 22.0F);
        root.addChild(show);
        // 两行状态（电量 / 运行状态）
        row(root, OxygenFieldMachine.ROW_ENERGY, 88.0F);
        row(root, OxygenFieldMachine.ROW_STATUS, 98.0F);
        return finish(root);
    }

    /** 进度箭头（自有素材版本，供氧气立场机使用）。 */
    private static com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar ownArrowBar(String id, float x, float y) {
        com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar bar =
                new com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar();
        bar.setId(id);
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.progressBarStyle(style -> style.fillDirection(FillDirection.LEFT_TO_RIGHT));
        bar.barBackground.style(style -> style.backgroundTexture(SpriteTexture.of(NH_ARROW_EMPTY)));
        bar.label(label -> label.setDisplay(false));
        bar.bar(fillBar -> {
            fillBar.style(style -> style.background(IGuiTexture.EMPTY));
            fillBar.setOverflow(YogaOverflow.HIDDEN);
            fillBar.setOverflowVisible(false);
            UIElement white = new UIElement();
            white.style(style -> style.backgroundTexture(SpriteTexture.of(NH_ARROW_FULL)));
            UiBind.absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        UiBind.absolute(bar, x, y, 20.0F, 20.0F);
        return bar;
    }

    public static UITemplate advancedFluidSolidifier() {
        UIElement root = frame("block.new_horizoncore.advanced_fluid_solidifier");
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 模具槽（GUI 专用，配方 chance=0 不消耗）
        root.addChild(UiBind.itemSlot(MOLD_PREFIX + 0, 26.0F, 20.0F));
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label moldLabel =
                UiBind.label("gui.new_horizoncore.slot.mold", 0xFF707070, Horizontal.CENTER);
        UiBind.absolute(moldLabel, 18.0F, 51.0F, 34.0F, 9.0F);
        root.addChild(moldLabel);
        // 流体 / 化学品（固化机语义：同一仓二选一，流体优先显示）
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 66.0F, 20.0F, 18.0F, 18.0F));
        root.addChild(UiBind.chemSlot(CHEM_PREFIX + 0, 66.0F, 42.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 92.0F, 34.0F));
        // 产物槽
        root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + 0, 120.0F, 30.0F));
        row(root, ROW_ENERGY, 78.0F);
        row(root, ROW_PROGRESS, 88.0F);
        return finish(root);
    }

    // ═══════════════ 多方块通用端口页（2026-12-11）═══════════════

    /**
     * 多方块主控通用界面：能量条 | 物品进 6 | 化学品进 2 | 箭头 | 物品出 6 | 流体/化学品出。
     *
     * <p>2026-12-11 用户反馈「GUI 不完整」：旧 machinePage 只画箭头+提示+背包。
     * 新版把结构里实际存在的接口全部铺出来（物品 / 流体 / 化学品 / 能量），
     * 由 {@link NHUiBinding} 按结构绑定，缺的自动隐藏。
     * 物品格一律只读（物品存接口，取出走管道——用户定稿）。
     */
    public static UITemplate mbdPortPage(String titleKey, String hintKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 物品进 6（2 列 × 3 行）
        for (int i = 0; i < 6; i++) {
            root.addChild(UiBind.itemSlot(ITEM_IN_PREFIX + i,
                    24.0F + (i % 2) * 18.0F, 20.0F + (i / 2) * 18.0F));
        }
        // 化学品进 2（纵排，多数机器没有 → 绑定端自动隐藏）
        root.addChild(UiBind.chemSlot(CHEM_IN_PREFIX + 0, 64.0F, 20.0F));
        root.addChild(UiBind.chemSlot(CHEM_IN_PREFIX + 1, 64.0F, 42.0F));
        root.addChild(arrowBar(PROGRESS_BAR, 86.0F, 38.0F));
        // 物品出 6（2 列 × 3 行）
        for (int i = 0; i < 6; i++) {
            root.addChild(UiBind.itemSlot(ITEM_OUT_PREFIX + i,
                    110.0F + (i % 2) * 18.0F, 20.0F + (i / 2) * 18.0F));
        }
        // 流体进 / 流体出 / 化学品出（右列纵排）
        root.addChild(UiBind.fluidSlot(FLUID_IN_PREFIX + 0, 150.0F, 20.0F, 18.0F, 18.0F));
        root.addChild(UiBind.fluidSlot(FLUID_OUT_PREFIX + 0, 150.0F, 42.0F, 18.0F, 18.0F));
        root.addChild(UiBind.chemSlot(CHEM_OUT_PREFIX + 0, 150.0F, 64.0F));
        // 提示行（静态）+ 能量行 + 进度行
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label hint =
                UiBind.label(hintKey, 0xFF606060, Horizontal.LEFT);
        hint.setId(ROW_HINT);
        UiBind.absolute(hint, 8.0F, 80.0F, 160.0F, 9.0F);
        root.addChild(hint);
        row(root, ROW_ENERGY, 90.0F);
        row(root, ROW_PROGRESS, 100.0F);
        return finish(root);
    }

    // ═══════════════ 接口型多方块：纯状态页（2026-12-14）═══════════════

    /**
     * 依赖接口吞吐的多方块主控「纯状态页」——不画任何物品/流体/化学品格子。
     *
     * <p>用户 2026-12-14 定稿：这些机器的物料全在机身接口里，主控再画格子会和接口
     * 冲突、也没有实际意义。主控 GUI 只负责展示运行状态：
     * <b>能量条 + 进度箭头 + 能量行 + 进度行 + 状态行 + 提示行</b>，没有可点击槽位。
     *
     * <p>适用于 chemical_reactor / htr / implosion_compressor /
     * aluminothermic_reactor / electron_beam_melter / tree_cultivation_yard。
     */
    public static UITemplate mbdStatusPage(String titleKey, String hintKey) {
        UIElement root = frame(titleKey);
        // 能量条放左侧（x=8, y=20, 宽10 高54 → 占到 y=74）
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        // 状态信息全部移到能量条右侧（x=26 起），不再压在条上。
        // 旧版 hint 在 x=8,y=62 与能量条重叠 → 文字被挤到面板外（用户实录截图）。
        // 进度箭头已按用户要求移除（接口型机器进度意义不大）。
        row(root, ROW_STATUS, 26.0F, 22.0F);
        row(root, ROW_ENERGY, 26.0F, 34.0F);
        row(root, ROW_PROGRESS, 26.0F, 46.0F);
        // 提示行：独占一行放在能量条右侧下方，缩短显示宽度避免溢出
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label hint =
                UiBind.label(hintKey, 0xFF404040, Horizontal.LEFT);
        hint.setId(ROW_HINT);
        UiBind.absolute(hint, 26.0F, 60.0F, 142.0F, 9.0F);
        root.addChild(hint);
        return finish(root);
    }

    // ═══════════════ 月球基地维生舱（v10，纯流体）═══════════════

    /**
     * 维生舱主控界面（2026-12-12 用户定稿）：氧气罐 + 燃料罐 + 能量条 + 状态行。
     *
     * <p>没有物品格、没有配方进度箭头、没有飘在中间的描述字。两个流体槽用自定义 id，
     * 由 {@link NHUiBinding} 按结构里的两个 MV 流体进口手动绑定（第一个=氧气、第二个=燃料），
     * 并保留 FluidSlot 自带的 hover 剩余量提示与白色高亮框。
     */
    public static UITemplate habitat(String titleKey) {
        UIElement root = frame(titleKey);
        UiBind.verticalBar(root, HabitatRecipes.ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);
        root.addChild(UiBind.fluidSlot(HabitatRecipes.FLUID_SLOT_PREFIX + "0", 30.0F, 20.0F, 20.0F, 54.0F));
        root.addChild(UiBind.fluidSlot(HabitatRecipes.FLUID_SLOT_PREFIX + "1", 62.0F, 20.0F, 20.0F, 54.0F));
        // 化学品进口（MEK 气管氧气）：结构里没放化学品口时由绑定逻辑自动隐藏
        root.addChild(UiBind.chemSlot(HabitatRecipes.CHEM_SLOT_PREFIX + "0", 94.0F, 20.0F));
        row(root, HabitatRecipes.ROW_STATUS, 80.0F);
        row(root, HabitatRecipes.ROW_ENERGY, 90.0F);
        row(root, HabitatRecipes.ROW_HINT, 100.0F);
        return finish(root);
    }

    // ═══════════════ 公共骨架 ═══════════════

    /** 标题 + 分隔线 + 面板底。 */
    private static UIElement frame(String titleKey) {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(212.0F));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(UiBind.PANEL_TALL)));
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label title =
                UiBind.label(titleKey, 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 150.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));
        return root;
    }

    /** 物品栏标签 + 背包 + 收尾。 */
    private static UITemplate finish(UIElement root) {
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label invLabel =
                UiBind.label("gui.new_horizoncore.inventory", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(invLabel, 8.0F, 120.0F, 80.0F, 9.0F);
        root.addChild(invLabel);
        InventorySlots inventory = new InventorySlots();
        inventory.apply(slot -> slot.style(style ->
                style.backgroundTexture(SpriteTexture.of(SLOT_TEX))));
        UiBind.absolute(inventory, 8.0F, 130.0F, 162.0F, 76.0F);
        root.addChild(inventory);
        return UITemplate.of(root);
    }

    private static void row(UIElement root, String id, float y) {
        row(root, id, 8.0F, y, 160.0F);
    }

    /** 状态面板用：可指定 x 与宽度的状态行，避免与左侧能量条重叠。 */
    private static void row(UIElement root, String id, float x, float y, float w) {
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label label =
                UiBind.label("gui.new_horizoncore.row.placeholder", 0xFF303030, Horizontal.LEFT);
        label.setId(id);
        UiBind.absolute(label, x, y, w, 9.0F);
        root.addChild(label);
    }

    /** 状态面板用：带 x、默认宽度的状态行。 */
    private static void row(UIElement root, String id, float x, float y) {
        row(root, id, x, y, 142.0F);
    }

    /** 进度箭头（灰底 + 白色自左向右揭开，照抄高级装配机的成熟做法）。 */
    private static com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar arrowBar(String id, float x, float y) {
        com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar bar =
                new com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar();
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
            UiBind.absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        UiBind.absolute(bar, x, y, 20.0F, 20.0F);
        return bar;
    }
}
