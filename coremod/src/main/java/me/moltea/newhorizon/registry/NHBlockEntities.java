package me.moltea.newhorizon.registry;

import java.util.function.Supplier;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.block.ElectrodePressBlockEntity;
import me.moltea.newhorizon.block.IceMelterBlockEntity;
import me.moltea.newhorizon.block.RotorBlockEntity;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 方块实体类型注册。
 *
 * <p>目前只有「汽轮机转子」一个：它需要存转速并同步给客户端，
 * 才能让 {@code client.RotorRenderer} 转起来。
 */
public final class NHBlockEntities {

    public static final DeferredRegister<BlockEntityType<?>> TYPES =
            DeferredRegister.create(Registries.BLOCK_ENTITY_TYPE, NewHorizonCore.MODID);

    public static final Supplier<BlockEntityType<RotorBlockEntity>> ROTOR =
            TYPES.register("csp_rotor", () -> BlockEntityType.Builder
                    .of(RotorBlockEntity::new, NHBlocks.CSP_ROTOR.get())
                    .build(null));

    /** 电极成型机：物品（粉料 / 模具 / 产出）+ FE + 杂酚油罐 + 容器菜单。 */
    public static final Supplier<BlockEntityType<ElectrodePressBlockEntity>> ELECTRODE_PRESS =
            TYPES.register("electrode_press", () -> BlockEntityType.Builder
                    .of(ElectrodePressBlockEntity::new, NHBlocks.ELECTRODE_PRESS.get())
                    .build(null));

    /** 水冰熔水器：水冰槽 + FE + 出水罐 + 容器菜单。 */
    public static final Supplier<BlockEntityType<IceMelterBlockEntity>> ICE_MELTER =
            TYPES.register("ice_melter", () -> BlockEntityType.Builder
                    .of(IceMelterBlockEntity::new, NHBlocks.ICE_MELTER.get())
                    .build(null));

    private NHBlockEntities() {
    }

    /** 必须在 {@link NHBlocks#register} 之后调用（方块要先注册，这里才拿得到方块实例）。 */
    public static void register(IEventBus modBus) {
        TYPES.register(modBus);
    }
}
