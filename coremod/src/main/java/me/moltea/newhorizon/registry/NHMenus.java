package me.moltea.newhorizon.registry;

import java.util.function.Supplier;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.menu.ElectrodePressMenu;
import me.moltea.newhorizon.menu.IceMelterMenu;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.inventory.MenuType;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.common.extensions.IMenuTypeExtension;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 容器菜单类型注册。
 *
 * <p>用 {@link IMenuTypeExtension#create} 而不是裸 {@code new MenuType<>(...)}：
 * 客户端的菜单需要知道方块坐标才能摸到方块实体，所以要允许服务端在开界面时
 * 往 {@code RegistryFriendlyByteBuf} 里多写一个 {@code BlockPos}。
 */
public final class NHMenus {

    public static final DeferredRegister<MenuType<?>> MENUS =
            DeferredRegister.create(Registries.MENU, NewHorizonCore.MODID);

    public static final Supplier<MenuType<ElectrodePressMenu>> ELECTRODE_PRESS =
            MENUS.register("electrode_press",
                    () -> IMenuTypeExtension.create(ElectrodePressMenu::new));

    public static final Supplier<MenuType<IceMelterMenu>> ICE_MELTER =
            MENUS.register("ice_melter",
                    () -> IMenuTypeExtension.create(IceMelterMenu::new));

    private NHMenus() {
    }

    public static void register(IEventBus modBus) {
        MENUS.register(modBus);
    }
}
