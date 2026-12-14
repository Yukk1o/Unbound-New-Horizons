package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.SupplierDataSource;
import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Button;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.event.UIEvents;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import java.util.List;
import me.moltea.newhorizon.item.CargoDroneLightItem;
import me.moltea.newhorizon.item.DockDimensionCards;
import me.moltea.newhorizon.registry.NHItems;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.items.IItemHandlerModifiable;

/**
 * 船坞主控界面的运行期绑定：配对信息、状态行、进度、无人机电量、启动/停止与召回。
 *
 * <p>和基础装配机同一个套路：{@code UITemplate} 走 NBT 序列化同步给客户端，
 * 模板里挂的 Java 监听器 / 数据绑定在反序列化时会被丢掉，所以动态部分一律放到
 * {@link MachineUIEvent} 里做 —— MBD2 在 {@code createUI} 里先绑完 trait 与 recipe-logic，
 * 再 post 这个事件，此时拿到的是<b>活</b>的 UI 实例。
 *
 * <p>2026-12-07 定稿的语义：
 * <ul>
 *   <li>配对 = 链路槽里的「货运地址卡」，机器本身不存任何东西；</li>
 *   <li>放入无人机不会自动开始，必须点「启动」；启动后自动循环，货发完自动停；</li>
 *   <li>启动时锁定对端，对端这期间不能启动（见 {@link DroneDockTransport}）。</li>
 * </ul>
 */
@EventBusSubscriber(modid = "new_horizoncore")
public final class DroneDockUiBinding {

    public static final String START_BTN_ID = "ui:drone_start";
    public static final String RECALL_BTN_ID = "ui:drone_recall";
    public static final String STATUS_ID = "ui:drone_status";
    public static final String HINT_ID = "ui:drone_status_hint";
    public static final String BATTERY_BAR_ID = "ui:drone_battery";
    public static final String BATTERY_TEXT_ID = "ui:drone_battery_text";
    public static final String PERCENT_ID = "ui:drone_percent";
    public static final String PROGRESS_ID = "ui:progress_bar";
    public static final String SELF_ID_ID = "ui:dock_self_id";
    public static final String PEER_ID_ID = "ui:dock_peer_id";
    public static final String LINK_HINT_ID = "ui:dock_link_hint";
    /** 维度卡状态文字（本端维度是否免卡 / 卡是否插对）。 */
    public static final String DIM_CARD_ID = "ui:dock_dim_state";

    /** 无人机槽的控件 id 与 trait 名（id = ui:&lt;traitName&gt;_&lt;index&gt;）。 */
    private static final String DRONE_SLOT_ID = "ui:item_drone_0";
    private static final String DRONE_TRAIT = "item_drone";
    private static final String LINK_SLOT_ID = "ui:item_link_0";
    private static final String DIM_SLOT_ID = "ui:item_dim_card_0";

    private DroneDockUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        final MBDMachine machine = event.getMachine();
        if (ui == null || machine == null) {
            return;
        }
        final List<Button> starts = ui.selectId(START_BTN_ID, Button.class).toList();
        if (starts.isEmpty()) {
            return; // 不是船坞的界面
        }
        final List<Button> recalls = ui.selectId(RECALL_BTN_ID, Button.class).toList();
        final ItemSlot droneSlot = ui.selectId(DRONE_SLOT_ID, ItemSlot.class).findFirst().orElse(null);
        final ItemSlot linkSlot = ui.selectId(LINK_SLOT_ID, ItemSlot.class).findFirst().orElse(null);
        final Player player = event.getPlayer();

