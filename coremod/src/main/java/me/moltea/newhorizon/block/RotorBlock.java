package me.moltea.newhorizon.block;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.block.state.properties.EnumProperty;

/**
 * 「汽轮机转子」—— 汽轮机缸体轴线上那 13 格中的一格。
 *
 * <p>两种外观，靠 {@link #ASSEMBLED} 切换：
 * <ul>
 *   <li><b>未成型</b>（{@code assembled=false}）：普通 cube 模型，端面叶轮盘贴图 + 四面筒身贴图，
 *       玩家摆结构时能看清手里放的是什么。</li>
 *   <li><b>已成型</b>（{@code assembled=true}）：本体<b>不渲染</b>（{@link RenderShape#INVISIBLE}），
 *       改由 {@code client.RotorRenderer} 画真 3D 叶轮（轮毂 + 轮盘 + 8 片扭转叶片），
 *       工作时时绕轴旋转。这就是「机器成型后中间那根轴自动变成 3D」。</li>
 * </ul>
 *
 * <p>{@link #AXIS} 由主控在成型时按实际结构算出并写进方块状态（转子是横躺的，
 * 沿机器朝向的横轴），这样客户端渲染不需要再问机器朝向。
 *
 * <p>⚠ 方块状态只在「成型 / 散架」这两个时刻改，不做每 tick 刷新——MBD2 会对结构内
 * 方块状态变化做重新校验，高频改状态会引出无谓的校验风暴。
 */
public class RotorBlock extends Block implements EntityBlock {

    /** 是否已被多方块结构认领（认领后本体模型隐藏，改画 3D）。 */
    public static final BooleanProperty ASSEMBLED = BooleanProperty.create("assembled");
    /** 转轴方向（世界系）。 */
    public static final EnumProperty<Direction.Axis> AXIS = BlockStateProperties.AXIS;

    public RotorBlock(Properties properties) {
        super(properties);
        registerDefaultState(stateDefinition.any()
                .setValue(ASSEMBLED, Boolean.FALSE)
                .setValue(AXIS, Direction.Axis.X));
    }

    @Override
    protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        builder.add(ASSEMBLED, AXIS);
    }

    @Override
    protected RenderShape getRenderShape(BlockState state) {
        return state.getValue(ASSEMBLED) ? RenderShape.INVISIBLE : RenderShape.MODEL;
    }

    @Override
    public BlockEntity newBlockEntity(BlockPos pos, BlockState state) {
        return new RotorBlockEntity(pos, state);
    }

    @Override
    public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level level, BlockState state,
                                                                 BlockEntityType<T> type) {
        return (lvl, pos, st, be) -> {
            if (be instanceof RotorBlockEntity rotor) {
                rotor.tick();
            }
        };
    }

    // 转子是「横躺的一整根轴」，转向/镜像不该改变自己的轴向；轴向由主控写。

    @Override
    protected BlockState rotate(BlockState state, Rotation rotation) {
        return state;
    }

    @Override
    protected BlockState mirror(BlockState state, Mirror mirror) {
        return state;
    }
}
