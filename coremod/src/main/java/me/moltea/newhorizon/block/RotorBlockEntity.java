package me.moltea.newhorizon.block;

import me.moltea.newhorizon.registry.NHBlockEntities;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.protocol.game.ClientboundBlockEntityDataPacket;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 转子方块的方块实体：只存一个「转速」和一点时间状态。
 *
 * <p>同步策略：**只同步目标转速 {@code spin}，不同步角度**。
 * 客户端自己按转速积分角度（每 tick 累加 + 渲染时按 partialTick 插值），
 * 所以 60fps / 30fps 都是顺滑的，而网络包只在「开机 / 停机」两个时刻发一次。
 *
 * <p>心跳：主控（{@code CspTurbineMachine.HeatTrait}）每 tick 调 {@link #serve} 刷新
 * {@code ping}。如果主控没了或结构散了（超过 {@link #PING_TIMEOUT} tick 没动静），
 * 转子自己退回未成型外观，不会留下一个「永远定格在 3D、但不转」的空壳。
 */
public class RotorBlockEntity extends BlockEntity {

    /** 心跳超时（tick）：5 秒没被主控点名就自己卸下 3D。 */
    private static final long PING_TIMEOUT = 100L;
    /** 客户端转速趋近目标的缓动系数（0~1，每 tick）。 */
    private static final float EASE = 0.06F;

    /** 目标角速度（度 / tick）：服务器写，客户端读。 */
    private float spin;
    /** 客户端当前角速度（度 / tick）。 */
    private float speed;
    /** 客户端累计转角（度）。 */
    private float angle;
    /** 服务器心跳：最后一次被主控点名的 gameTime。 */
    private long ping;
    /** 客户端是否已经对齐过一次目标转速（只对齐第一次，之后都缓动）。 */
    private boolean primed;

    public RotorBlockEntity(BlockPos pos, BlockState state) {
        super(NHBlockEntities.ROTOR.get(), pos, state);
    }

    // ---------------- 主控 → 转子 ----------------

    /** 主控点名：刷心跳 + 设置目标转速（度 / tick，0 = 停机）。 */
    public void serve(float degreesPerTick) {
        final Level level = this.level;
        ping = level == null ? 0L : level.getGameTime();
        if (Math.abs(spin - degreesPerTick) <= 0.01F) {
            return;
        }
        spin = degreesPerTick;
        setChanged();
        if (level != null && !level.isClientSide) {
            level.sendBlockUpdated(worldPosition, getBlockState(), getBlockState(), Block.UPDATE_CLIENTS);
        }
    }

    /** 主控认领：切到 3D 外观并写死轴向。 */
    public void assemble(Direction.Axis axis) {
        final Level level = this.level;
        if (level == null || level.isClientSide) {
            return;
        }
        final BlockState state = getBlockState();
        if (!(state.getBlock() instanceof RotorBlock)) {
            return;
        }
        if (!state.getValue(RotorBlock.ASSEMBLED) || state.getValue(RotorBlock.AXIS) != axis) {
            level.setBlock(worldPosition,
                    state.setValue(RotorBlock.ASSEMBLED, Boolean.TRUE).setValue(RotorBlock.AXIS, axis),
                    Block.UPDATE_CLIENTS);
        }
    }

    /** 主控放手 / 心跳超时：退回普通方块外观。 */
    public void disassemble() {
        final Level level = this.level;
        spin = 0.0F;
        ping = 0L;
        if (level == null || level.isClientSide) {
            return;
        }
        final BlockState state = getBlockState();
        if (state.getBlock() instanceof RotorBlock && state.getValue(RotorBlock.ASSEMBLED)) {
            level.setBlock(worldPosition, state.setValue(RotorBlock.ASSEMBLED, Boolean.FALSE),
                    Block.UPDATE_CLIENTS);
        }
        setChanged();
    }

    // ---------------- tick ----------------

    public void tick() {
        final Level level = this.level;
        if (level == null) {
            return;
        }
        if (level.isClientSide) {
            // 缓动趋近目标转速：开机慢慢起转、停机惯性滑停
            speed += (spin - speed) * EASE;
            if (Math.abs(spin - speed) < 0.015F) {
                speed = spin;
            }
            angle += speed;
            if (angle >= 360.0F) {
                angle -= 360.0F;
            } else if (angle < 0.0F) {
                angle += 360.0F;
            }
        } else if (level.getGameTime() - ping > PING_TIMEOUT
                && getBlockState().getValue(RotorBlock.ASSEMBLED)) {
            disassemble();
        }
    }

    /** 渲染用角度：上一 tick 的角度 + 本帧的 partialTick 余量。 */
    public float renderAngle(float partialTick) {
        return angle + speed * partialTick;
    }

    // ---------------- 存档 / 同步 ----------------

    @Override
    protected void saveAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.saveAdditional(tag, registries);
        tag.putFloat("spin", spin);
    }

    @Override
    protected void loadAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.loadAdditional(tag, registries);
        spin = tag.getFloat("spin");
        // 第一次收到同步（区块刚加载 / 刚开机）直接对齐转速，别从静止慢慢爬；
        // 之后的同步都走缓动分支，否则每次开停机都会「啪」一下跳变。
        if (level != null && level.isClientSide && !primed) {
            speed = spin;
            primed = true;
        }
    }

    @Override
    public CompoundTag getUpdateTag(HolderLookup.Provider registries) {
        return saveWithoutMetadata(registries);
    }

    @Override
    public ClientboundBlockEntityDataPacket getUpdatePacket() {
        return ClientboundBlockEntityDataPacket.create(this);
    }
}
