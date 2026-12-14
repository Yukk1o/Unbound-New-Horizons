package me.moltea.newhorizon.block;

import javax.annotation.Nullable;

import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.capabilities.Capabilities;
import net.neoforged.neoforge.capabilities.RegisterCapabilitiesEvent;
import net.neoforged.neoforge.energy.IEnergyStorage;

/**
 * 可导电机器外壳 —— 纯能量中转（导管）。
 *
 * <p><b>零改动原则</b>：三个外壳沿用原方块 / 原物品 id（{@code kubejs:modern_machine_casing}、
 * {@code kubejs:elite_machine_casing}、{@code new_horizoncore:elite_high_casing}），
 * 不新增方块、不加 BlockEntity、不碰 KubeJS 注册脚本 —— 因此所有引用这些 id 的配方、
 * 多方块结构、战利品表、语言文件<b>一个字节都不用改</b>。这里只通过 {@code registerBlock}
 * 给这三个已存在的方块挂上标准 FE 能力。
 *
 * <p><b>不存电</b>：能力是无状态的 —— {@code receiveEnergy} 收到多少，当场推给相邻 6 面中
 * 能接收能量的方块 / 管道（跳过来的一面），推不出去的就返回 0（源头不会因它而掉电），
 * 内部没有任何缓冲，重启无残留。电从一面进、另一面出，与移动电池的「无耗电设备不掉电」
 * 语义一致。
 *
 * <p>三档吞吐上限（单次 receiveEnergy 的转发上限）：
 * 现代化 8192、高级现代化 32768、精英高端 131072 FE/t。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class ConductiveCasing {

    private static final ResourceLocation ID_MODERN =
            ResourceLocation.parse("kubejs:modern_machine_casing");
    private static final ResourceLocation ID_ELITE =
            ResourceLocation.parse("kubejs:elite_machine_casing");
    private static final ResourceLocation ID_HIGH =
            ResourceLocation.parse("new_horizoncore:elite_high_casing");

    private static final int CAP_MODERN = 8192;
    private static final int CAP_ELITE = 32768;
    private static final int CAP_HIGH = 131072;

    @SubscribeEvent
    public static void register(RegisterCapabilitiesEvent event) {
        bind(event, ID_MODERN, CAP_MODERN);
        bind(event, ID_ELITE, CAP_ELITE);
        bind(event, ID_HIGH, CAP_HIGH);
    }

    private static void bind(RegisterCapabilitiesEvent event, ResourceLocation id, int capacity) {
        Block block = BuiltInRegistries.BLOCK.get(id);
        if (block == null || block == Blocks.AIR) {
            NewHorizonCore.LOG.warn("[导电外壳] 未找到方块 {}，跳过能力注册（KubeJS 方块需完整重启后才存在）", id);
            return;
        }
        event.registerBlock(Capabilities.EnergyStorage.BLOCK,
                (level, pos, state, be, side) -> storage(level, pos, side, capacity),
                block);
        NewHorizonCore.LOG.info("[导电外壳] {} 已挂 FE 能力，吞吐 {} FE/t", id, capacity);
    }

    /** 无状态中转能力：收到即转发，自身不留存。 */
    private static IEnergyStorage storage(Level level, BlockPos pos, @Nullable Direction context, int capacity) {
        return new IEnergyStorage() {
            @Override
            public int receiveEnergy(int maxReceive, boolean simulate) {
                if (maxReceive <= 0 || level == null) {
                    return 0;
                }
                int budget = Math.min(maxReceive, capacity);
                int forwarded = 0;
                for (Direction side : Direction.values()) {
                    if (forwarded >= budget) {
                        break;
                    }
                    // 不把电送回来的一面，避免与来源管道形成来回震荡
                    if (context != null && side == context) {
                        continue;
                    }
                    BlockPos neighbor = pos.relative(side);
                    IEnergyStorage target =
                            level.getCapability(Capabilities.EnergyStorage.BLOCK, neighbor, side.getOpposite());
                    if (target == null || !target.canReceive()) {
                        continue;
                    }
                    int accepted = target.receiveEnergy(budget - forwarded, simulate);
                    if (accepted > 0) {
                        forwarded += accepted;
                    }
                }
                return forwarded;
            }

            @Override
            public int extractEnergy(int maxExtract, boolean simulate) {
                return 0; // 纯中转，没有可拉取的库存
            }

            @Override
            public int getEnergyStored() {
                return 0; // 对外永远显示为 0：不存电
            }

            @Override
            public int getMaxEnergyStored() {
                return capacity;
            }

            @Override
            public boolean canExtract() {
                return false;
            }

            @Override
            public boolean canReceive() {
                return true;
            }
        };
    }

    private ConductiveCasing() {
    }
}
