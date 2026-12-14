package me.moltea.newhorizon.mixin;

import liedge.ltxindustries.blockentity.DigitalGardenBlockEntity;
import liedge.ltxindustries.blockentity.template.BaseRecipeMachineBlockEntity;
import me.moltea.unbound.life.AirZones;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * LTX 园艺机（{@code ltxi:digital_garden}）月球环境限制。
 *
 * <p><b>只拦这一台机器</b>：目标混在 LTX 所有配方机器共用的
 * {@link BaseRecipeMachineBlockEntity#tickServer} 上，但注入开头先用
 * {@code instanceof DigitalGardenBlockEntity} 过滤，其他 LTX 机器完全不受影响。</p>
 *
 * <p><b>规则</b>：只有当机器在 UNBOUND 的 MOON 维度（{@code unbound:moon}）
 * 且不在月球基地空气区内时，才取消本次 tick（配方不检查、不推进、不耗电、不产出）。
 * 其他维度一律放行；核心舱/走廊的 {@link HabitatLifeSupport} 空气区覆盖到机器时放行。</p>
 *
 * <p>空气区直接读 UNBOUND 原生 {@link AirZones#covers(ServerLevel, Vec3)}，
 * 与玩家免宇航服判定同源：基地成型 + 维生配方在跑 + 门关着才有空气区；
 * 门一开 / 断电 / 缺料空气区消失，园艺机随之停机（见 HabitatLifeSupport）。</p>
 */
@Mixin(BaseRecipeMachineBlockEntity.class)
public abstract class DigitalGardenMoonMixin {

    private static final ResourceLocation MOON =
            ResourceLocation.fromNamespaceAndPath("unbound", "moon");

    @Inject(method = "tickServer", at = @At("HEAD"), cancellable = true)
    private void newHorizon$requireMoonHabitat(ServerLevel level, BlockPos pos,
                                               BlockState state, CallbackInfo ci) {
        // 只针对 LTX 园艺机，其他 LTX 机器一律不碰
        if (!((Object) this instanceof DigitalGardenBlockEntity)) {
            return;
        }
        // 非月球维度：维持原版行为
        if (!MOON.equals(level.dimension().location())) {
            return;
        }
        // 在核心舱 / 走廊空气区内：放行。
        // 注意 Rooms.flood-fill 只把「空气格」写进 Room.cells，机器自身方块不在集合里，
        // 所以必须查机器 6 邻（机器放进房间后周围必然有空气格），否则基地内也会被误判。
        AirZones zones = AirZones.of(level);
        for (Direction dir : Direction.values()) {
            BlockPos n = pos.relative(dir);
            Vec3 center = new Vec3(n.getX() + 0.5D, n.getY() + 0.5D, n.getZ() + 0.5D);
            if (zones.covers(level, center)) {
                return;
            }
        }
        // 月球表面且不在基地内：立即停掉配方（不推进、不产出、不耗电）
        ((BaseRecipeMachineBlockEntity<?, ?>) (Object) this).setCrafting(false);
        ci.cancel();
    }
}
