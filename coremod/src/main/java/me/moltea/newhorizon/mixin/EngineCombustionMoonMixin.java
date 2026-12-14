package me.moltea.newhorizon.mixin;

import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import me.moltea.newhorizon.mbd.LunarGeneratorGuard;
import net.minecraft.resources.ResourceLocation;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * 基础内燃机（{@code new_horizoncore:basic_combustion_engine}）月球禁用。
 *
 * <p>内燃机是 MBD2 配方机，运行入口是所有配方机共用的 {@link RecipeLogic#serverTick()}。
 * 本 mixin 在开头先判断「配方类型是不是 engine_combustion」，只有内燃机才继续查维度，
 * 其它 MBD2 机器（尤其白名单的太阳能阵列 / 再生燃料电池 / 蒸汽一套 / 真空燃烧器）
 * 一律立即放行，绝不误伤。</p>
 *
 * <p>命中且位于月球时 cancel 本次 tick：不搜配方、不推进、不烧燃料、不产出 FE；
 * 并给放置者发红字（带冷却）。</p>
 */
@Mixin(RecipeLogic.class)
public abstract class EngineCombustionMoonMixin {

    private static final ResourceLocation ENGINE_COMBUSTION =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "engine_combustion");

    @Inject(method = "serverTick", at = @At("HEAD"), cancellable = true)
    private void newHorizon$blockCombustionEngineOnMoon(CallbackInfo ci) {
        RecipeLogic self = (RecipeLogic) (Object) this;
        MBDRecipeType type = self.getRecipeType();
        if (type == null || !ENGINE_COMBUSTION.equals(type.getRegistryName())) {
            return;
        }
        if (!LunarGeneratorGuard.isMoon(self.machine.getLevel())) {
            return;
        }
        LunarGeneratorGuard.warnOwner(self.machine.getHolder());
        ci.cancel();
    }
}
