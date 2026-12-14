package me.moltea.newhorizon.mixin;

import java.util.function.Consumer;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import me.moltea.newhorizon.item.ElectricChainsawItem;
import me.moltea.newhorizon.item.ElectricDrillItem;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/**
 * 电动钻头 / 电动链锯：锯头耐久归零（工具损坏）时<b>必定</b>返还一枚对应电动单元。
 *
 * <p>拦截 Neoforge 补丁版 {@code ItemStack.hurtAndBreak(int, ServerLevel, LivingEntity, Consumer)}：
 * 原版 ServerPlayer 重载会转发到此 LivingEntity 重载，故这是所有玩家挖掘/攻击损耗的汇聚点。
 *
 * <p><b>为什么改掉旧的 HEAD 预测方案</b>：旧方案在 HEAD 用 {@code damage + amount >= max}
 * 预测是否会碎，但 {@code Item.damageItem} 与「耐久」附魔会改变真实扣减值，预测可能落空
 * （该返没返 / 不该返却返）。现在改为在字节码里 {@code shrink(1)} 执行前注入 —— 此处原版
 * 已经把 {@code getItem()} 存进局部变量 6（碎之前的确切物品），且已判定损坏成立。
 * 直接把这个确切 Item 交给 {@link ElectricDrillItem#refundOnRealBreak(Item, LivingEntity)} 与
 * {@link ElectricChainsawItem#refundOnRealBreak(Item, LivingEntity)}（各自只处理自己的工具），
 * 只要工具真的碎了就一定返还，附魔/其他 mod 改动 amount 都不影响。
 */
@Mixin(ItemStack.class)
public abstract class ElectricDrillItemStackMixin {

    @Inject(
            method = "hurtAndBreak(ILnet/minecraft/server/level/ServerLevel;Lnet/minecraft/world/entity/LivingEntity;Ljava/util/function/Consumer;)V",
            at = @At(
                    value = "INVOKE",
                    target = "Lnet/minecraft/world/item/ItemStack;shrink(I)V",
                    shift = At.Shift.BEFORE
            )
    )
    private void ubDrillRefundOnRealBreak(int amount, ServerLevel level, LivingEntity entity,
                                          Consumer<Item> onBreak, CallbackInfo ci) {
        // 此刻 stack 尚未 shrink，getItem() 仍是碎掉的那把工具本体。
        ItemStack self = (ItemStack) (Object) this;
        ElectricDrillItem.refundOnRealBreak(self.getItem(), entity);
        ElectricChainsawItem.refundOnRealBreak(self.getItem(), entity);
    }
}
