package me.moltea.newhorizon.mixin;

import me.moltea.newhorizon.mbd.LunarGeneratorGuard;
import me.moltea.unbound.machine.device.CoalGeneratorBlockEntity;
import me.moltea.unbound.machine.device.GravityGeneratorBlockEntity;
import net.minecraft.server.level.ServerLevel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * UNBOUND 原生发电机月球禁用：燃煤发电机 + 重力发电机（用户点名的两台）。
 *
 * <p>拦在 {@code work(ServerLevel)} 开头返回 false：本 tick 不做功、不发电；
 * 并给放置者发红字（带冷却）。其它维度完全原样。</p>
 *
 * <p>注意只混这两台具体类，UNBOUND 其它机器（含各类耗能设备）一概不碰。</p>
 */
@Mixin(CoalGeneratorBlockEntity.class)
abstract class UnboundCoalGeneratorMoonMixin {

    @Inject(method = "work", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockCoalGeneratorOnMoon(ServerLevel level,
                                                     CallbackInfoReturnable<Boolean> cir) {
        if (!LunarGeneratorGuard.isMoon(level)) {
            return;
        }
        LunarGeneratorGuard.warnOwner((CoalGeneratorBlockEntity) (Object) this);
        cir.setReturnValue(false);
    }
}

@Mixin(GravityGeneratorBlockEntity.class)
abstract class UnboundGravityGeneratorMoonMixin {

    @Inject(method = "work", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockGravityGeneratorOnMoon(ServerLevel level,
                                                        CallbackInfoReturnable<Boolean> cir) {
        if (!LunarGeneratorGuard.isMoon(level)) {
            return;
        }
        LunarGeneratorGuard.warnOwner((GravityGeneratorBlockEntity) (Object) this);
        cir.setReturnValue(false);
    }
}
