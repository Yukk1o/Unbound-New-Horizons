package me.moltea.newhorizon.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import me.moltea.newhorizon.item.ElectricChainsawItem;
import me.moltea.newhorizon.item.ElectricDrillItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 电动钻头 / 电动链锯：电量耗尽时挖掘速度归零（挖不动），但仍可被 FE 充电续用。
 *
 * <p>1.21.1 的挖掘速度由 Tool 组件决定（{@code Item.getDestroySpeed} 读 Tool 组件），
 * 普通覆写无效，故在 {@code Item.getDestroySpeed(ItemStack, BlockState)} 的 RETURN 处
 * 注入：手持电动钻头/链锯且电量为 0 时，把返回值改成 0（进度条纹丝不动）。
 *
 * <p>注意：只对 ElectricDrillItem / ElectricChainsawItem 生效，其他工具完全不受影响。
 */
@Mixin(Item.class)
public abstract class ElectricDrillSpeedMixin {

    @Inject(method = "getDestroySpeed(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/level/block/state/BlockState;)F",
            at = @At("RETURN"), cancellable = true)
    private void ubDrillZeroSpeedWhenEmpty(ItemStack stack, BlockState state,
                                            CallbackInfoReturnable<Float> cir) {
        if (!(stack.getItem() instanceof ElectricDrillItem)
                && !(stack.getItem() instanceof ElectricChainsawItem)) {
            return;
        }
        boolean depleted = (stack.getItem() instanceof ElectricDrillItem
                && ElectricDrillItem.getCharge(stack) <= 0)
                || (stack.getItem() instanceof ElectricChainsawItem
                && ElectricChainsawItem.getCharge(stack) <= 0);
        if (depleted) {
            cir.setReturnValue(0.0F);
        }
    }
}
