package me.moltea.newhorizon.compat;

import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import me.moltea.newhorizon.NewHorizonCore;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * MBD2 机器注册通道的接入点（POC 阶段只打日志，不注册任何机器）。
 *
 * <p>MBD2 的机器不是方块，而是 {@code MBDMachineDefinition}：它在 MOD 总线上广播
 * {@link MBDRegistryEvent.Machine}，任何 mod 的监听器都可以 {@code event.register(...)}。
 * 这也是「船坞/装配机不必住在 unbound jar 里」的技术依据。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class NHMachineHooks {

    private NHMachineHooks() {
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        NewHorizonCore.LOG.info("[POC] 已收到 MBDRegistryEvent.Machine —— 跨 mod 机器注册通道可用");
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        NewHorizonCore.LOG.info("[POC] 已收到 MBDRegistryEvent.MBDRecipeType —— 配方类型注册通道可用");
    }
}
