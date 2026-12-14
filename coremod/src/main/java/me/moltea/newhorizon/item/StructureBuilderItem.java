package me.moltea.newhorizon.item;

import com.lowdragmc.mbd2.api.machine.IMultiController;
import com.lowdragmc.mbd2.api.pattern.BlockPattern;
import com.lowdragmc.mbd2.api.pattern.MultiblockState;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.UseOnContext;
import net.minecraft.world.level.Level;

/**
 * 结构构建器（2026-12-10 用户委托）。
 *
 * <p>右键多方块主控 → 调 MBD2 自带的 {@code BlockPattern.autoBuild} 一键补齐结构。
 * 材料从玩家背包扣（创造模式不扣），扣不齐就补不上——这是 autoBuild 自己的语义。
 *
 * <p>调用链取自 MBD2 的 {@code MBDGadgetsItem}（字节码已核）：
 * <pre>
 *   IMultiController.getPattern() → new MultiblockState(level, pos) → pattern.autoBuild(player, state)
 * </pre>
 */
public class StructureBuilderItem extends Item {

    public StructureBuilderItem(Properties props) {
        super(props);
    }

    @Override
    public void appendHoverText(net.minecraft.world.item.ItemStack stack,
                                Item.TooltipContext context,
                                java.util.List<Component> tips,
                                net.minecraft.world.item.TooltipFlag flag) {
        tips.add(Component.translatable("item.unbound.structure_builder.tip1"));
        tips.add(Component.translatable("item.unbound.structure_builder.tip2"));
        tips.add(Component.translatable("item.unbound.structure_builder.tip3"));
        tips.add(Component.translatable("item.unbound.structure_builder.tip4"));
    }

    /**
     * ⚠ 必须用 onItemUseFirst，不能用 useOn（2026-12-10 23:10 修正）：
     * MBD 主控方块自己会消费右键，useOn 根本轮不到；onItemUseFirst 在方块交互之前触发。
     * ⚠ 控制器必须用 IMultiController.ofController(level, pos) 取：
     * IMultiController 是 machine 接口，BlockEntity 并不是它的实现，instanceof 恒假。
     */
    @Override
    public InteractionResult onItemUseFirst(ItemStack stack, UseOnContext ctx) {
        Level level = ctx.getLevel();
        Player player = ctx.getPlayer();
        if (player == null || level.isClientSide) {
            return InteractionResult.PASS;
        }
        // 用户要求：潜行 + 右键才触发
        if (!player.isShiftKeyDown()) {
            return InteractionResult.PASS;
        }
        IMultiController controller = IMultiController
                .ofController(level, ctx.getClickedPos())
                .orElse(null);
        if (controller == null) {
            return InteractionResult.PASS;
        }
        BlockPattern pattern = controller.getPattern();
        if (pattern == null) {
            return InteractionResult.PASS;
        }
        pattern.autoBuild(player, new MultiblockState(level, ctx.getClickedPos()));
        player.displayClientMessage(
                Component.translatable("item.unbound.structure_builder.hint"), true);
        return InteractionResult.SUCCESS;
    }
}
