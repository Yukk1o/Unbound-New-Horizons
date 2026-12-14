package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import net.minecraft.ChatFormatting;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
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
 * 蒸汽发电三件套（塔 / 罐 / 汽轮机）主控的 Jade 提示。
 *
 * <p>蒸汽是流体数值，直接打在准星上最直观。
 * 服务端算数塞 serverData，客户端只负责排版。
 */
@WailaPlugin("unbound")
public final class CspJadePlugin implements IWailaPlugin {

    public static final ResourceLocation UID =
            ResourceLocation.fromNamespaceAndPath("unbound", "csp_info");

    private static final String K_MACHINE = "csp_m";
    private static final String K_AMOUNT = "csp_a";
    private static final String K_CAP = "csp_c";
    private static final String K_STATE = "csp_s";
    private static final String K_EXTRA = "csp_e";
    private static final String K_SMAX = "csp_sm";
    private static final String K_FMAX = "csp_fm";

    /** 必须是 public：Jade 用反射 newInstance 实例化插件。 */
    public CspJadePlugin() {
    }

    @Override
    public void register(IWailaCommonRegistration registration) {
        registration.registerBlockDataProvider(ServerData.INSTANCE, BlockEntity.class);
    }

    @Override
    public void registerClient(IWailaClientRegistration registration) {
        registration.registerBlockComponent(ClientTooltip.INSTANCE, Block.class);
    }

    private static MBDMachine machine(BlockAccessor accessor) {
        BlockEntity holder = accessor.getBlockEntity();
        if (holder == null) {
            return null;
        }
        IMachine machine = IMachine.ofMachine(holder).orElse(null);
        return machine instanceof MBDMachine mbd ? mbd : null;
    }

    /** 读机器身上某个名字的流体 trait 的存量（mB）。 */
    private static long fluidAmount(MBDMachine machine, String name) {
        if (machine == null || name == null) {
            return 0L;
        }
        final ITrait trait = machine.getTraitByName(name);
        if (!(trait instanceof FluidTankCapabilityTrait fluid)) {
            return 0L;
        }
        if (fluid.storages == null || fluid.storages.length == 0) {
            return 0L;
        }
        return fluid.storages[0].getFluidAmount();
    }

    /** 读机器身上某个名字的流体 trait 的容量（mB）。 */
    private static long fluidCapacity(MBDMachine machine, String name) {
        if (machine == null || name == null) {
            return 0L;
        }
        final ITrait trait = machine.getTraitByName(name);
        if (!(trait instanceof FluidTankCapabilityTrait fluid)) {
            return 0L;
        }
        if (fluid.storages == null || fluid.storages.length == 0) {
            return 0L;
        }
        return fluid.storages[0].getCapacity();
    }

    private enum ServerData implements IServerDataProvider<BlockAccessor> {
        INSTANCE;

        @Override
        public void appendServerData(CompoundTag data, BlockAccessor accessor) {
            final MBDMachine machine = machine(accessor);
            if (machine == null) {
                return;
            }
            final ResourceLocation id = machine.getDefinition().id();
            final boolean formed = machine instanceof MBDMultiblockMachine multi && multi.isFormed();

            if (CspTowerMachine.ID.equals(id)) {
                data.putString(K_MACHINE, "tower");
                data.putInt(K_STATE, formed ? 1 : 0);
                data.putLong(K_AMOUNT, fluidAmount(machine, CspTowerMachine.TRAIT_STEAM));
                data.putLong(K_CAP, fluidCapacity(machine, CspTowerMachine.TRAIT_STEAM));
                data.putInt(K_SMAX, CspTowerMachine.STEAM_MAX);
                return;
            }
            if (CspTankMachine.ID.equals(id)) {
                data.putString(K_MACHINE, "tank");
                data.putInt(K_STATE, formed ? 1 : 0);
                data.putLong(K_AMOUNT, fluidAmount(machine, CspTankMachine.TRAIT_STEAM));
                data.putLong(K_CAP, fluidCapacity(machine, CspTankMachine.TRAIT_STEAM));
                return;
            }
            if (CspTurbineMachine.ID.equals(id)) {
                data.putString(K_MACHINE, "turbine");
                data.putInt(K_STATE, formed ? 1 : 0);
                data.putInt(K_SMAX, CspTurbineMachine.steamPerTick());
                data.putInt(K_FMAX, CspTurbineMachine.feMax());
            }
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
            final String kind = data.getString(K_MACHINE);
            if (kind.isEmpty()) {
                return;
            }
            final int state = data.getInt(K_STATE);
            if (state == 0) {
                tooltip.add(Component.translatable("jade.unbound.csp.unformed").withStyle(ChatFormatting.RED));
                return;
            }
            if ("turbine".equals(kind)) {
                tooltip.add(Component.translatable("jade.unbound.csp.turbine",
                        data.getInt(K_SMAX), data.getInt(K_FMAX)).withStyle(ChatFormatting.AQUA));
                return;
            }
            final long amount = data.getLong(K_AMOUNT);
            final long cap = data.getLong(K_CAP);
            tooltip.add(Component.translatable("jade.unbound.csp.steam", amount, cap)
                    .withStyle(amount > 0 ? ChatFormatting.GOLD : ChatFormatting.DARK_GRAY));
            final int pct = cap <= 0 ? 0 : (int) Math.round(amount * 100.0 / cap);
            tooltip.add(Component.translatable("jade.unbound.csp.fill", pct)
                    .withStyle(ChatFormatting.GRAY));
        }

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
