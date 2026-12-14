package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.SupplierDataSource;
import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.event.UIEvents;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import java.util.List;
import net.minecraft.network.chat.Component;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「基础装配机」界面里「进度百分比」与「能量条 hover 描边」的运行期绑定。
 *
 * <p>为什么要单独一个类：{@code UITemplate} 是走 NBT 序列化同步给客户端的，
 * 模板里挂的 Java 监听器 / 绑定会在反序列化时丢失（同理，私有 UIElement 子类
 * 也会被直接丢掉）。所以动态部分只能是「模板里的普通元素」，
 * 真正的刷新放到 {@link MachineUIEvent} 里 —— MBD2 在 {@code createUI} 里先完成
 * trait / recipe-logic 绑定，再 post 这个事件，此时拿到的是<b>活</b>的 UI 实例。
 *
 * <p>只认自己模板里的 id（{@link #PERCENT_ID} / {@link #ENERGY_HOVER_ID}），
 * 别的机器开界面时这两个 id 找不到，方法内部直接跳过。
 */
@EventBusSubscriber(modid = "new_horizoncore")
public final class BasicAssemblerUiBinding {

    /** 百分比 Label 的 id（只有本机器的模板里有）。 */
    public static final String PERCENT_ID = "ui:assembler_percent";

    /** 能量条 hover 描边的 4 条白线共用的 id（只有本机器的模板里有）。 */
    public static final String ENERGY_HOVER_ID = "ui:assembler_energy_hover";

    /** 箭头进度条的 id（MBD2 的 recipe-logic 也绑这个）。 */
    private static final String BAR_ID = "ui:progress_bar";

    /** 能量条的 id（MBD2 的 FE trait 绑这个）。 */
    private static final String ENERGY_ID = "ui:energy";

    private BasicAssemblerUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        if (ui == null) {
            return;
        }
        bindProgressPercent(ui);
        bindEnergyHover(ui);
    }

    /** 箭头下方的进度百分比：每帧按进度条归一化值刷新文本。 */
    private static void bindProgressPercent(UI ui) {
        final List<Label> labels = ui.selectId(PERCENT_ID, Label.class).toList();
        if (labels.isEmpty()) {
            return;
        }
        final List<ProgressBar> bars = ui.selectId(BAR_ID, ProgressBar.class).toList();
        if (bars.isEmpty()) {
            return;
        }
        final ProgressBar bar = bars.get(0);
        for (Label label : labels) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> Component.literal(
                    Math.round(bar.getNormalizedValue() * 100.0F) + "%")));
        }
    }

    /**
     * 能量条光标悬停时显示外扩 1px 的白色描边（与固化机 {@code outline()} 同一画法）。
     *
     * <p>用 TICK 轮询 {@code isSelfOrChildHover()} 而不是 MOUSE_ENTER/LEAVE：
     * 鼠标可能落在能量条内部的 bar / 标签上，进出事件在子元素上触发后不保证冒泡到父级；
     * 而 TICK 只在该元素注册了监听时才由 {@code screenTick} 派发，开销可以忽略。
     *
     * <p>只在状态翻转时改 {@code display}，避免每帧触发布局。
     */
    private static void bindEnergyHover(UI ui) {
        final List<UIElement> outlines = ui.selectId(ENERGY_HOVER_ID, UIElement.class).toList();
        if (outlines.isEmpty()) {
            return;
        }
        final List<ProgressBar> bars = ui.selectId(ENERGY_ID, ProgressBar.class).toList();
        if (bars.isEmpty()) {
            return;
        }
        final ProgressBar energy = bars.get(0);
        for (UIElement line : outlines) {
            line.setDisplay(false);
        }
        final boolean[] hovered = {false};
        energy.addEventListener(UIEvents.TICK, event -> {
            final boolean now = energy.isSelfOrChildHover();
            if (now == hovered[0]) {
                return;
            }
            hovered[0] = now;
            for (UIElement line : outlines) {
                line.setDisplay(now);
            }
        });
    }
}
