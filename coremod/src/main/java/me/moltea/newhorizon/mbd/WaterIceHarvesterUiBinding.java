package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import java.util.List;
import java.util.function.IntSupplier;
import me.moltea.newhorizon.NewHorizonCore;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「水冰采集器」GUI 状态行绑定：把不工作原因（下方无水冰 / 冷陷群系 / 电力 / 存储）
 * 显示到界面里。
 *
 * <p>与 {@link CombustionEngineUiBinding} 同一套机制：模板里只放一个带 id 的空 Label，
 * 真正的刷新在 {@link MachineUIEvent} 里做 —— UITemplate 走 NBT 序列化，模板里挂的
 * Java 监听器会丢，动态值只能用 {@code intValS2C} 同步。
 *
 * <p>getter 在服务端执行（读 {@code HarvesterEnergyTrait.status}），经 intValS2C 下发到
 * 客户端的 holder，再按状态码拼文本。别拆多台机器：每台机器开界面各自绑定自己的 Label。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class WaterIceHarvesterUiBinding {

    /** 模板里状态行的控件 id。 */
    public static final String STATUS_LABEL_ID = "ui:water_ice_harvester_status";

    private WaterIceHarvesterUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        final MBDMachine machine = event.getMachine();
        if (ui == null || machine == null
                || !WaterIceHarvesterMachine.ID.equals(machine.getDefinition().id())) {
            return;
        }
        final List<Label> labels = ui.selectId(STATUS_LABEL_ID, Label.class).toList();
        if (labels.isEmpty()) {
            return;
        }
        UiBind.bindRow(ui, STATUS_LABEL_ID, new IntSupplier[] {
                () -> WaterIceHarvesterMachine.status(machine),
        }, v -> WaterIceHarvesterMachine.statusText(v[0]));
    }
}
