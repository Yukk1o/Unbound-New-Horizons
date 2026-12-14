package me.moltea.newhorizon.mixin;

import dev.aaronhowser.mods.excessive_utilities.block_entity.base.generator.GeneratorBlockEntity;
import me.moltea.newhorizon.mbd.LunarGeneratorGuard;
import net.minecraft.server.level.ServerLevel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Excessive Utilities 燃料发电机月球禁用。
 *
 * <p>拦在 {@link GeneratorBlockEntity#serverTick}（所有 EU 燃料发电机的公共基类），
 * 只作用于 {@code unbound:moon}；其它维度完全原样。月球上直接 cancel 本次 tick，
 * 机器不烧燃料、不发电；并给放置者发红字（带冷却）。</p>
 *
 * <p>彩虹发电机（RainbowGeneratorBlockEntity）虽然也继承本基类，但它是玩家网络
 * 聚合装置、非燃料发电，用户明确「特殊发电机放行」。它覆写了 serverTick，
 * 本 mixin 注入的是基类方法体，覆写后不会走到这里，故天然不受影响。</p>
 */
@Mixin(GeneratorBlockEntity.class)
public abstract class EuGeneratorMoonMixin {

    @Inject(method = "serverTick", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockFuelGeneratorOnMoon(ServerLevel level, CallbackInfo ci) {
        if (!LunarGeneratorGuard.isMoon(level)) {
            return;
        }
        LunarGeneratorGuard.warnOwner((GeneratorBlockEntity) (Object) this);
        ci.cancel();
    }
}
