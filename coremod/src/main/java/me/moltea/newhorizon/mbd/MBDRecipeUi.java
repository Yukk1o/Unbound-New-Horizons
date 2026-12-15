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
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * MBD2 配方页 / 机器界面通用构造器（v3，2026-12-15 四次重做）。
 *
 * <p><b>v2 的问题（用户实测反馈）</b>：物品输入格与流体/化学品罐横向并排（inW = 物品宽 + 罐宽），
 * 化学釜 Spec(3,1,3,1,2,1) 算出的根节点宽达 236（最宽的电解槽 256）。
 * MBD2 的 {@code MBDRecipeType.getUiSize()} 把 JEI 分类宽度写死为 176，
 * {@code ModularUI.init(176, ...)} 里 {@code leftPos = (176 - 236)/2 = -30}：
 * 元素按 leftPos 左移 30 绘制，而 JEI 的 slot 位置取相对 UI 根部的局部坐标（不含 leftPos），
 * 两套坐标系错位 —— 左侧物品格被推出 JEI 热区，出现「看得见格子但左键 / U / R 查询无反应」。
 *
 * <p><b>v3 规则</b>：
 * <ol>
 *   <li><b>宽度锁死 ≤176</b>：JEI 按其声明的 176 宽分发点击，根节点必须 ≤176，
 *       leftPos 才会 ≥0、元素渲染位置才会与 JEI slot 局部坐标对齐。</li>
 *   <li><b>物品与罐上下堆叠</b>：同一输入区（或输出区）内，物品格在上、罐格在下，
 *       共用 3 列网格，区宽取两者较大值而非相加 —— 这是把宽度压回 176 的关键。</li>
 *   <li><b>方向固定</b>：输入在左 → 箭头 → 输出在右；分区标注「输入 / 输出」。</li>
 *   <li><b>尺寸随内容</b>：宽度最小 176；高度按实际行数自适应（JEI 高度取实际值，不受 176 限制）。</li>
 *   <li><b>槽位按实测</b>：{@link Spec} 等于该配方类型所有配方的最大 IO，由 preview/_io_stats.py 统计。</li>
 * </ol>
 *
 * <p><b>控件 id 规则（MBD2 {@code bindCapIOUI} 写死）</b>：
 * {@code @<cap>_<import|export>_<index>}，cap ∈ item / fluid / mek_chemical / forge_energy；
 * 另有 {@code @progress_bar}、{@code @duration}。
 */
public final class MBDRecipeUi {

    /** 机器界面面板（176×180）仍用原贴图。 */
    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/machine_panel.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_full.png");

    /** 槽位与罐体尺寸。2026-12-15 用户定稿：流体/化学品槽为 18×18 小方格，按 3 列网格排布。 */
    private static final float SLOT = 18.0F;
    private static final float SLOT_GAP = 2.0F;
    private static final float TANK_W = 18.0F;
    private static final float TANK_H = 18.0F;
    /** 页边距 / 标签高 / 内容起点。 */
    private static final float PAD = 6.0F;
    private static final float LABEL_H = 9.0F;
    private static final float TOP = 14.0F;
    private static final float ARROW_W = 20.0F;
    private static final float SECTOR_GAP = 8.0F;
    /** 底部状态行（持续时间 / 能量读数），独占一行，避免压住槽位。 */
    private static final float STATUS_H = 11.0F;
    /** JEI 分类宽度被 MBD2 写死为 176（MBDRecipeType.getUiSize），根节点不得超过此值。 */
    private static final float JEI_WIDTH = 176.0F;

    /** 面板配色（原版 GUI 灰 + 高光/阴影描边，尺寸自适应不变形）。 */
    private static final int PANEL_BG = 0xFFC6C6C6;
    private static final int PANEL_LIGHT = 0xFFFFFFFF;
    private static final int PANEL_DARK = 0xFF8B8B8B;
    private static final int PANEL_EDGE = 0xFF373737;
    private static final int LABEL_IN = 0xFF2E4C6B;
    private static final int LABEL_OUT = 0xFF6B3A1E;

    private MBDRecipeUi() {
    }

    /**
     * 配方要显示的输入输出规模。
     *
     * @param itemIn   物品输入格数
     * @param itemOut  物品输出格数
     * @param fluidIn  流体输入罐数
     * @param fluidOut 流体输出罐数
     * @param chemIn   化学品输入罐数
     * @param chemOut  化学品输出罐数
     */
    public record Spec(int itemIn, int itemOut, int fluidIn, int fluidOut, int chemIn, int chemOut) {
        public static Spec of(int itemIn, int itemOut) {
            return new Spec(itemIn, itemOut, 0, 0, 0, 0);
        }
    }

