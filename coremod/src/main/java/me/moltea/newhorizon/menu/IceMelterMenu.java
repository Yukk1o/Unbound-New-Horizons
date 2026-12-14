package me.moltea.newhorizon.menu;

import me.moltea.newhorizon.block.IceMelterBlockEntity;
import me.moltea.newhorizon.registry.NHBlocks;
import me.moltea.newhorizon.registry.NHMenus;
import net.minecraft.core.BlockPos;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ContainerData;
import net.minecraft.world.inventory.ContainerLevelAccess;
import net.minecraft.world.inventory.SimpleContainerData;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.neoforged.neoforge.items.ItemStackHandler;

/**
 * 水冰熔水器的容器菜单 —— 与「基础/高级装配机」「流体固化机」「电极成型机」同一套 176×166 外观。
 *
 * <p><b>布局理由（用户 2026-12-09 定的格式）</b>：先看配方里有什么介质。
 * 本机配方是「水冰 + FE → 水（流体）」，<b>没有物品产出</b>，所以水罐就是产出位置：
 * <ul>
 *   <li>左：能量条（唯一左侧竖表）</li>
 *   <li>中：水冰输入槽 → 箭头</li>
 *   <li>右：出水罐（箭头的落点，管道从这里抽水）</li>
 * </ul>
 * 工作区（52..124）水平中点 = 88 = 面板中线，左右两根竖表等高对称。
 */
public class IceMelterMenu extends AbstractContainerMenu {

    public static final int MACHINE_SLOTS = 1;

    /** 水冰输入槽。 */
    public static final int INPUT_X = 52;
    public static final int INPUT_Y = 24;

    private static final int INV_Y = 84;
    private static final int HOTBAR_Y = 142;

    private final ContainerData data;
    private final ContainerLevelAccess access;

    public IceMelterMenu(int containerId, Inventory inventory, RegistryFriendlyByteBuf buffer) {
        this(containerId, inventory, buffer.readBlockPos());
    }

    public IceMelterMenu(int containerId, Inventory inventory, BlockPos pos) {
        super(NHMenus.ICE_MELTER.get(), containerId);
        this.access = ContainerLevelAccess.create(inventory.player.level(), pos);

        IceMelterBlockEntity melter = inventory.player.level()
                .getBlockEntity(pos) instanceof IceMelterBlockEntity be ? be : null;
        this.data = melter != null ? melter.data() : new SimpleContainerData(IceMelterBlockEntity.DATA_SIZE);

        ItemStackHandler items = melter != null
                ? melter.items()
                : new ItemStackHandler(IceMelterBlockEntity.SLOT_COUNT);
        Container container = wrap(items);

        this.addSlot(new Slot(container, IceMelterBlockEntity.SLOT_INPUT, INPUT_X, INPUT_Y) {
            @Override
            public boolean mayPlace(ItemStack stack) {
                return stack.is(IceMelterBlockEntity.WATER_ICE);
            }
        });

        for (int row = 0; row < 3; row++) {
            for (int col = 0; col < 9; col++) {
                this.addSlot(new Slot(inventory, col + row * 9 + 9, 8 + col * 18, INV_Y + row * 18));
            }
        }
        for (int col = 0; col < 9; col++) {
            this.addSlot(new Slot(inventory, col, 8 + col * 18, HOTBAR_Y));
        }

        this.addDataSlots(this.data);
    }

    public int value(int index) {
        return this.data.get(index);
    }

    @Override
    public ItemStack quickMoveStack(Player player, int index) {
        Slot slot = this.slots.get(index);
        if (slot == null || !slot.hasItem()) {
            return ItemStack.EMPTY;
        }
        ItemStack stack = slot.getItem();
        ItemStack result = stack.copy();

        if (index < MACHINE_SLOTS) {
            if (!this.moveItemStackTo(stack, MACHINE_SLOTS, this.slots.size(), true)) {
                return ItemStack.EMPTY;
            }
        } else if (!this.moveItemStackTo(stack, IceMelterBlockEntity.SLOT_INPUT,
                IceMelterBlockEntity.SLOT_INPUT + 1, false)) {
            return ItemStack.EMPTY;
        }

        if (stack.isEmpty()) {
            slot.setByPlayer(ItemStack.EMPTY);
        } else {
            slot.setChanged();
        }
        if (stack.getCount() == result.getCount()) {
            return ItemStack.EMPTY;
        }
        slot.onTake(player, stack);
        return result;
    }

    @Override
    public boolean stillValid(Player player) {
        return stillValid(this.access, player, NHBlocks.ICE_MELTER.get());
    }

    private static Container wrap(ItemStackHandler handler) {
        return new Container() {
            @Override
            public int getContainerSize() {
                return handler.getSlots();
            }

            @Override
            public boolean isEmpty() {
                return handler.getStackInSlot(0).isEmpty();
            }

            @Override
            public ItemStack getItem(int slot) {
                return handler.getStackInSlot(slot);
            }

            @Override
            public ItemStack removeItem(int slot, int amount) {
                return handler.extractItem(slot, amount, false);
            }

            @Override
            public ItemStack removeItemNoUpdate(int slot) {
                ItemStack s = handler.getStackInSlot(slot);
                handler.setStackInSlot(slot, ItemStack.EMPTY);
                return s;
            }

            @Override
            public void setItem(int slot, ItemStack stack) {
                handler.setStackInSlot(slot, stack);
            }

            @Override
            public void setChanged() {
                // handler 自己回调 onContentsChanged → setChanged()
            }

            @Override
            public boolean stillValid(Player player) {
                return true;
            }

            @Override
            public void clearContent() {
                handler.setStackInSlot(0, ItemStack.EMPTY);
            }
        };
    }
}