        bindLinkInfo(ui, machine, linkSlot);
        bindDimCard(ui, machine);
        bindStatus(ui, machine, droneSlot, linkSlot);
        bindProgress(ui, machine);
        bindBattery(ui, droneSlot);
        bindButtons(starts, recalls, machine, player, droneSlot);
    }

    // ---------------- 配对信息 ----------------

    private static void bindLinkInfo(UI ui, MBDMachine machine, ItemSlot linkSlot) {
        final List<Label> selfIds = ui.selectId(SELF_ID_ID, Label.class).toList();
        for (Label label : selfIds) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> {
                if (machine.getLevel() == null) {
                    return Component.empty();
                }
                final String id = DockAddress.idOf(machine.getLevel().dimension(), machine.getPos());
                return Component.translatable("gui.unbound.drone_dock.self_id", id);
            }));
        }
        final List<Label> peerIds = ui.selectId(PEER_ID_ID, Label.class).toList();
        for (Label label : peerIds) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> {
                final DockAddress.End peer = peer(machine, linkSlot);
                return peer == null
                        ? Component.translatable("gui.unbound.drone_dock.peer_none")
                        : Component.translatable("gui.unbound.drone_dock.peer_id", peer.id());
            }));
        }
        final List<Label> hints = ui.selectId(LINK_HINT_ID, Label.class).toList();
        for (Label label : hints) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> linkHint(machine, linkSlot)));
        }
    }

    private static Component linkHint(MBDMachine machine, ItemSlot linkSlot) {
        final ItemStack card = slotValue(linkSlot);
        if (card == null) {
            return Component.translatable("gui.unbound.drone_dock.link_hint_empty");
        }
        if (!DockAddress.refersTo(card, machine.getLevel().dimension(), machine.getPos())) {
            return Component.translatable("gui.unbound.drone_dock.link_hint_foreign");
        }
        if (DockAddress.end2(card).isEmpty()) {
            return Component.translatable("gui.unbound.drone_dock.link_hint_single");
        }
        return Component.translatable("gui.unbound.drone_dock.link_hint_bound");
    }

    // ---------------- 维度卡 ----------------

    /**
     * 维度卡状态：本端维度免卡 → 直接提示；需要卡 → 显示该插哪张 / 是否已插对。
     *
     * <p>这里只做展示，真正的准入判定在 {@link DroneDockTransport#toggle}。
     */
    private static void bindDimCard(UI ui, MBDMachine machine) {
        final List<Label> labels = ui.selectId(DIM_CARD_ID, Label.class).toList();
        for (Label label : labels) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> dimCardText(machine)));
        }
    }

    private static Component dimCardText(MBDMachine machine) {
        final Level level = machine.getLevel();
        if (level == null) {
            return Component.empty();
        }
        final ResourceKey<Level> dim = level.dimension();
        if (DockDimensionCards.isFree(dim)) {
            return Component.translatable("gui.unbound.drone_dock.dim_free");
        }
        final Item card = DockDimensionCards.cardFor(dim);
        if (card == null) {
            return Component.translatable("gui.unbound.drone_dock.dim_unmapped");
        }
        final ItemStack inSlot = DroneDockMachine.dimCardStack(machine);
        if (!inSlot.isEmpty() && inSlot.getItem() == card) {
            return Component.translatable("gui.unbound.drone_dock.dim_ok");
        }
        return Component.translatable("gui.unbound.drone_dock.dim_need", card.getDescription());
    }

    // ---------------- 状态行 ----------------

    private static void bindStatus(UI ui, MBDMachine machine, ItemSlot droneSlot, ItemSlot linkSlot) {
        final List<Label> statuses = ui.selectId(STATUS_ID, Label.class).toList();
        final List<Label> hints = ui.selectId(HINT_ID, Label.class).toList();
        for (Label label : statuses) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> statusText(machine, droneSlot, linkSlot)));
        }
        for (Label label : hints) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> hintText(machine, droneSlot, linkSlot)));
        }
    }

    private static Component statusText(MBDMachine machine, ItemSlot droneSlot, ItemSlot linkSlot) {
        // 「被对端占用」优先级最高：这时无论有没有无人机都不能发货（用户 2026-12-07 追加规则）
        final String lock = DroneDockTransport.lockedByClient(machine);
        if (!lock.isEmpty()) {
            return Component.translatable("gui.unbound.drone_dock.st_locked_by", lock);
        }
        switch (DroneDockTransport.phase(machine)) {
            case RUNNING:
                return Component.translatable("gui.unbound.drone_dock.st_working");
            case NO_POWER:
                return Component.translatable("gui.unbound.drone_dock.st_no_power");
            case DRONE_EMPTY:
                return Component.translatable("gui.unbound.drone_dock.st_drone_empty");
            case PEER_OFFLINE:
                return Component.translatable("gui.unbound.drone_dock.st_peer_offline");
            case PEER_FULL:
                return Component.translatable("gui.unbound.drone_dock.st_peer_full");
            default:
                break;
        }
        if (DockAddress.peerOf(slotOrEmpty(linkSlot), machine.getLevel().dimension(), machine.getPos()).isEmpty()) {
            return Component.translatable("gui.unbound.drone_dock.st_unbound");
        }
        if (slotValue(droneSlot) == null) {
            return Component.translatable("gui.unbound.drone_dock.st_idle_no_drone");
        }
        return Component.translatable("gui.unbound.drone_dock.st_idle");
    }

    private static Component hintText(MBDMachine machine, ItemSlot droneSlot, ItemSlot linkSlot) {
        final String lock = DroneDockTransport.lockedByClient(machine);
        if (!lock.isEmpty()) {
            return Component.translatable("gui.unbound.drone_dock.hint_locked");
        }
        if (DroneDockTransport.phase(machine) == DroneDockTransport.Phase.DRONE_EMPTY) {
            return Component.translatable("gui.unbound.drone_dock.hint_drone_empty");
        }
        if (DockAddress.peerOf(slotOrEmpty(linkSlot), machine.getLevel().dimension(), machine.getPos()).isEmpty()) {
            return Component.translatable("gui.unbound.drone_dock.hint_unbound");
        }
        if (slotValue(droneSlot) == null) {
            return Component.translatable("gui.unbound.drone_dock.hint_no_drone");
        }
        return Component.translatable(isRunning(machine)
                ? "gui.unbound.drone_dock.hint_stop"
                : "gui.unbound.drone_dock.hint_start");
    }

    // ---------------- 进度 ----------------

    /**
     * 进度条：读 {@link DroneDockTransport#progressPercent}（服务端把进度写进 customData 的
     * {@code UnboundDockProgress}，{@code @DescSynced} 所以客户端拿到的是真实进度，
     * 不再靠本地按帧插值）。
     */
    private static void bindProgress(UI ui, MBDMachine machine) {
        final List<ProgressBar> bars = ui.selectId(PROGRESS_ID, ProgressBar.class).toList();
        for (ProgressBar bar : bars) {
            bar.addEventListener(UIEvents.TICK, event -> {
                final float want = DroneDockTransport.progressPercent(machine);
                if (Math.abs(bar.getNormalizedValue() - want) > 0.002F) {
                    bar.setProgress(want);
                }
            });
        }
        final List<Label> labels = ui.selectId(PERCENT_ID, Label.class).toList();
        for (Label label : labels) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> Component.literal(
                    Math.round(DroneDockTransport.progressPercent(machine) * 100.0F) + "%")));
        }
    }

    // ---------------- 无人机电量 ----------------

    private static void bindBattery(UI ui, ItemSlot droneSlot) {
        final List<ProgressBar> bars = ui.selectId(BATTERY_BAR_ID, ProgressBar.class).toList();
        for (ProgressBar bar : bars) {
            bar.bindDataSource(SupplierDataSource.<Float>of(() -> {
                final ItemStack stack = slotValue(droneSlot);
                if (stack == null) {
                    return 0.0F;
                }
                return (float) CargoDroneLightItem.getEnergy(stack) / (float) CargoDroneLightItem.CAPACITY;
            }));
        }
        final List<Label> labels = ui.selectId(BATTERY_TEXT_ID, Label.class).toList();
        for (Label label : labels) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> {
                final ItemStack stack = slotValue(droneSlot);
                if (stack == null) {
                    return Component.empty();
                }
                return Component.translatable("gui.unbound.drone_dock.battery_fmt",
                        String.format("%,d", CargoDroneLightItem.getEnergy(stack)),
                        String.format("%,d", CargoDroneLightItem.CAPACITY));
            }));
        }
    }

    // ---------------- 按钮 ----------------

    private static void bindButtons(List<Button> starts, List<Button> recalls,
                                    MBDMachine machine, Player player, ItemSlot droneSlot) {
        for (Button start : starts) {
            start.setOnServerClick(event -> DroneDockTransport.toggle(machine, player));
            start.addEventListener(UIEvents.TICK, event -> {
                final Component want = Component.translatable(isRunning(machine)
                        ? "gui.unbound.drone_dock.stop"
                        : "gui.unbound.drone_dock.start");
                if (!want.equals(start.text.getText())) {
                    start.setText(want);
                }
            });
        }
        for (Button recall : recalls) {
            recall.setOnServerClick(event -> recall(machine, player));
        }
    }

    /** 召回：中止任务 + 把无人机还给玩家（背包满则留在槽里）。 */
    private static void recall(MBDMachine machine, Player player) {
        final IItemHandlerModifiable handler = handler(machine);
        if (handler == null) {
            return;
        }
        final ItemStack stack = handler.getStackInSlot(0);
        if (stack.isEmpty()) {
            return;
        }
        if (player != null && player.getInventory().add(stack.copy())) {
            handler.setStackInSlot(0, ItemStack.EMPTY);
            DroneDockTransport.stop(machine);
            message(player, "gui.unbound.drone_dock.recalled");
        } else {
            message(player, "gui.unbound.drone_dock.inv_full");
        }
    }

    private static boolean isRunning(MBDMachine machine) {
        // 走 transport：客户端读的是 customData 里的同步字段（runtimeValues 没有 @DescSynced）
        return DroneDockTransport.isRunning(machine);
    }

    // ---------------- 工具 ----------------

    private static DockAddress.End peer(MBDMachine machine, ItemSlot linkSlot) {
        final ItemStack card = slotValue(linkSlot);
        if (card == null || machine.getLevel() == null) {
            return null;
        }
        return DockAddress.peerOf(card, machine.getLevel().dimension(), machine.getPos()).orElse(null);
    }

    private static IItemHandlerModifiable handler(MBDMachine machine) {
        final ItemSlotCapabilityTrait trait =
                machine.getTraitByName(ItemSlotCapabilityTrait.class, DRONE_TRAIT);
        if (trait == null) {
            return null;
        }
        for (IO io : new IO[]{IO.BOTH, IO.IN, IO.OUT}) {
            if (trait.getCapContent(io) instanceof IItemHandlerModifiable modifiable) {
                return modifiable;
            }
        }
        return null;
    }

    private static ItemStack slotOrEmpty(ItemSlot slot) {
        final ItemStack stack = slot == null ? null : slot.getValue();
        return stack == null ? ItemStack.EMPTY : stack;
    }

    private static ItemStack slotValue(ItemSlot slot) {
        final ItemStack stack = slotOrEmpty(slot);
        return stack.isEmpty() ? null : stack;
    }

    private static void message(Player player, String key) {
        if (player != null) {
            player.displayClientMessage(Component.translatable(key), true);
        }
    }
}
