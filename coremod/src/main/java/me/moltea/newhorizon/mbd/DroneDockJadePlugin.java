package me.moltea.newhorizon.mbd;

import me.moltea.newhorizon.item.DockDimensionCards;
import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import net.minecraft.ChatFormatting;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import snownee.jade.api.BlockAccessor;
import snownee.jade.api.IBlockComponentProvider;
import snownee.jade.api.IServerDataProvider;
import snownee.jade.api.ITooltip;
import snownee.jade.api.IWailaClientRegistration;
import snownee.jade.api.IWailaCommonRegistration;
import snownee.jade.api.IWailaPlugin;
import snownee.jade.api.WailaPlugin;
import snownee.jade.api.config.IPluginConfig;

/**
 * 「无人机发射船坞」主控的 Jade（玉）提示：结构限制 + 接口统计 + 维度卡状态。
 *
 * <p>用户 2026-12-07 要求：把接口总数量、各种上限、维度卡规则直接写进主控 TIPS，
 * 不要玩家去翻文档。
 *
 * <p>数据走 serverData（服务端算、客户端只读），理由同其他 Jade 插件：
 * 接口数量和卡槽内容只有服务端能可靠拿到。
 */
@WailaPlugin("unbound")
public final class DroneDockJadePlugin implements IWailaPlugin {

    public static final ResourceLocation UID =
            ResourceLocation.fromNamespaceAndPath("unbound", "drone_dock_info");

    private static final String K_IN = "ddc_in";
    private static final String K_OUT = "ddc_out";
    private static final String K_EN = "ddc_en";
    private static final String K_WH = "ddc_wh";
    private static final String K_DIM = "ddc_dim";
    /** 0 = 免卡（太空/星球）；1 = 卡已插；2 = 缺卡；3 = 该维度没出卡。 */
    private static final String K_STATE = "ddc_state";
    private static final String K_CARD = "ddc_card";

    /** 必须是 public：Jade 用反射 newInstance 实例化插件（详见 AdvancedAssemblerJadePlugin 注释）。 */
    public DroneDockJadePlugin() {
    }

    @Override
    public void register(IWailaCommonRegistration registration) {
        registration.registerBlockDataProvider(ServerData.INSTANCE, BlockEntity.class);
    }

    @Override
    public void registerClient(IWailaClientRegistration registration) {
        registration.registerBlockComponent(ClientTooltip.INSTANCE, Block.class);
    }

    /** 取船坞主控实例；接口 part / 其他机器 / 方块实体未加载 → null。 */
    private static MBDMachine dock(BlockAccessor accessor) {
        BlockEntity holder = accessor.getBlockEntity();
        if (holder == null) {
            return null;
        }
        IMachine machine = IMachine.ofMachine(holder).orElse(null);
        if (!(machine instanceof MBDMachine mbd)) {
            return null;
        }
        return DroneDockMachine.ID.equals(mbd.getDefinition().id()) ? mbd : null;
    }

    private enum ServerData implements IServerDataProvider<BlockAccessor> {
        INSTANCE;

        @Override
        public void appendServerData(CompoundTag data, BlockAccessor accessor) {
            final MBDMachine machine = dock(accessor);
            if (machine == null) {
                return;
            }
            final DockPortPool.PortCounts counts = DockPortPool.counts(machine);
            data.putInt(K_IN, counts.inputs());
            data.putInt(K_OUT, counts.outputs());
            data.putInt(K_EN, counts.energy());
            data.putInt(K_WH, counts.warehouses());

            final Level level = machine.getLevel();
            if (level == null) {
                return;
            }
            final ResourceKey<Level> dim = level.dimension();
            data.putString(K_DIM, dim.location().toString());
            if (DockDimensionCards.isFree(dim)) {
                data.putInt(K_STATE, 0);
                return;
            }
            final Item need = DockDimensionCards.cardFor(dim);
            if (need == null) {
                data.putInt(K_STATE, 3);
                return;
            }
            final ItemStack inSlot = DroneDockMachine.dimCardStack(machine);
            final boolean ok = !inSlot.isEmpty() && inSlot.getItem() == need;
            data.putInt(K_STATE, ok ? 1 : 2);
            data.putString(K_CARD, need.getDescription().getString());
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }
    }

    private enum ClientTooltip implements IBlockComponentProvider {
        INSTANCE;

        @Override
        public void appendTooltip(ITooltip tooltip, BlockAccessor accessor, IPluginConfig config) {
            final CompoundTag data = accessor.getServerData();
            if (!data.contains(K_DIM)) {
                return; // 不是船坞主控
            }
            tooltip.add(Component.translatable("jade.unbound.drone_dock.ports").withStyle(ChatFormatting.GRAY));
            tooltip.add(Component.translatable("jade.unbound.drone_dock.counts",
                            data.getInt(K_IN), data.getInt(K_OUT), data.getInt(K_EN), data.getInt(K_WH))
                    .withStyle(ChatFormatting.WHITE));
            tooltip.add(Component.translatable("jade.unbound.drone_dock.capacity").withStyle(ChatFormatting.DARK_GRAY));

            final String dim = data.getString(K_DIM);
            final Component state = switch (data.getInt(K_STATE)) {
                case 0 -> Component.translatable("jade.unbound.drone_dock.dim_free").withStyle(ChatFormatting.GREEN);
                case 1 -> Component.translatable("jade.unbound.drone_dock.dim_ok").withStyle(ChatFormatting.GREEN);
                case 3 -> Component.translatable("jade.unbound.drone_dock.dim_unmapped").withStyle(ChatFormatting.RED);
                default -> Component.translatable("jade.unbound.drone_dock.dim_need", data.getString(K_CARD))
                        .withStyle(ChatFormatting.GOLD);
            };
            tooltip.add(Component.translatable("jade.unbound.drone_dock.dim", dim, state)
                    .withStyle(ChatFormatting.AQUA));
            tooltip.add(Component.translatable("jade.unbound.drone_dock.rule").withStyle(ChatFormatting.DARK_GRAY));
        }

        /** 排在 Jade 内置通用行之后、其他 unbound 清理组件之前。 */
        @Override
        public int getDefaultPriority() {
            return 1600;
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }
    }
}
