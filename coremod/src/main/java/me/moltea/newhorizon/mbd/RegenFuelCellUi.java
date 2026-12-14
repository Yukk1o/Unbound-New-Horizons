package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import net.minecraft.resources.ResourceLocation;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 再生燃料电池 · 独立界面模板（2026-12-11 重做）。
 *
 * <p>版面 176×212（面板加高 46px）：
 * <pre>
 * y=3    标题            y=14/15 分隔线
 * y=20~74  能量条(8,20,10×54) | 化学槽 2×2：(30,20)(30,42)(50,20)(50,42) | 箭头(80,34) | 水罐(112,20)(136,20) 各20×54
 * y=78   合计电量        y=88 输出口缓冲      y=98 发电功率      y=108 波动状态
 * y=120  物品栏标签      y=130 背包(8,130,162×76)
 * </pre>
 *
 * <p><b>所有需要数据的 id 都留给 {@link RfcUiBinding} 绑定</b>；模板本身只放
 * 可序列化的布局与样式。能量条 id 特意避开 {@code ui:rfc_energy}（MBD2 会按它
 * 把主缓冲抢绑上来），改叫 {@code ui:rfc_energy_bar} 由绑定代码绑「合计」。
 */
public final class RegenFuelCellUi {

    /** 加高面板贴图（176×212，new_horizoncore 命名空间）。 */
    private static final ResourceLocation PANEL =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "textures/gui/nh_panel_tall.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/assembler_arrow_empty.png");

    /** 能量条（合计电量）——绑定阶段填数据。 */
    public static final String ENERGY_BAR = "ui:rfc_energy_bar";
    /** 四行文字。 */
    public static final String ROW_ENERGY = "ui:rfc_row_energy";
    public static final String ROW_OUT = "ui:rfc_row_out";
    public static final String ROW_POWER = "ui:rfc_row_power";
    public static final String ROW_FLUCT = "ui:rfc_row_fluct";
    /** 槽位前缀（绑定阶段按结构里实际接口数量逐个绑，缺的隐藏）。 */
    public static final String CHEM_PREFIX = "ui:rfc_chem_";
    public static final String FLUID_PREFIX = "ui:rfc_fluid_";

    private RegenFuelCellUi() {
    }

    public static UITemplate page() {
        UIElement root = new UIElement();
        root.layout(layout -> layout.width(176.0F).height(212.0F));
        root.style(style -> style.backgroundTexture(
                com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture.of(PANEL)));

        // 标题 + 分隔线
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label title =
                UiBind.label("block.new_horizoncore.regen_fuel_cell", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(title, 6.0F, 3.0F, 150.0F, 10.0F);
        root.addChild(title);
        root.addChild(UiBind.rect(6.0F, 14.0F, 164.0F, 1.0F, 0xFF8B8B8B));
        root.addChild(UiBind.rect(6.0F, 15.0F, 164.0F, 1.0F, 0xFFFFFFFF));

        // 能量条（合计）：凹槽 + 进度条 + 4 条悬停白线（id 自动带 _hover 后缀）
        UiBind.verticalBar(root, ENERGY_BAR, 8.0F, 20.0F, UiBind.FILL_ENERGY);

        // 化学槽 2×2（氢 / 氧，来自结构里的化学品输入口）
        for (int i = 0; i < 4; i++) {
            ChemicalSlot slot = UiBind.chemSlot(CHEM_PREFIX + i,
                    30.0F + (i % 2) * 20.0F, 20.0F + (i / 2) * 22.0F);
            root.addChild(slot);
        }

        // 反应箭头
        root.addChild(UiBind.icon(ARROW, 82.0F, 37.0F, 20.0F, 20.0F));

        // 水罐（竖长 ×2，来自流体输出口）
        root.addChild(UiBind.fluidSlot(FLUID_PREFIX + 0, 112.0F, 20.0F, 20.0F, 54.0F));
        root.addChild(UiBind.fluidSlot(FLUID_PREFIX + 1, 136.0F, 20.0F, 20.0F, 54.0F));

        // 四行状态文字（颜色在 lang 里用 § 码控制）
        addRow(root, ROW_ENERGY, 78.0F);
        addRow(root, ROW_OUT, 88.0F);
        addRow(root, ROW_POWER, 98.0F);
        addRow(root, ROW_FLUCT, 108.0F);

        // 背包
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label invLabel =
                UiBind.label("gui.new_horizoncore.inventory", 0xFF404040, Horizontal.LEFT);
        UiBind.absolute(invLabel, 8.0F, 120.0F, 80.0F, 9.0F);
        root.addChild(invLabel);

        InventorySlots inventory = new InventorySlots();
        inventory.apply(slot -> slot.style(style ->
                style.backgroundTexture(com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture.of(SLOT_TEX))));
        UiBind.absolute(inventory, 8.0F, 130.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    private static void addRow(UIElement root, String id, float y) {
        com.lowdragmc.lowdraglib2.gui.ui.elements.Label row =
                UiBind.label("gui.new_horizoncore.rfc.placeholder", 0xFF303030, Horizontal.LEFT);
        row.setId(id);
        UiBind.absolute(row, 8.0F, y, 160.0F, 9.0F);
        root.addChild(row);
    }
}
