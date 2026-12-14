package me.moltea.newhorizon.mbd;

import java.util.Collection;
import java.util.List;

import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockState;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;

import it.unimi.dsi.fastutil.longs.LongIterator;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import me.moltea.newhorizon.block.RotorBlockEntity;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;

/**
 * 汽轮机转子的「主控 → 13 格转子方块」驱动。
 *
 * <p>要解决的问题：转子是普通方块（不是 MBD 的机器部件），它自己不知道机器在哪、
 * 也不知道机器转不转。所以由主控的 trait 主动点名：
 * <ol>
 *   <li>{@link #scan} 拿到这台机器<b>实际结构里</b>所有转子方块的坐标（并推断轴向）；</li>
 *   <li>{@link #paint} 每 tick 把这些方块的方块实体刷一遍（认领 + 目标转速 + 心跳）。</li>
 * </ol>
 *
 * <p>坐标不是靠「扫一个大方盒」猜的，而是直接问 MBD2 的 pattern：
 * {@code BlockPattern#collectTrackedPositions(controllerPos, facing)} 会按<b>同一条
 * setActualRelativeOffset 映射</b>把 pattern 里每个非 any 位置换算成世界坐标——也就是
 * 结构校验时用的同一套坐标，不会差一格。再用「这一格的方块是不是 csp_rotor」过滤，
 * 就算 facing 猜错也只会扫出空集，不会误伤别的机器。
 */
public final class CspRotorDrive {

    /**
     * 转子额定转速（度 / tick）：3°/tick = 60°/s，6 秒一圈。
     *
     * <p>不能更快：18 片叶片每片只占 20°，2°/帧 往上就会频闪（看上去像倒转或静止）。
     */
    public static final float SPEED = 3.0F;

    /** 折算成 RPM 仅用于注释：3°/tick ≈ 10 rpm（真实汽轮机是 3000，游戏里只能取「看得清」的值）。 */
    public static final double RPM = SPEED * 20.0D / 360.0D * 60.0D;

    private static final ResourceLocation ROTOR_ID =
            ResourceLocation.fromNamespaceAndPath(me.moltea.newhorizon.NewHorizonCore.MODID, "csp_rotor");

    private CspRotorDrive() {
    }

    /**
     * 扫出这台机器结构里的所有转子方块。
     *
     * @param out 结果写进这里（先清空）
     * @return 转轴方向；没找到转子返回 {@code null}
     */
    public static Direction.Axis scan(Level level, MBDMultiblockMachine machine, List<BlockPos> out) {
        out.clear();
        final BlockPattern pattern = machine.getPattern();
        if (pattern == null) {
            return null;
        }
        final Block rotor = BuiltInRegistries.BLOCK.get(ROTOR_ID);
        for (Direction facing : candidates(machine)) {
            if (facing == null) {
                continue;
            }
            final LongOpenHashSet tracked;
            try {
                tracked = pattern.collectTrackedPositions(machine.getPos(), facing);
            } catch (Throwable ignored) {
                continue;
            }
            final LongIterator it = tracked.longIterator();
            while (it.hasNext()) {
                final BlockPos pos = BlockPos.of(it.nextLong());
                if (level.getBlockState(pos).is(rotor) && !out.contains(pos)) {
                    out.add(pos);
                }
            }
            if (!out.isEmpty()) {
                break;
            }
        }
        return out.isEmpty() ? null : axisOf(out);
    }

    /** 认领 + 刷转速（{@code spin} 为 0 表示停机，会被客户端缓动滑停）。 */
    public static void paint(Level level, Collection<BlockPos> rotors, Direction.Axis axis, float spin) {
        for (BlockPos pos : rotors) {
            if (level.getBlockEntity(pos) instanceof RotorBlockEntity rotor) {
                rotor.assemble(axis);
                rotor.serve(spin);
            }
        }
    }

    /** 结构散了：全部退回普通方块外观。 */
    public static void release(Level level, Collection<BlockPos> rotors) {
        for (BlockPos pos : rotors) {
            if (level.getBlockEntity(pos) instanceof RotorBlockEntity rotor) {
                rotor.disassemble();
            }
        }
    }

    // ---------------- 内部 ----------------

    /**
     * 结构校验可能用过的朝向，按可信度排序去重。
     *
     * <p>{@code getCheckingFacing()} 是最近一次校验真正用的朝向（最准）；
     * 拿不到就退到控制器正面及其反向——非 Y 轴朝向的结构只用得到这两个。
     */
    private static Direction[] candidates(MBDMultiblockMachine machine) {
        final MultiblockState state = machine.getMultiblockState();
        final Direction checking = state == null ? null : state.getCheckingFacing();
        final Direction front = machine.getFrontFacing().orElse(null);
        if (front == null) {
            return new Direction[]{checking};
        }
        return new Direction[]{checking, front, front.getOpposite()};
    }

    /** 展开最大的那个轴就是转轴（13 格一条，另外两轴只有 1 格）。 */
    private static Direction.Axis axisOf(List<BlockPos> rotors) {
        int minX = Integer.MAX_VALUE;
        int maxX = Integer.MIN_VALUE;
        int minY = Integer.MAX_VALUE;
        int maxY = Integer.MIN_VALUE;
        int minZ = Integer.MAX_VALUE;
        int maxZ = Integer.MIN_VALUE;
        for (BlockPos p : rotors) {
            minX = Math.min(minX, p.getX());
            maxX = Math.max(maxX, p.getX());
            minY = Math.min(minY, p.getY());
            maxY = Math.max(maxY, p.getY());
            minZ = Math.min(minZ, p.getZ());
            maxZ = Math.max(maxZ, p.getZ());
        }
        final int dx = maxX - minX;
        final int dy = maxY - minY;
        final int dz = maxZ - minZ;
        if (dy >= dx && dy >= dz) {
            return Direction.Axis.Y;
        }
        return dz >= dx ? Direction.Axis.Z : Direction.Axis.X;
    }
}
