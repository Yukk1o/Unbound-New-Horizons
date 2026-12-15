package me.moltea.newhorizon.menu;

import me.moltea.newhorizon.block.ElectrodePressBlockEntity;
import me.moltea.newhorizon.registry.NHBlocks;
import me.moltea.newhorizon.registry.NHMenus;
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
import net.minecraft.core.BlockPos;
import net.neoforged.neoforge.items.ItemStackHandler;

/**
 * 电极成型机的容器菜单 —— <b>GT 风格 176×166</b>，与基础/高级装配机、流体固化机同一套外观。
 *
 * <p>刻意不用 {@code me.moltea.unbound.menu.Panel} / {@code ConsoleScreen}（那套是 800×450 的控制台），
 * 因为用户要求单方块机器的界面跟装配机 / 固化机保持一致。
 *
 * <p>几何（面板内坐标，Screen 直接读这些常量，保证两边不脱节）：
 * <pre>
 *   能量条  (8,18)  10×50   液罐 (22,18) 20×50      ← 左侧两个表并排
 *   粉料槽  (56,20)                                 ← 右侧工作区
 *   模具槽  (56,44)         箭头 (78,30) 20×20    产出槽 (104,32)
 * </pre>
 * 工作区（56..120）的水平中点 = 88 = 面板中线；两段间距都是 6px。
 */
public class ElectrodePressMenu extends AbstractContainerMenu {

    // ── 机器槽（0..2） ──────────────────────────────────────────────────────
    public static final int MACHINE_SLOTS = 3;

    /** 粉料槽（焦炭粉 / 针状石墨粉）：工作区最左。 */
    public static final int POWDER_X = 56;
    public static final int POWDER_Y = 20;
    /** 模具槽（杆模具，不消耗）：粉料槽正下方。 */
    public static final int MOLD_X = 56;
    public static final int MOLD_Y = 44;
    /** 产出槽（石墨电极）。 */
    public static final int OUTPUT_X = 104;
    public static final int OUTPUT_Y = 32;

    // ── 玩家背包（与原版一致：三行 84 起、快捷栏 142） ──────────────────────
    private static final int INV_Y = 84;
    private static final int HOTBAR_Y = 142;

    private final ContainerData data;
    private final ContainerLevelAccess access;

    /** 从网络包还原（客户端开界面时走这个构造器）。 */
    public ElectrodePressMenu(int containerId, Inventory inventory, RegistryFriendlyByteBuf buffer) {
        this(containerId, inventory, buffer.readBlockPos());
    }

    public ElectrodePressMenu(int containerId, Inventory inventory, BlockPos pos) {
        super(NHMenus.ELECTRODE_PRESS.get(), containerId);
        this.access = ContainerLevelAccess.create(inventory.player.level(), pos);

        ElectrodePressBlockEntity press = inventory.player.level()
                .getBlockEntity(pos) instanceof ElectrodePressBlockEntity be ? be : null;
        this.data = press != null
                ? press.data()
                : new SimpleContainerData(ElectrodePressBlockEntity.DATA_SIZE);

        ItemStackHandler items = press != null
                ? press.items()
                : new ItemStackHandler(ElectrodePressBlockEntity.SLOT_COUNT);
        Container container = wrap(items);

        this.addSlot(new Slot(container, ElectrodePressBlockEntity.SLOT_POWDER, POWDER_X, POWDER_Y));
        this.addSlot(new Slot(container, ElectrodePressBlockEntity.SLOT_MOLD, MOLD_X, MOLD_Y) {
            @Override
            public boolean mayPlace(ItemStack stack) {
                // 仅杆模具可放（Container 包装默认 canPlaceItem=true，会放行任意物品）
                return ElectrodePressBlockEntity.isMold(stack);
            }
        });
        this.addSlot(new Slot(container, ElectrodePressBlockEntity.SLOT_OUTPUT, OUTPUT_X, OUTPUT_Y) {
            @Override
            public boolean mayPlace(ItemStack stack) {
                return false;                       // 产出槽只能取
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

    /** 数据槽读数（能量 / 流体 / 进度 / 状态）。 */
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
            // 机器 → 背包（产出槽往里塞、模具返还也走这条）
            if (!this.moveItemStackTo(stack, MACHINE_SLOTS, this.slots.size(), true)) {
                return ItemStack.EMPTY;
            }
        } else {
            // 背包 → 先试粉料槽，再试模具槽（产出槽 mayPlace=false，不会被塞）
            if (!this.moveItemStackTo(stack, ElectrodePressBlockEntity.SLOT_POWDER,
                    ElectrodePressBlockEntity.SLOT_POWDER + 1, false)
                    && !this.moveItemStackTo(stack, ElectrodePressBlockEntity.SLOT_MOLD,
                    ElectrodePressBlockEntity.SLOT_MOLD + 1, false)) {
                return ItemStack.EMPTY;
            }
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
        return stillValid(this.access, player, NHBlocks.ELECTRODE_PRESS.get());
    }

    /** 把 {@link ItemStackHandler} 包成 {@link Slot} 认得的 {@link Container}。 */
    private static Container wrap(ItemStackHandler handler) {
        return new Container() {
            @Override
            public int getContainerSize() {
                return handler.getSlots();
            }

            @Override
            public boolean isEmpty() {
                for (int i = 0; i < handler.getSlots(); i++) {
                    if (!handler.getStackInSlot(i).isEmpty()) {
                        return false;
                    }
                }
                return true;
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
                ItemStack stack = handler.getStackInSlot(slot);
                handler.setStackInSlot(slot, ItemStack.EMPTY);
                return stack;
            }

            @Override
            public void setItem(int slot, ItemStack stack) {
                handler.setStackInSlot(slot, stack);
            }

            @Override
            public void setChanged() {
                // handler 自己会在 setStackInSlot 里回调 onContentsChanged → setChanged()
            }

            @Override
            public boolean stillValid(Player player) {
                return true;
            }

            @Override
            public void clearContent() {
                for (int i = 0; i < handler.getSlots(); i++) {
                    handler.setStackInSlot(i, ItemStack.EMPTY);
                }
            }
        };
    }
}
