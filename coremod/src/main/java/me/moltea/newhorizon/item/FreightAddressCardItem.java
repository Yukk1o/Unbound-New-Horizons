package me.moltea.newhorizon.item;

import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.mbd2.api.blockentity.IMachineBlockEntity;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import java.util.List;
import java.util.Optional;
import me.moltea.newhorizon.mbd.DockAddress;
import net.minecraft.ChatFormatting;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.context.UseOnContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.items.IItemHandlerModifiable;

/**
 * 货运地址卡：两台船坞之间的「双向配对凭证」。
 *
 * <p>用法（2026-12-07 用户定稿：双向配对绑定 + 船坞对船坞）：
 * <ol>
 *   <li>空卡右键船坞甲 → 卡写入甲端（ID 由位置派生，6 位码）；</li>
 *   <li>同一张卡再右键船坞乙 → 卡写入乙端，成为「甲 ↔ 乙 配对卡」，
 *       并自动把一张副本卡塞进乙的链路槽（槽已占用则提示玩家手动插）；</li>
 *   <li>把手上这张卡插进甲的链路槽 → 两端各自持有配对卡，双向链接成立；</li>
 *   <li>拔掉链路槽里的卡 = 解除绑定（配对数据只存在卡里，机器侧不存任何东西）。</li>
 * </ol>
 *
 * <p>蹲下右键任意船坞 = 清空这张卡，可以重新配。
 */
public class FreightAddressCardItem extends Item {

    /** 船坞主控的链路槽 trait 名（见 DroneDockMachine#linkSlotTrait）。 */
    public static final String LINK_TRAIT = "item_link";

    public FreightAddressCardItem(Properties properties) {
        super(properties);
    }

    @Override
    public InteractionResult useOn(UseOnContext context) {
        final Level level = context.getLevel();
        final BlockPos pos = context.getClickedPos();
        final Player player = context.getPlayer();
        final ItemStack card = context.getItemInHand();
        if (player == null) {
            return InteractionResult.PASS;
        }
        final BlockEntity be = level.getBlockEntity(pos);
        if (!(be instanceof IMachineBlockEntity holder)) {
            return InteractionResult.PASS;
        }
        if (!(holder.getMetaMachine() instanceof MBDMachine machine)) {
            return InteractionResult.PASS;
        }
        if (machine.getTraitByName(ItemSlotCapabilityTrait.class, LINK_TRAIT) == null) {
            return InteractionResult.PASS; // 不是船坞主控（接口 part / 别的机器）
        }
        if (level.isClientSide()) {
            return InteractionResult.SUCCESS; // 交互结果交给服务端
        }

        // 蹲下 = 清空这张卡
        if (player.isShiftKeyDown()) {
            DockAddress.clear(card);
            say(player, "msg.unbound.dock_card.cleared");
            return InteractionResult.SUCCESS;
        }

        final DockAddress.End self = DockAddress.at(level.dimension(), pos);
        final Optional<DockAddress.End> end1 = DockAddress.end1(card);

        // ① 空卡：记录第一端
        if (end1.isEmpty()) {
            DockAddress.setEnd1(card, self);
            say(player, "msg.unbound.dock_card.recorded", self.id());
            return InteractionResult.SUCCESS;
        }

        // ② 已经是本机
        if (end1.get().isAt(level.dimension(), pos)) {
            say(player, "msg.unbound.dock_card.already_self", self.id());
            return InteractionResult.SUCCESS;
        }

        // ③ 已配对，不能改
        if (DockAddress.end2(card).isPresent()) {
            say(player, "msg.unbound.dock_card.already_paired");
            return InteractionResult.SUCCESS;
        }

        // ④ 记录第二端 → 配对完成
        DockAddress.setEnd2(card, self);
        say(player, "msg.unbound.dock_card.paired", end1.get().id(), self.id());

        // 自动给本坞塞一张副本（两端各持一张才能双向）
        final IItemHandlerModifiable link = linkHandler(machine);
        if (link != null && link.getStackInSlot(0).isEmpty()) {
            final ItemStack copy = card.copy();
            copy.setCount(1);
            link.setStackInSlot(0, copy);
            say(player, "msg.unbound.dock_card.auto_inserted", self.id());
        } else {
            say(player, "msg.unbound.dock_card.need_manual");
        }
        return InteractionResult.SUCCESS;
    }

    private static IItemHandlerModifiable linkHandler(MBDMachine machine) {
        final ItemSlotCapabilityTrait trait =
                machine.getTraitByName(ItemSlotCapabilityTrait.class, LINK_TRAIT);
        if (trait == null) {
            return null;
        }
        if (trait.getCapContent(IO.BOTH) instanceof IItemHandlerModifiable modifiable) {
            return modifiable;
        }
        if (trait.getCapContent(IO.IN) instanceof IItemHandlerModifiable modifiable) {
            return modifiable;
        }
        return null;
    }

    private static void say(Player player, String key, Object... args) {
        player.displayClientMessage(Component.translatable(key, args), false);
    }

    @Override
    public void appendHoverText(ItemStack stack, Item.TooltipContext context,
                                List<Component> tooltip, TooltipFlag flag) {
        final Optional<DockAddress.End> e1 = DockAddress.end1(stack);
        final Optional<DockAddress.End> e2 = DockAddress.end2(stack);
        if (e1.isEmpty()) {
            tooltip.add(tr("tooltip.unbound.freight_address_card.empty", ChatFormatting.GRAY));
            tooltip.add(tr("tooltip.unbound.freight_address_card.howto", ChatFormatting.DARK_GRAY));
            return;
        }
        tooltip.add(tr("tooltip.unbound.freight_address_card.end1", ChatFormatting.AQUA, e1.get().id()));
        if (e2.isPresent()) {
            tooltip.add(tr("tooltip.unbound.freight_address_card.end2", ChatFormatting.AQUA, e2.get().id()));
            tooltip.add(tr("tooltip.unbound.freight_address_card.paired", ChatFormatting.GREEN));
            tooltip.add(tr("tooltip.unbound.freight_address_card.insert", ChatFormatting.DARK_GRAY));
        } else {
            tooltip.add(tr("tooltip.unbound.freight_address_card.wait2", ChatFormatting.YELLOW));
        }
        tooltip.add(tr("tooltip.unbound.freight_address_card.clear_hint", ChatFormatting.DARK_GRAY));
    }

    private static Component tr(String key, ChatFormatting color, Object... args) {
        return Component.translatable(key, args).withStyle(color);
    }
}
