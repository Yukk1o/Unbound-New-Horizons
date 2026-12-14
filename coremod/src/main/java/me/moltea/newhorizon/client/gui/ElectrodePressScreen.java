package me.moltea.newhorizon.client.gui;

import me.moltea.newhorizon.block.ElectrodePressBlockEntity;
import me.moltea.newhorizon.menu.ElectrodePressMenu;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.Slot;

/**
 * 电极成型机的界面 —— <b>与「基础/高级装配机」「流体固化机」同一套 GT 风格</b>。
 *
 * <p>外观全部复用现成素材，不自绘：
 * <ul>
 *   <li>面板底图 {@code unbound:textures/gui/machine_panel.png}（176×166，装配机同一张）</li>
 *   <li>槽位底框 {@code ldlib2:textures/gui/slot.png}（装配机的 ItemSlot 默认就是这张）</li>
 *   <li>进度箭头 {@code unbound:textures/gui/assembler_arrow_empty.png / _full.png}（20×20，
 *       灰底常驻 + 白色自左向右按进度裁切）</li>
 * </ul>
 *
 * <p>几何与 {@link ElectrodePressMenu} 的槽位常量共用一套数字；液罐 / 能量条的位置、
 * 凹槽配色（外 1px 深、内 1px 过渡、底深紫灰）与固化机逐像素一致，所以两台机器摆一起不会跳。
 */
public class ElectrodePressScreen extends AbstractContainerScreen<ElectrodePressMenu> {

    private static final String NS = "unbound";

    private static final ResourceLocation PANEL = id("textures/gui/machine_panel.png");
    private static final ResourceLocation SLOT =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");
    private static final ResourceLocation ARROW_EMPTY = id("textures/gui/assembler_arrow_empty.png");
    private static final ResourceLocation ARROW_FULL = id("textures/gui/assembler_arrow_full.png");

    private static final int W = 176;
    private static final int H = 166;

    private static final int INK = 0x404040;
    private static final int INK_DIM = 0x606060;

    // ── 几何（与固化机同一套位置） ────────────────────────────────────────────
    /** 液罐：左侧第二条竖槽。 */
    private static final int TANK_X = 22;
    private static final int TANK_Y = 18;
    private static final int TANK_W = 20;
    private static final int TANK_H = 50;
    /** 能量条：最左竖槽。 */
    private static final int FE_X = 8;
    private static final int FE_Y = 18;
    private static final int FE_W = 10;
    private static final int FE_H = 50;
    /** 进度箭头：两个输入槽与产出槽之间，竖直中点在 y=40（与面板中线一致）。 */
    private static final int ARROW_X = 78;
    private static final int ARROW_Y = 30;

    private static final int STATUS_X = 104;
    private static final int STATUS_Y = 55;

    private static final int INV_TITLE_Y = 72;   // 原版 166 面板标准：72

    // ── 凹槽配色（与装配机 / 固化机一致） ────────────────────────────────────
    private static final int TROUGH_OUTLINE = 0xFF0D0D11;
    private static final int TROUGH_RING = 0xFF231C26;
    private static final int TROUGH_FILL = 0xFF2F2A34;

    // ── 内容色 ──────────────────────────────────────────────────────────────
    /** 杂酚油：暗琥珀，三层（底 / 中 / 液面高光）。 */
    private static final int OIL_BODY = 0xFF5A3A16;
    private static final int OIL_MID = 0xFF8A5A22;
    private static final int OIL_TOP = 0xFFC79A5A;
    /** 能量：红（与固化机同色）。 */
    private static final int FE_BODY = 0xFFC62C2C;

    public ElectrodePressScreen(ElectrodePressMenu menu, Inventory inventory, Component title) {
        super(menu, inventory, title);
        this.imageWidth = W;
        this.imageHeight = H;
    }

    private static ResourceLocation id(String path) {
        return ResourceLocation.fromNamespaceAndPath(NS, path);
    }

    // ── 背景 ────────────────────────────────────────────────────────────────
    @Override
    protected void renderBg(GuiGraphics graphics, float partialTick, int mouseX, int mouseY) {
        int x = this.leftPos;
        int y = this.topPos;

        graphics.blit(PANEL, x, y, 0, 0, W, H, W, H);

        // 标题下的原版分隔线（两层：深线 + 高光），与装配机一致
        graphics.fill(x + 6, y + 14, x + 170, y + 15, 0xFF8B8B8B);
        graphics.fill(x + 6, y + 15, x + 170, y + 16, 0xFFFFFFFF);

        for (Slot slot : this.menu.slots) {
            graphics.blit(SLOT, x + slot.x - 1, y + slot.y - 1, 0, 0, 18, 18, 18, 18);
        }

        this.renderTank(graphics, x, y, mouseX, mouseY);
        this.renderEnergy(graphics, x, y, mouseX, mouseY);
        this.renderArrow(graphics, x, y);
    }

    private void renderArrow(GuiGraphics graphics, int x, int y) {
        int ax = x + ARROW_X;
        int ay = y + ARROW_Y;
        graphics.blit(ARROW_EMPTY, ax, ay, 0, 0, 20, 20, 20, 20);

        int max = Math.max(1, this.menu.value(ElectrodePressBlockEntity.DATA_MAX_PROGRESS));
        int percent = Mth.clamp(this.menu.value(ElectrodePressBlockEntity.DATA_PROGRESS) * 100 / max, 0, 100);
        int w = 20 * percent / 100;
        if (w > 0) {
            graphics.blit(ARROW_FULL, ax, ay, 0, 0, w, 20, 20, 20);
        }
    }

