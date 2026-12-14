package me.moltea.newhorizon.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import me.moltea.newhorizon.item.ElectricChainsawItem;
import me.moltea.newhorizon.item.ElectricDrillItem;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.world.item.ItemStack;

/**
 * 电动钻头 / 电动链锯：在物品栏图标上绘制第二条耐久条（电量条）。
 *
 * <p>原版耐久条画在 x+2, y+13，宽 13、高 2（见 GuiGraphics.renderItemDecorations）。
 * 本 mixin 在方法尾部为电动钻头/链锯额外画一条电量条在 x+2, y+11（上方错开 2px）：
 * <ul>
 *   <li>锯头/钻头耐久 = 原版原生条（damage）——位置不变</li>
 *   <li>电量 = 新增条（青→橙→红）——Charge / chargeUses</li>
 * </ul>
 *
 * <p>只在物理客户端加载（client mixin），不影响其他物品。
 */
@Mixin(GuiGraphics.class)
public abstract class ElectricDrillBarMixin {

    @Inject(method = "renderItemDecorations(Lnet/minecraft/client/gui/Font;Lnet/minecraft/world/item/ItemStack;IILjava/lang/String;)V",
            at = @At("TAIL"))
    private void ubDrillDrawChargeBar(Font font, ItemStack stack, int x, int y,
                                      String countText, CallbackInfo ci) {
        if (stack.isEmpty()) {
            return;
        }
        boolean isDrill = stack.getItem() instanceof ElectricDrillItem;
        boolean isSaw = stack.getItem() instanceof ElectricChainsawItem;
        if (!isDrill && !isSaw) {
            return;
        }
        int charge = isDrill ? ElectricDrillItem.getCharge(stack)
                : ElectricChainsawItem.getCharge(stack);
        int max = isDrill ? ElectricDrillItem.getMaxCharge(stack)
                : ElectricChainsawItem.getMaxCharge(stack);
        if (max <= 0) {
            return;
        }

        int x0 = x + 2;
        int y0 = y + 11;      // 原生耐久条在 y+13，本条在其上方
        int fullWidth = 13;

        // 底（黑）
        ((GuiGraphics) (Object) this).fill(RenderType.guiOverlay(),
                x0, y0, x0 + fullWidth, y0 + 2, 0xFF000000);
        // 电量比例
        int w = Math.round(fullWidth * (charge / (float) max));
        if (w > 0) {
            float ratio = charge / (float) max;
            int color = ratio > 0.5F ? 0xFF3ECFDC   // 青：充足
                    : (ratio > 0.2F ? 0xFFE0A93C   // 橙：偏低
                    : 0xFFD9534F);                  // 红：快空
            ((GuiGraphics) (Object) this).fill(RenderType.guiOverlay(),
                    x0, y0, x0 + w, y0 + 1, color);
        }
    }
}
