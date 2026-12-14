package me.moltea.newhorizon.client;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.block.RotorBlock;
import me.moltea.newhorizon.block.RotorBlockEntity;
import net.minecraft.client.renderer.LightTexture;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.blockentity.BlockEntityRenderer;
import net.minecraft.client.renderer.blockentity.BlockEntityRendererProvider;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 汽轮机转子的 3D 渲染。
 *
 * <p>只在方块状态 {@code assembled=true}（也就是<b>机器成型</b>）时出图；
 * 没成型时本体走普通方块模型，这里直接返回，玩家摆结构时看到的就是一张贴图方块。
 *
 * <p>角度由方块实体给出（{@link RotorBlockEntity#renderAngle}，已含 partialTick 插值），
 * 13 格用的是同一个角度，所以整条轴是一起转的；每格的叶片环在轴向错开一格，
 * 看上去就是一根多级叶轮的转子。
 *
 * <p>亮度用 {@code FULL_BRIGHT}：转子在封闭缸体里，实测的方块光/天光是 0，
 * 用真实光照会得到一根纯黑的东西。明暗全部由网格里烘好的顶点色负责，
 * 所以任何时辰、任何机器朝向下看起来都是一致的金属质感。
 */
public class RotorRenderer implements BlockEntityRenderer<RotorBlockEntity> {

    private static final ResourceLocation TEXTURE = ResourceLocation.fromNamespaceAndPath(
            NewHorizonCore.MODID, "textures/block/rotor_steel.png");

    public RotorRenderer(BlockEntityRendererProvider.Context context) {
    }

    @Override
    public void render(RotorBlockEntity rotor, float partialTick, PoseStack pose,
                       MultiBufferSource buffers, int packedLight, int packedOverlay) {
        final BlockState state = rotor.getBlockState();
        if (!(state.getBlock() instanceof RotorBlock) || !state.getValue(RotorBlock.ASSEMBLED)) {
            return;
        }
        final Direction.Axis axis = state.getValue(RotorBlock.AXIS);
        final float[] mesh = RotorMesh.get(axis);
        if (mesh.length == 0) {
            return;
        }

        final VertexConsumer consumer = buffers.getBuffer(RenderType.entityCutoutNoCull(TEXTURE));

        // 端点判断：轴向一侧没有相邻（已成型）的转子 → 这一格就是整条轴的端头，改画轴承箱
        final Level level = rotor.getLevel();
        final BlockPos here = rotor.getBlockPos();
        final boolean hasPlus = isRotor(level, here.relative(
                Direction.fromAxisAndDirection(axis, Direction.AxisDirection.POSITIVE)));
        final boolean hasMinus = isRotor(level, here.relative(
                Direction.fromAxisAndDirection(axis, Direction.AxisDirection.NEGATIVE)));
        if (!hasPlus || !hasMinus) {
            // 端头不是「小环套大风车」——整格换成轴承箱（轴颈 + 端盖法兰 + 螺栓 + 支脚），
            // 叶轮从端头退到里面一级。真机端面看到的也正是轴承箱。
            final float[] bearing = RotorMesh.bearing(axis, !hasPlus);
            pose.pushPose();
            pose.translate(0.5D, 0.5D, 0.5D);
            emit(consumer, pose.last(), bearing);
            pose.popPose();
            return;
        }

        final float angle = rotor.renderAngle(partialTick);

        pose.pushPose();
        pose.translate(0.5D, 0.5D, 0.5D);
        switch (axis) {
            case X -> pose.mulPose(Axis.XP.rotationDegrees(angle));
            case Y -> pose.mulPose(Axis.YP.rotationDegrees(angle));
            case Z -> pose.mulPose(Axis.ZP.rotationDegrees(angle));
            default -> {
            }
        }
        emit(consumer, pose.last(), mesh);
        pose.popPose();
    }

    private void emit(VertexConsumer consumer, PoseStack.Pose entry, float[] mesh) {
        for (int i = 0; i < mesh.length; i += RotorMesh.STRIDE) {
            consumer.addVertex(entry, mesh[i], mesh[i + 1], mesh[i + 2])
                    .setColor(mesh[i + 5], mesh[i + 6], mesh[i + 7], 1.0F)
                    .setUv(mesh[i + 3], mesh[i + 4])
                    .setOverlay(net.minecraft.client.renderer.texture.OverlayTexture.NO_OVERLAY)
                    .setLight(LightTexture.FULL_BRIGHT)
                    .setNormal(entry, mesh[i + 8], mesh[i + 9], mesh[i + 10]);
        }
    }

    /** 相邻格是不是同一条轴上、已进入 3D 状态的转子。 */
    private static boolean isRotor(Level level, BlockPos pos) {
        if (level == null) {
            return false;
        }
        final BlockState state = level.getBlockState(pos);
        return state.getBlock() instanceof RotorBlock && state.getValue(RotorBlock.ASSEMBLED);
    }
}