    /** 计算结果（宽高 + 各区起点）。 */
    private record Layout(float width, float height, float inX, float arrowX,
                          float outX, float contentH) {
    }

    private static Layout layoutOf(Spec spec) {
        int itemIn = Math.max(0, spec.itemIn());
        int itemOut = Math.max(0, spec.itemOut());
        int tankIn = Math.max(0, spec.fluidIn()) + Math.max(0, spec.chemIn());
        int tankOut = Math.max(0, spec.fluidOut()) + Math.max(0, spec.chemOut());

        float inItemsW = itemIn == 0 ? 0.0F : cols(itemIn) * SLOT + (cols(itemIn) - 1) * SLOT_GAP;
        float inTanksW = tankIn == 0 ? 0.0F : cols(tankIn) * TANK_W + (cols(tankIn) - 1) * SLOT_GAP;
        float outItemsW = itemOut == 0 ? 0.0F : cols(itemOut) * SLOT + (cols(itemOut) - 1) * SLOT_GAP;
        float outTanksW = tankOut == 0 ? 0.0F : cols(tankOut) * TANK_W + (cols(tankOut) - 1) * SLOT_GAP;

        // v3 关键：物品与罐上下堆叠、共用列区，区宽取较大值而非相加，保证总宽 ≤176。
        float inW = Math.max(inItemsW, inTanksW);
        float outW = Math.max(outItemsW, outTanksW);

        float inX = PAD;
        float arrowX = inX + Math.max(inW, SLOT) + SECTOR_GAP;
        float outX = arrowX + ARROW_W + SECTOR_GAP;
        float width = Math.max(JEI_WIDTH, outX + Math.max(outW, SLOT) + PAD);

        // 区高 = 物品行数 + 罐行数（中间留 SECTOR_GAP 分隔）；左右取较大者。
        float inH = regionH(itemIn, tankIn);
        float outH = regionH(itemOut, tankOut);
        float contentH = Math.max(inH, outH);
        // 底部状态区占两行：一行放「持续时间 + 耗电(import)」，另一行放「发电(export)」。
        float height = TOP + contentH + 4.0F + STATUS_H * 2.0F + 4.0F;
        return new Layout(width, height, inX, arrowX, outX, contentH);
    }

    /** 一个输入/输出区的高度：物品行 + 罐行，中间留一道间隔。 */
    private static float regionH(int itemCount, int tankCount) {
        int itemRows = rows(itemCount);
        int tankRows = rows(tankCount);
        float h = itemRows * (SLOT + SLOT_GAP);
        if (tankRows > 0) {
            if (itemRows > 0) {
                h += SECTOR_GAP;
            }
            h += tankRows * (TANK_H + SLOT_GAP);
        }
        return h;
    }

    /** 罐区起始 Y：物品行下方（若无物品行则从 TOP 起）。 */
    private static float tankTop(int itemCount) {
        int itemRows = rows(itemCount);
        return TOP + itemRows * (SLOT + SLOT_GAP) + (itemRows > 0 ? SECTOR_GAP : 0.0F);
    }

    private static int rows(int count) {
        return count == 0 ? 0 : (count + 2) / 3;
    }

    private static int cols(int count) {
        return Math.min(3, Math.max(1, count));
    }

    /**
     * JEI 配方页：输入区（左）→ 箭头 / 能量 / 时长（中）→ 输出区（右）。
     */
    public static UITemplate page(Spec spec) {
        Layout L = layoutOf(spec);
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(L.width()).height(L.height()));
        root.style(style -> style.backgroundTexture(new ColorRectTexture(PANEL_BG)));

        // ---- 面板描边：外深框 + 左上高光 + 右下阴影 ----
        minus(root, 0.0F, 0.0F, L.width(), 1.0F, PANEL_EDGE);
        minus(root, 0.0F, L.height() - 1.0F, L.width(), 1.0F, PANEL_EDGE);
        minus(root, 0.0F, 0.0F, 1.0F, L.height(), PANEL_EDGE);
        minus(root, L.width() - 1.0F, 0.0F, 1.0F, L.height(), PANEL_EDGE);
        minus(root, 1.0F, 1.0F, L.width() - 2.0F, 1.0F, PANEL_LIGHT);
        minus(root, 1.0F, 1.0F, 1.0F, L.height() - 2.0F, PANEL_LIGHT);
        minus(root, 1.0F, L.height() - 2.0F, L.width() - 2.0F, 1.0F, PANEL_DARK);
        minus(root, L.width() - 2.0F, 1.0F, 1.0F, L.height() - 2.0F, PANEL_DARK);

