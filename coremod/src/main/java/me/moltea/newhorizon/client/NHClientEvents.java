package me.moltea.newhorizon.client;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.client.gui.ElectrodePressScreen;
import me.moltea.newhorizon.client.gui.IceMelterScreen;
import me.moltea.newhorizon.registry.NHBlockEntities;
import me.moltea.newhorizon.registry.NHMenus;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.client.event.EntityRenderersEvent;
import net.neoforged.neoforge.client.event.RegisterMenuScreensEvent;

/**
 * 客户端注册（只在物理客户端加载）。
 *
 * <p>本模组第一个客户端渲染入口：给 {@code csp_rotor} 的方块实体挂上 3D 转子渲染器。
 * 用 {@code value = Dist.CLIENT} 的 {@code @EventBusSubscriber} 即可，不需要单独的 client 主类。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD, value = Dist.CLIENT)
public final class NHClientEvents {

    private NHClientEvents() {
    }

    @SubscribeEvent
    public static void onRegisterRenderers(EntityRenderersEvent.RegisterRenderers event) {
        event.registerBlockEntityRenderer(NHBlockEntities.ROTOR.get(), RotorRenderer::new);
    }

    /**
     * 菜单 → 界面。
     *
     * <p>写 lambda 是因为 {@code MenuScreens.ScreenConstructor} 在补丁版客户端 jar 里
     * 已经是 {@code public}（build.py 把 patched jar 排在 classpath 最前），
     * 不需要像 unbound 的 {@code GtScreens} 那样用 {@code Proxy} 反射兜底。
     */
    @SubscribeEvent
    public static void onRegisterScreens(RegisterMenuScreensEvent event) {
        event.register(NHMenus.ELECTRODE_PRESS.get(), ElectrodePressScreen::new);
        event.register(NHMenus.ICE_MELTER.get(), IceMelterScreen::new);
    }
}