    private void renderTank(GuiGraphics graphics, int x, int y, int mouseX, int mouseY) {
        int tx = x + TANK_X;
        int ty = y + TANK_Y;
        trough(graphics, tx, ty, TANK_W, TANK_H);

        int capacity = Math.max(1, this.menu.value(ElectrodePressBlockEntity.DATA_FLUID_CAP));
        int inner = TANK_H - 4;
        int filled = inner * Mth.clamp(this.menu.value(ElectrodePressBlockEntity.DATA_FLUID), 0, capacity) / capacity;
        if (filled > 0) {
            int top = ty + 2 + (inner - filled);
            graphics.fill(tx + 2, top, tx + TANK_W - 2, ty + 2 + inner, OIL_BODY);
            graphics.fill(tx + 2, top, tx + TANK_W - 2, top + filled / 3 + 1, OIL_MID);
            graphics.fill(tx + 2, top, tx + TANK_W - 2, top + 1, OIL_TOP);
        }

        if (hovering(mouseX, mouseY, tx, ty, TANK_W, TANK_H)) {
            outline(graphics, tx - 1, ty - 1, TANK_W + 2, TANK_H + 2, 0xFFFFFFFF);
        }
    }

    private void renderEnergy(GuiGraphics graphics, int x, int y, int mouseX, int mouseY) {
        int ex = x + FE_X;
        int ey = y + FE_Y;
        trough(graphics, ex, ey, FE_W, FE_H);

        int capacity = Math.max(1, this.menu.value(ElectrodePressBlockEntity.DATA_ENERGY_CAP));
        int inner = FE_H - 4;
        int filled = inner * Mth.clamp(this.menu.value(ElectrodePressBlockEntity.DATA_ENERGY), 0, capacity) / capacity;
        if (filled > 0) {
            int top = ey + 2 + (inner - filled);
            graphics.fill(ex + 2, top, ex + FE_W - 2, ey + 2 + inner, FE_BODY);
        }

        if (hovering(mouseX, mouseY, ex, ey, FE_W, FE_H)) {
            outline(graphics, ex - 1, ey - 1, FE_W + 2, FE_H + 2, 0xFFFFFFFF);
        }
    }

    /** 与装配机一致的凹槽：外 1px 深色、内 1px 过渡、底面深紫灰。 */
    private static void trough(GuiGraphics graphics, int x, int y, int w, int h) {
        graphics.fill(x, y, x + w, y + h, TROUGH_OUTLINE);
        graphics.fill(x + 1, y + 1, x + w - 1, y + h - 1, TROUGH_RING);
        graphics.fill(x + 2, y + 2, x + w - 2, y + h - 2, TROUGH_FILL);
    }

    private static void outline(GuiGraphics graphics, int x, int y, int w, int h, int color) {
        graphics.fill(x, y, x + w, y + 1, color);
        graphics.fill(x, y + h - 1, x + w, y + h, color);
        graphics.fill(x, y, x + 1, y + h, color);
        graphics.fill(x + w - 1, y, x + w, y + h, color);
    }

    private static boolean hovering(int mouseX, int mouseY, int x, int y, int w, int h) {
        return mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + h;
    }

    // ── 文字 ────────────────────────────────────────────────────────────────
    @Override
    protected void renderLabels(GuiGraphics graphics, int mouseX, int mouseY) {
        graphics.drawString(this.font, this.title, 6, 3, INK, false);

        String key = switch (this.menu.value(ElectrodePressBlockEntity.DATA_STATE)) {
            case ElectrodePressBlockEntity.STATE_WORKING -> "working";
            case ElectrodePressBlockEntity.STATE_NO_POWER -> "no_power";
            case ElectrodePressBlockEntity.STATE_NO_INPUT -> "no_input";
            case ElectrodePressBlockEntity.STATE_NO_MOLD -> "no_mold";
            case ElectrodePressBlockEntity.STATE_OUTPUT_FULL -> "output_full";
            default -> "idle";
        };
        graphics.drawString(this.font,
                Component.translatable("gui.new_horizoncore.electrode_press." + key),
                STATUS_X, STATUS_Y, INK, false);

        // 进度百分比画在箭头正下方（装配机同款做法）
        int max = Math.max(1, this.menu.value(ElectrodePressBlockEntity.DATA_MAX_PROGRESS));
        String pct = Mth.clamp(this.menu.value(ElectrodePressBlockEntity.DATA_PROGRESS) * 100 / max, 0, 100) + "%";
        graphics.drawString(this.font, pct,
                ARROW_X + (20 - this.font.width(pct)) / 2, ARROW_Y + 22, INK_DIM, false);

        graphics.drawString(this.font, this.playerInventoryTitle, 8, INV_TITLE_Y, INK, false);
    }

    // ── 悬停读数 ────────────────────────────────────────────────────────────
    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
        super.render(graphics, mouseX, mouseY, partialTick);

        if (hovering(mouseX, mouseY, this.leftPos + TANK_X, this.topPos + TANK_Y, TANK_W, TANK_H)) {
            graphics.renderTooltip(this.font,
                    Component.translatable("gui.new_horizoncore.electrode_press.tank",
                            this.menu.value(ElectrodePressBlockEntity.DATA_FLUID),
                            this.menu.value(ElectrodePressBlockEntity.DATA_FLUID_CAP)),
                    mouseX, mouseY);
        } else if (hovering(mouseX, mouseY, this.leftPos + FE_X, this.topPos + FE_Y, FE_W, FE_H)) {
            graphics.renderTooltip(this.font,
                    Component.translatable("gui.new_horizoncore.electrode_press.power",
                            this.menu.value(ElectrodePressBlockEntity.DATA_ENERGY),
                            this.menu.value(ElectrodePressBlockEntity.DATA_ENERGY_CAP)),
                    mouseX, mouseY);
        }
    }
}