        // ---- 分区标签 ----
        Label inLabel = label("jei.unbound.label.input", LABEL_IN, Horizontal.LEFT);
        absolute(inLabel, L.inX(), 3.0F, 60.0F, LABEL_H);
        root.addChild(inLabel);

        Label outLabel = label("jei.unbound.label.output", LABEL_OUT, Horizontal.LEFT);
        absolute(outLabel, L.outX(), 3.0F, 60.0F, LABEL_H);
        root.addChild(outLabel);

        // 输入/输出区之间一条竖直虚线感的分隔（视觉上把两栏切开）
        for (float y = TOP - 2.0F; y < L.height() - PAD; y += 3.0F) {
            minus(root, L.arrowX() - 4.0F, y, 1.0F, 1.0F, 0xFF9A9A9A);
        }

        // ---- 输入区：物品格在上，罐格在下（同 3 列网格） ----
        float x = L.inX();
        for (int i = 0; i < spec.itemIn(); i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("@item_import_" + i);
            vanillaSlot(slot);
            absolute(slot, x + (i % 3) * (SLOT + SLOT_GAP),
                    TOP + (i / 3) * (SLOT + SLOT_GAP), SLOT, SLOT);
            root.addChild(slot);
        }
        float inTankY = tankTop(spec.itemIn());
        int tankInIdx = 0;
        for (int i = 0; i < spec.fluidIn(); i++, tankInIdx++) {
            FluidSlot tank = new FluidSlot();
            tank.setId("@fluid_import_" + i);
            tank.amountLabel.setDisplay(false);
            absolute(tank, x + (tankInIdx % 3) * (TANK_W + SLOT_GAP),
                    inTankY + (tankInIdx / 3) * (TANK_H + SLOT_GAP), TANK_W, TANK_H);
            root.addChild(tank);
        }
        for (int i = 0; i < spec.chemIn(); i++, tankInIdx++) {
            ChemicalSlot tank = new ChemicalSlot();
            tank.setId("@mek_chemical_import_" + i);
            tank.setFillDirection(FillDirection.DOWN_TO_UP);
            tank.amountLabel.setDisplay(false);
            absolute(tank, x + (tankInIdx % 3) * (TANK_W + SLOT_GAP),
                    inTankY + (tankInIdx / 3) * (TANK_H + SLOT_GAP), TANK_W, TANK_H);
            root.addChild(tank);
        }

        // ---- 中间：箭头（纵向居中，左右各留白，不压槽位）----
        float arrowY = TOP + (L.contentH() - ARROW_W) / 2.0F;
        ProgressBar progress = arrowBar("@progress_bar");
        absolute(progress, L.arrowX(), arrowY, ARROW_W, ARROW_W);
        root.addChild(progress);

        // ---- 底部状态区（两行）----
        // 第一行：持续时间（左）+ 耗电 import（右）；第二行：发电 export（左对齐）。
        float statusY = TOP + L.contentH() + 4.0F;
        minus(root, PAD, statusY - 3.0F, L.width() - PAD * 2.0F, 1.0F, 0xFFADADAD);

