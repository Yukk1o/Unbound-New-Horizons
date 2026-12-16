package me.moltea.newhorizon.mixin;

import blusunrize.immersiveengineering.common.blocks.metal.FluidPumpBlockEntity;
import me.moltea.newhorizon.mbd.LunarGeneratorGuard;
import net.minecraft.ChatFormatting;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Immersive Engineering 流体泵（{@code immersiveengineering:fluid_pump}）月球禁用。
 *
 * <p>用户定稿（2026-12-16）：月球真空环境不允许 IE 水泵从世界抽流体。
 * 拦在 {@link FluidPumpBlockEntity#tickServer()} 开头，只在 {@code unbound:moon}
 * 维度 cancel——泵不搜流体、不抽取、不耗电、不输出；其它维度完全原样。</p>
 *
 * <p>泵是 2 格高多方块（底座 + dummy 顶部），真正工作的是底座 BE；
 * tickServer 只在非 dummy 上跑抽取，注入点正是这里。命中时给放置者发红字
 * （文案专用「真空环境无法使用水泵！」，复用 {@link LunarGeneratorGuard} 的
 * 定位 + 冷却，避免每 tick 刷屏）。</p>
 */
@Mixin(FluidPumpBlockEntity.class)
public abstract class FluidPumpMoonMixin {

    private static final Component PUMP_MESSAGE =
            Component.literal("真空环境无法使用水泵！").withStyle(ChatFormatting.RED);

    @Inject(method = "tickServer", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockFluidPumpOnMoon(CallbackInfo ci) {
        FluidPumpBlockEntity self = (FluidPumpBlockEntity) (Object) this;
        if (!LunarGeneratorGuard.isMoon(self.getLevel())) {
            return;
        }
        LunarGeneratorGuard.warnOwner(self, PUMP_MESSAGE);
        ci.cancel();
    }
}
