package me.moltea.newhorizon.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import me.moltea.unbound.machine.Mark;
import me.moltea.unbound.machine.air.OxygenTankBlockEntity;

/**
 * MK1 氧气罐（方块 unbound:oxygen_tank_mk1）容量 50k → 80k。
 *
 * <p>unbound 的 mk1~mk4 共用同一个 OxygenTankBlockEntity 类，
 * 容量由 AirDeviceBlockEntity.tank() = baseTank() × mark.power × 升级系数 计算，
 * Mark.power 分别为 MK1=1 / MK2=2 / MK3=4 / MK4=8，故 baseTank=50000 对应
 * 50k/100k/200k/400k。若直接改 baseTank 常量会连带放大 mk2~mk4，
 * 这里只在 mark==MK1（power=1）时把返回值改成 80000，其余档位原样。
 *
 * <p>注入 {@code baseTank()} 的 RETURN 而非 {@code tank()}，是为了让 reserve 容量
 * （reserve() 里同样用 baseTank × power）与 GUI 显示值同步为 80k，不出现容量/显示打架。
 */
@Mixin(OxygenTankBlockEntity.class)
public abstract class OxygenTankMk1CapacityMixin {

    @Inject(method = "baseTank()I", at = @At("RETURN"), cancellable = true)
    private void nhMk1Tank80k(CallbackInfoReturnable<Integer> cir) {
        Mark mark = ((me.moltea.unbound.machine.DeviceBlockEntity) (Object) this).mark();
        if (mark == Mark.MK1) {
            cir.setReturnValue(80000);
        }
    }
}