        Label duration = new Label();
        duration.setId("@duration");
        duration.textStyle(style -> style.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        absolute(duration, PAD + 2.0F, statusY, 76.0F, STATUS_H);
        root.addChild(duration);

        ProgressBar energy = energyBar("@forge_energy_import_0");
        absolute(energy, L.width() - PAD - 72.0F, statusY, 70.0F, STATUS_H);
        root.addChild(energy);

        // 发电功率（forge_energy export）独占第二行、左对齐、宽度给足。
        // 之前与 import 条叠放，hover 时两条各自的 tooltip 同时弹出、盖住数字（用户实测反馈）。
        ProgressBar energyOut = energyBar("@forge_energy_export_0");
        absolute(energyOut, PAD + 2.0F, statusY + STATUS_H, L.width() - PAD * 2.0F - 4.0F, STATUS_H);
        root.addChild(energyOut);

        // ---- 输出区：物品格在上，罐格在下（同 3 列网格） ----
        x = L.outX();
        for (int i = 0; i < spec.itemOut(); i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("@item_export_" + i);
            vanillaSlot(slot);
            absolute(slot, x + (i % 3) * (SLOT + SLOT_GAP),
                    TOP + (i / 3) * (SLOT + SLOT_GAP), SLOT, SLOT);
            root.addChild(slot);
        }
        float outTankY = tankTop(spec.itemOut());
        int tankOutIdx = 0;
        for (int i = 0; i < spec.fluidOut(); i++, tankOutIdx++) {
            FluidSlot tank = new FluidSlot();
            tank.setId("@fluid_export_" + i);
            tank.amountLabel.setDisplay(false);
            absolute(tank, x + (tankOutIdx % 3) * (TANK_W + SLOT_GAP),
                    outTankY + (tankOutIdx / 3) * (TANK_H + SLOT_GAP), TANK_W, TANK_H);
            root.addChild(tank);
        }
        for (int i = 0; i < spec.chemOut(); i++, tankOutIdx++) {
            ChemicalSlot tank = new ChemicalSlot();
            tank.setId("@mek_chemical_export_" + i);
            tank.setFillDirection(FillDirection.DOWN_TO_UP);
            tank.amountLabel.setDisplay(false);
            absolute(tank, x + (tankOutIdx % 3) * (TANK_W + SLOT_GAP),
                    outTankY + (tankOutIdx / 3) * (TANK_H + SLOT_GAP), TANK_W, TANK_H);
            root.addChild(tank);
        }

        return UITemplate.of(root);
    }

    /**
     * 机器界面（176×180）：标题 + 进度箭头 + 一行说明 + 玩家背包。
     *
     * <p>多方块机器的物料在端口上，控制器不放物品槽（放了也绑不上 trait，只会是假格子）。
     */
    public static UITemplate machinePage(String titleKey, String hintKey) {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176).height(180));
        root.style(style -> style.backgroundTexture(SpriteTexture.of(GUI_PANEL)));

        Label title = label(titleKey, 0xFF404040);
        absolute(title, 6.0F, 3.0F, 140.0F, 10.0F);
        root.addChild(title);

        minus(root, 6.0F, 14.0F, 164.0F, 1.0F, PANEL_DARK);
        minus(root, 6.0F, 15.0F, 164.0F, 1.0F, PANEL_LIGHT);

        ProgressBar progress = arrowBar("ui:progress_bar");
        absolute(progress, 78.0F, 34.0F, 20.0F, 20.0F);
        root.addChild(progress);

        Label hint = label(hintKey, 0xFF606060, Horizontal.CENTER);
        absolute(hint, 8.0F, 60.0F, 160.0F, 18.0F);
        root.addChild(hint);

        Label invLabel = label("gui.unbound.advanced_assembler.inventory", 0xFF404040);
        absolute(invLabel, 8.0F, 96.0F, 60.0F, 9.0F);
        root.addChild(invLabel);

        InventorySlots inventory = new InventorySlots();
        inventory.apply(MBDRecipeUi::vanillaSlot);
        absolute(inventory, 8.0F, 106.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    // ---------------- 小工具 ----------------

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
            fillBar.setOverflowVisible(false);
            UIElement white = new UIElement();
            white.style(style -> style.backgroundTexture(SpriteTexture.of(ARROW_FULL)));
            absolute(white, 0.0F, 0.0F, 20.0F, 20.0F);
            fillBar.addChild(white);
        });
        return bar;
    }

    /** 能量读数条：底框与填充全透明，只留 MBD2 写进去的「xxxFE/t」文字。 */
    private static ProgressBar energyBar(String id) {
        ProgressBar bar = new ProgressBar();
        bar.setId(id);
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(0.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.barBackground.style(style -> style.background(IGuiTexture.EMPTY));
        bar.bar.style(style -> style.background(IGuiTexture.EMPTY));
        bar.label(label -> label.textStyle(style -> style.fontSize(8.0F)
                .textColor(0xFF404040)
                .textShadow(false)
                .textAlignHorizontal(Horizontal.RIGHT)));
        return bar;
    }

    private static Label label(String translationKey, int color) {
        return label(translationKey, color, Horizontal.LEFT);
    }

    private static Label label(String translationKey, int color, Horizontal align) {
        Label label = new Label();
        label.setValue(Component.translatable(translationKey));
        label.textStyle(style -> style.fontSize(8.0F)
                .textColor(color)
                .textShadow(false)
                .textAlignHorizontal(align));
        return label;
    }

    private static void vanillaSlot(ItemSlot slot) {
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    private static UIElement minus(UIElement root, float x, float y, float width, float height, int color) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, width, height);
        root.addChild(element);
        return element;
    }

    private static void absolute(UIElement element, float x, float y, float width, float height) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(width).height(height));
    }
}
