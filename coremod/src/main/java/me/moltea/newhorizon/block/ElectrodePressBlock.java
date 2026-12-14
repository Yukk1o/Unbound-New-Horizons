package me.moltea.newhorizon.block;

import com.mojang.serialization.MapCodec;

import javax.annotation.Nullable;

import me.moltea.newhorizon.registry.NHBlockEntities;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.phys.BlockHitResult;

/**
 * 电极成型机 {@code electrode_press} —— S2 最后一台机器（单方块，钛制）。
 *
 * <p><b>外观</b>：整块立方体，六面直接引用 {@code kubejs:block/elite_casing_*}（高级现代化机器外壳），
 * 只有正面换成 {@code electrode_press_front}（同一张外壳打底 + 中央挖出的压机视窗，mcmeta 逐帧动画）。
 * 朝向由 {@code FACING} 把「正面=北」的模型转过去；工作时切到 {@code electrode_press_on} 模型，
 * 两个模型的差别只有正面贴图那一张（怠机 / 运行动画）。
 *
 * <p><b>界面</b>：走 GT 风格 176×166 面板（与「基础/高级装配机」「流体固化机」同一套外观），
 * 不使用 unbound 的 ConsoleScreen / Panel 体系 —— 见 {@code menu.ElectrodePressMenu} 与
 * {@code client.gui.ElectrodePressScreen}。
 */
public class ElectrodePressBlock extends HorizontalDirectionalBlock implements EntityBlock {

    /** 是否在压制。只影响正面贴图（怠机 / 动画）与状态灯，不影响碰撞箱。 */
    public static final BooleanProperty WORKING = BooleanProperty.create("working");

    public ElectrodePressBlock(Properties properties) {
        super(properties);
        registerDefaultState(stateDefinition.any()
                .setValue(FACING, Direction.NORTH)
                .setValue(WORKING, Boolean.FALSE));
    }

    @Override
    protected MapCodec<? extends HorizontalDirectionalBlock> codec() {
        return simpleCodec(ElectrodePressBlock::new);
    }

    @Override
    protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        builder.add(FACING, WORKING);
    }

    /** 放置时正面朝玩家（模型正面是北，所以要取反）。 */
    @Override
    public BlockState getStateForPlacement(BlockPlaceContext context) {
        return defaultBlockState().setValue(FACING, context.getHorizontalDirection().getOpposite());
    }

    @Nullable
    @Override
    public BlockEntity newBlockEntity(BlockPos pos, BlockState state) {
        return new ElectrodePressBlockEntity(pos, state);
    }

    /**
     * 只在一台确定的方块实体类型上挂 ticker。
     *
     * <p>泛型擦除导致 {@code BlockEntityType<T>} 与具体类型不能直接比较，
     * 这里用双重强转把「本方块实体」的 ticker 交回去（方法本身只会在本方块上被调用）。
     */
    @SuppressWarnings("unchecked")
    @Nullable
    @Override
    public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level level, BlockState state,
                                                                 BlockEntityType<T> type) {
        if (level.isClientSide) {
            return null;                    // 逻辑全在服务端；客户端只读同步下来的数据槽
        }
        return (BlockEntityTicker<T>) (BlockEntityTicker<ElectrodePressBlockEntity>)
                (lvl, pos, st, be) -> be.serverTick();
    }

    /** 右键开界面（服务端开，客户端由菜单类型自己还原）。 */
    @Override
    protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos,
                                               Player player, BlockHitResult hit) {
        if (!level.isClientSide && player instanceof ServerPlayer serverPlayer
                && level.getBlockEntity(pos) instanceof ElectrodePressBlockEntity press) {
            serverPlayer.openMenu(press, buffer -> buffer.writeBlockPos(pos));
        }
        return InteractionResult.sidedSuccess(level.isClientSide);
    }

    /** 拆掉时把三个槽里的东西吐出来，不吞物品。 */
    @Override
    protected void onRemove(BlockState state, Level level, BlockPos pos, BlockState newState, boolean movedByPiston) {
        if (!state.is(newState.getBlock())
                && level.getBlockEntity(pos) instanceof ElectrodePressBlockEntity press) {
            press.dropContents();
        }
        super.onRemove(state, level, pos, newState, movedByPiston);
    }
}
