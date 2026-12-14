package me.moltea.newhorizon;

import me.moltea.newhorizon.registry.NHBlockEntities;
import me.moltea.newhorizon.registry.NHBlocks;
import me.moltea.newhorizon.registry.NHCreativeTabs;
import me.moltea.newhorizon.registry.NHItems;
import me.moltea.newhorizon.registry.NHMenus;
import me.moltea.newhorizon.worldgen.NHWorldgen;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * UNBOUND: New Horizon Core —— 独立附属模组（POC 骨架）。
 *
 * <p>目标：把原本住在 KubeJS 脚本与 unbound jar 补丁里的内容，逐步迁到自己的 modid 下，
 * 使整合包在 unbound / MBD2 等上游大版本更新时的维护成本从「重打别人的 jar」降为
 * 「只修极少数 mixin 断点」。
 *
 * <p>本轮 POC 只验证三件事，不迁任何玩法内容：
 * <ol>
 *   <li>独立 jar 能被 NeoForge 正常加载、注册方块/物品（DeferredRegister 链路通）</li>
 *   <li>能往 unbound 已有的创造页 {@code unbound:devices} 追加条目（跨 mod 集成通）</li>
 *   <li>能订阅 MBD2 的 {@code MBDRegistryEvent.Machine}（本类未见，见 compat.NHMachineHooks）</li>
 * </ol>
 */
@Mod(NewHorizonCore.MODID)
public final class NewHorizonCore {

    /** modid：Minecraft 只允许小写字母、数字、下划线。 */
    public static final String MODID = "new_horizoncore";
    public static final String NAME = "Unbound: New Horizon Core";
    public static final String VERSION = "0.1.0-poc";

    public static final Logger LOG = LoggerFactory.getLogger(NAME);

    public NewHorizonCore(IEventBus modBus) {
        NHBlocks.register(modBus);
        // 必须在 NHBlocks 之后：方块实体类型要引用已注册的转子方块
        NHBlockEntities.register(modBus);
        // 菜单类型要在方块实体之后（构造器里会查方块实体类型）
        NHMenus.register(modBus);
        NHItems.register(modBus);
        NHCreativeTabs.register(modBus);
        NHWorldgen.register(modBus);
        LOG.info("[{}] 构造完成 (modid={}, version={})", NAME, MODID, VERSION);
    }
}
