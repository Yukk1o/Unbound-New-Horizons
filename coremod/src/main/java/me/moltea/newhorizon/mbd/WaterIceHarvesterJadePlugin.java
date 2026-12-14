package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceLocation;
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
 * 「水冰采集器」的 Jade（玉）悬停提示：准星指向机器方块时显示当前状态 / 不工作原因。
 *
 * <p>数据走 serverData：服务端 {@link ServerData} 每 tick 把状态码写进 CompoundTag，
 * 客户端 {@link ClientTooltip} 只读这份数据 —— MBD2 的 trait 数据不同步到客户端，
 * 客户端自己拿不到状态真值（与 {@link AdvancedAssemblerJadePlugin} 同一套做法）。
 *
 * <p>文案与机器 GUI 状态行共用 {@link WaterIceHarvesterMachine#statusText(int)}，
 * 保证两处提示完全一致。语言由客户端按自己语言翻译（服务端只传状态码 int）。
 */
@WailaPlugin(NewHorizonCore.MODID)
public final class WaterIceHarvesterJadePlugin implements IWailaPlugin {

    /** Jade 配置里的 id；服务端数据与客户端显示共用。 */
    public static final ResourceLocation UID =
            ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, "water_ice_harvester_status");

    /** serverData 键：状态 int。 */
    private static final String K_STATUS = "wih_status";

    /** 必须 public：Jade 反射实例化插件，私有构造会抛 IllegalAccessException。 */
    public WaterIceHarvesterJadePlugin() {
    }

    @Override
    public void register(IWailaCommonRegistration registration) {
        registration.registerBlockDataProvider(ServerData.INSTANCE, BlockEntity.class);
    }

    @Override
    public void registerClient(IWailaClientRegistration registration) {
        registration.registerBlockComponent(ClientTooltip.INSTANCE, Block.class);
    }

    /** 只有水冰采集器的方块实体才返回机器实例。 */
    private static MBDMachine harvester(BlockAccessor accessor) {
        BlockEntity holder = accessor.getBlockEntity();
        if (holder == null) {
            return null;
        }
        IMachine machine = IMachine.ofMachine(holder).orElse(null);
        if (!(machine instanceof MBDMachine mbd)) {
            return null;
        }
        return WaterIceHarvesterMachine.ID.equals(mbd.getDefinition().id()) ? mbd : null;
    }

    /** 服务端：把状态码写进 serverData。 */
    private enum ServerData implements IServerDataProvider<BlockAccessor> {
        INSTANCE;

        @Override
        public void appendServerData(CompoundTag data, BlockAccessor accessor) {
            MBDMachine machine = harvester(accessor);
            if (machine == null) {
                return;
            }
            data.putInt(K_STATUS, WaterIceHarvesterMachine.status(machine));
        }

        @Override
        public boolean shouldRequestData(BlockAccessor accessor) {
            return harvester(accessor) != null;
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }
    }

    /** 客户端：读状态码，显示与 GUI 一致的提示。 */
    private enum ClientTooltip implements IBlockComponentProvider {
        INSTANCE;

        @Override
        public void appendTooltip(ITooltip tooltip, BlockAccessor accessor, IPluginConfig config) {
            CompoundTag data = accessor.getServerData();
            if (!data.contains(K_STATUS)) {
                return;
            }
            tooltip.add(WaterIceHarvesterMachine.statusText(data.getInt(K_STATUS)));
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }
    }
}
