package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.machine.IMultiController;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import net.minecraft.ChatFormatting;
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
 * 「树木栽培场」的 Jade（玉）压缩层。
 *
 * <p>2026-12-11 用户反馈：栽培场 25 个并行培育线程在 Jade 里逐行列出
 * （{@code main:1: ...} ~ {@code main:25: ...} + 每线程一条进度条），tooltip 直接刷屏。
 *
 * <p>根源：MBD2 的 {@code RecipeLogicProvider} 把每个非主线程 recipe logic 都写进
 * serverData 的 {@code recipe_logics} 列表，客户端逐条渲染。
 *
 * <p>处理：
 * <ul>
 *   <li>服务端 {@link ServerTrimmer}：对栽培场主控把 {@code recipe_logics} 列表整个删掉，
 *       只保留主 logic 状态行与进度条（Jade 对 serverData 的收集按注册顺序执行，
 *       若早于 MBD2 执行会被覆盖回 25 条——那种情形只是压缩失效，无副作用）。</li>
 *   <li>客户端 {@link ClientTooltip}：补一行「培育线程 ×25 并行」摘要。</li>
 * </ul>
 * Jade 15 的 TextElement 没有公开读文本 API，所以无法在客户端按「main:」前缀过滤，
 * 只能在服务端动数据。
 */
@WailaPlugin("unbound")
public final class TreeYardJadePlugin implements IWailaPlugin {

    @Override
    public void register(IWailaCommonRegistration registration) {
        registration.registerBlockDataProvider(ServerTrimmer.INSTANCE, Block.class);
    }

    @Override
    public void registerClient(IWailaClientRegistration registration) {
        registration.registerBlockComponent(ClientTooltip.INSTANCE, Block.class);
    }

    /** 是不是栽培场主控。 */
    private static boolean isTreeYard(BlockAccessor accessor) {
        BlockEntity be = accessor.getBlockEntity();
        if (!(be instanceof IMultiController controller) || !controller.isFormed()) {
            return false;
        }
        return controller instanceof MBDMachine machine
                && TreeCultivationYardMachine.ID.equals(machine.getDefinition().id());
    }

    /** 服务端：删掉 25 线程的附属 logic 列表。 */
    private enum ServerTrimmer implements IServerDataProvider<BlockAccessor> {
        INSTANCE;

        private final ResourceLocation uid =
                ResourceLocation.fromNamespaceAndPath("unbound", "tree_yard_server");

        @Override
        public void appendServerData(net.minecraft.nbt.CompoundTag data, BlockAccessor accessor) {
            if (isTreeYard(accessor)) {
                data.remove("recipe_logics");
            }
        }

        @Override
        public ResourceLocation getUid() {
            return uid;
        }
    }

    /** 客户端：补一行线程摘要。 */
    private enum ClientTooltip implements IBlockComponentProvider {
        INSTANCE;

        private final ResourceLocation uid =
                ResourceLocation.fromNamespaceAndPath("unbound", "tree_yard_client");

        @Override
        public void appendTooltip(ITooltip tooltip, BlockAccessor accessor, IPluginConfig config) {
            if (!isTreeYard(accessor)) {
                return;
            }
            if (accessor.getBlockEntity() instanceof IMultiController controller
                    && controller instanceof MBDMachine machine) {
                int threads = machine.getRecipeLogics().size();
                if (threads > 1) {
                    tooltip.add(Component.translatable(
                            "gui.new_horizoncore.tree_cultivation_yard.threads", threads)
                            .withStyle(ChatFormatting.GRAY));
                }
            }
        }

        @Override
        public ResourceLocation getUid() {
            return uid;
        }
    }
}
