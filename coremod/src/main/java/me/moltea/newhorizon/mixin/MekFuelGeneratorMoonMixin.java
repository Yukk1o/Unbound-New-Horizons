package me.moltea.newhorizon.mixin;

import me.moltea.newhorizon.mbd.LunarGeneratorGuard;
import mekanism.generators.common.tile.TileEntityGasGenerator;
import mekanism.generators.common.tile.TileEntityHeatGenerator;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Mekanism 燃料发电机月球禁用：只拦燃气发电（GasGenerator）与热能发电（HeatGenerator）。
 *
 * <p>太阳能 / 先进太阳能 / 风能 / 生物能 / 裂变 / 聚变 / 汽轮机一概不碰
 * （它们不继承这两个类，用户明确「特殊发电机、太阳能放行」）。</p>
 *
 * <p>拦在 {@code onUpdateServer()} 开头返回 false：本 tick 不烧燃料、不发电；
 * 并给放置者发红字（带冷却）。其它维度完全原样。</p>
 */
@Mixin(TileEntityGasGenerator.class)
abstract class MekGasGeneratorMoonMixin {

    @Inject(method = "onUpdateServer", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockGasGeneratorOnMoon(CallbackInfoReturnable<Boolean> cir) {
        if (!LunarGeneratorGuard.isMoon(((TileEntityGasGenerator) (Object) this).getLevel())) {
            return;
        }
        LunarGeneratorGuard.warnOwner((TileEntityGasGenerator) (Object) this);
        cir.setReturnValue(false);
    }
}

@Mixin(TileEntityHeatGenerator.class)
abstract class MekHeatGeneratorMoonMixin {

    @Inject(method = "onUpdateServer", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockHeatGeneratorOnMoon(CallbackInfoReturnable<Boolean> cir) {
        if (!LunarGeneratorGuard.isMoon(((TileEntityHeatGenerator) (Object) this).getLevel())) {
            return;
        }
        LunarGeneratorGuard.warnOwner((TileEntityHeatGenerator) (Object) this);
        cir.setReturnValue(false);
    }
}
