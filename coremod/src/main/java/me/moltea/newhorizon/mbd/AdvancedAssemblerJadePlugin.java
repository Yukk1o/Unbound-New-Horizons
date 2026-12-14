package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalStorage;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.Locale;
import mekanism.api.chemical.ChemicalStack;
import net.minecraft.ChatFormatting;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.fluids.FluidStack;
import snownee.jade.api.BlockAccessor;
import snownee.jade.api.IBlockComponentProvider;
import snownee.jade.api.IServerDataProvider;
import snownee.jade.api.ITooltip;
import snownee.jade.api.IWailaClientRegistration;
import snownee.jade.api.IWailaCommonRegistration;
import snownee.jade.api.IWailaPlugin;
import snownee.jade.api.JadeIds;
import snownee.jade.api.WailaPlugin;
import snownee.jade.api.config.IPluginConfig;

/**
 * 「高级装配机」的 Jade（玉）覆盖层：三个罐的剩余量。
 *
 * <p>用户 2026-12-05 需求：准星指向基础装配机时要直接读到
 * <b>能量剩余 / 流体剩余 / 化学品剩余</b>，带单位（FE、mB，超过 1 B 时补桶数）。
 *
 * <p>实现要点：
 * <ul>
 *   <li>数据走 serverData —— 服务端 {@link ServerData} 每 tick 把三个罐的存量写进
 *       {@code CompoundTag}，客户端 {@link ClientTooltip} 只读这份数据。MBD2 的 trait
 *       数据不同步到客户端，客户端自己拿不到真值。</li>
 *   <li>样式与 mod 自带的 Probe（{@code me.moltea.newhorizon.compat.probe}）一致：
 *       一条彩色文本行、「标签灰 + 数值彩」，不额外加进度条 —— 否则会和 MBD2 自带的
 *       绿色配方进度条挤在一起，三根细条反而更乱。</li>
 *   <li>Jade 自带「通用能量存储 / 通用流体存储」行（priority 1000）会把 MBD2 暴露的
 *       capability 也画一遍，出现两条「空」；本 provider 的 priority 定 1500，
 *       正好在它之后跑，于是直接 {@code tooltip.remove(...)} 把那两行摘掉，只留下这里的三行。</li>
 *   <li>流体名与化学品名用 {@code Component.Serializer} 序列化成 JSON 传过去，
 *       客户端按自己的语言翻译（服务端不知道玩家用哪种语言）。</li>
 *   <li>trait 名必须与定义一致：{@code energy} / {@code fluid_input} / {@code chemical_input}
 *       （见 {@link AdvancedAssemblerMachine#buildDefinition()}）。</li>
 * </ul>
 *
 * <p>注册时机：Jade 15 在 {@code FMLLoadCompleteEvent} 扫所有 mod 文件里带
 * {@code @WailaPlugin} 注解的类（{@code ModList.getAllScanData()}），所以只要本类在
 * unbound jar 内就会自动加载，不需要 {@code META-INF/services}。
 * {@code value = "unbound"} 把插件挂到 unbound 名下：mod 没装就不加载。
 */
@WailaPlugin("unbound")
public final class AdvancedAssemblerJadePlugin implements IWailaPlugin {

    /** 本插件在 Jade 配置里的 id；服务端数据与客户端显示共用，关掉就是整块都不显示。 */
    public static final ResourceLocation UID =
            ResourceLocation.fromNamespaceAndPath("unbound", "advanced_assembler_status");

    // serverData 的键：用 uaa_ 前缀（独立于基础机的 ua_），避免两个 Jade 插件
    // 共用同一 CompoundTag 键导致同一台机器的罐量重复显示两遍。
    private static final String K_FE = "uaa_fe";
    private static final String K_FE_MAX = "uaa_fe_max";
    private static final String K_FLUID = "uaa_fl";
    private static final String K_FLUID_MAX = "uaa_fl_max";
    private static final String K_FLUID_NAME = "uaa_fl_name";
    private static final String K_CHEM = "uaa_ch";
    private static final String K_CHEM_MAX = "uaa_ch_max";
    private static final String K_CHEM_NAME = "uaa_ch_name";

    /**
     * 必须是 public：Jade 在 FMLLoadCompleteEvent 用
     * {@code clazz.getDeclaredConstructor().newInstance()} 反射实例化插件，
     * 而 jade 与本 mod 分属不同 module —— 私有构造会直接抛
     * {@code IllegalAccessException: ... cannot access a member ... with modifiers "private"}，
     * 整个插件被跳过（日志里表现为 "Error loading plugin at ..."）。
     */
    public AdvancedAssemblerJadePlugin() {
    }

    @Override
    public void register(IWailaCommonRegistration registration) {
        // 先登记到 BlockEntity 这一层，具体是不是基础装配机由 provider 自己过滤
        registration.registerBlockDataProvider(ServerData.INSTANCE, BlockEntity.class);
    }

    @Override
    public void registerClient(IWailaClientRegistration registration) {
        registration.registerBlockComponent(ClientTooltip.INSTANCE, Block.class);
    }

    /** 取「高级装配机」的 MBD 机器实例；不是这台机器（或方块实体还没加载）时返回 null。 */
    private static MBDMachine assembler(BlockAccessor accessor) {
        BlockEntity holder = accessor.getBlockEntity();
        if (holder == null) {
            return null;
        }
        IMachine machine = IMachine.ofMachine(holder).orElse(null);
        if (!(machine instanceof MBDMachine mbd)) {
            return null;
        }
        return AdvancedAssemblerMachine.ID.equals(mbd.getDefinition().id()) ? mbd : null;
    }

    /**
     * 服务端：读三个 trait 的存储，写进 serverData。
     *
     * <p>三个 trait 一定存在（定义里都 addTraitDefinition 了），这里仍然逐个判空：
     * 蓝图预览 / 定义热重载期间可能取不到 trait，宁可少一行也不要 NPE 打断 Jade。
     */
    private enum ServerData implements IServerDataProvider<BlockAccessor> {
        INSTANCE;

        @Override
        public void appendServerData(CompoundTag data, BlockAccessor accessor) {
            MBDMachine machine = assembler(accessor);
            if (machine == null) {
                return;
            }

            ForgeEnergyCapabilityTrait energy =
                    machine.getTraitByName(ForgeEnergyCapabilityTrait.class, "energy");
            if (energy != null) {
                data.putLong(K_FE, energy.getStorage().getEnergyStored());
                data.putLong(K_FE_MAX, energy.getStorage().getMaxEnergyStored());
            }

            FluidTankCapabilityTrait fluid =
                    machine.getTraitByName(FluidTankCapabilityTrait.class, "fluid_input");
            if (fluid != null && fluid.storages.length > 0) {
                FluidStorage tank = fluid.storages[0];
                data.putLong(K_FLUID, tank.getFluidAmount());
                data.putLong(K_FLUID_MAX, tank.getCapacity());
                FluidStack stack = tank.getFluid();
                if (!stack.isEmpty()) {
                    data.putString(K_FLUID_NAME, Component.Serializer.toJson(
                            stack.getHoverName(), accessor.getLevel().registryAccess()));
                }
            }

            ChemicalTankCapabilityTrait chemical =
                    machine.getTraitByName(ChemicalTankCapabilityTrait.class, "chemical_input");
            if (chemical != null && chemical.storages.length > 0) {
                ChemicalStorage tank = chemical.storages[0];
                data.putLong(K_CHEM, tank.getStored());
                data.putLong(K_CHEM_MAX, tank.getCapacity());
                ChemicalStack stack = tank.getStack();
                if (!stack.isEmpty()) {
                    data.putString(K_CHEM_NAME, Component.Serializer.toJson(
                            stack.getTextComponent(), accessor.getLevel().registryAccess()));
                }
            }
        }

        @Override
        public boolean shouldRequestData(BlockAccessor accessor) {
            // 不是基础装配机就不发这个包，省掉其它方块的一次同步
            return assembler(accessor) != null;
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }
    }

    /**
     * 客户端：把 serverData 画成 能量 → 流体 → 化学品 三行，顺序与机器 GUI 里三条罐一致。
     *
     * <p>数值格式 {@code 12,000 / 32,000 mB}，超过 1 B 时追加 {@code (12.0 B)}。
     */
    private enum ClientTooltip implements IBlockComponentProvider {
        INSTANCE;

        @Override
        public void appendTooltip(ITooltip tooltip, BlockAccessor accessor, IPluginConfig config) {
            CompoundTag data = accessor.getServerData();
            if (!data.contains(K_FE) && !data.contains(K_FLUID) && !data.contains(K_CHEM)) {
                return;
            }

            // 这台机器固定用本插件的三行（能量/流体/化学品），格式统一、带容量；
            // 先摘掉 Jade 的通用能量/通用流体行，否则会和这三行叠成两条「空」。
            // 通用物品存储行保留 —— 那是机器里 9 个槽的实际内容，不重复。
            tooltip.remove(JadeIds.UNIVERSAL_ENERGY_STORAGE);
            tooltip.remove(JadeIds.UNIVERSAL_FLUID_STORAGE);

            if (data.contains(K_FE)) {
                tooltip.add(line("gui.unbound.advanced_assembler.energy", null,
                        data.getLong(K_FE), data.getLong(K_FE_MAX), "FE", ChatFormatting.RED));
            }

            if (data.contains(K_FLUID)) {
                tooltip.add(line("gui.unbound.advanced_assembler.fluid",
                        name(data, K_FLUID_NAME, accessor),
                        data.getLong(K_FLUID), data.getLong(K_FLUID_MAX), "mB", ChatFormatting.AQUA));
            }

            if (data.contains(K_CHEM)) {
                tooltip.add(line("gui.unbound.advanced_assembler.chemical",
                        name(data, K_CHEM_NAME, accessor),
                        data.getLong(K_CHEM), data.getLong(K_CHEM_MAX), "mB", ChatFormatting.LIGHT_PURPLE));
            }
        }

        /** 排在 Jade 内置通用能量（1000）之后、unbound 自己的清理组件（2000）之前。 */
        @Override
        public int getDefaultPriority() {
            return 1500;
        }

        @Override
        public ResourceLocation getUid() {
            return UID;
        }

        /** 一行「标签 + 内容名 + 现存 / 容量 单位」；内容名为空时只显示数字。 */
        private static Component line(String labelKey, Component name,
                                      long value, long max, String unit, ChatFormatting color) {
            MutableComponent text = Component.translatable(labelKey).withStyle(ChatFormatting.GRAY);
            if (name != null) {
                text.append(Component.literal(" "))
                        .append(name.copy().withStyle(color));
            }
            text.append(Component.literal(
                            " " + num(value) + " / " + num(max) + " " + unit + buckets(value, unit))
                    .withStyle(color));
            return text;
        }

        private static Component name(CompoundTag data, String key, BlockAccessor accessor) {
            if (!data.contains(key)) {
                return null;
            }
            return Component.Serializer.fromJson(data.getString(key), accessor.getLevel().registryAccess());
        }

        /** 千位分节：12,000 而不是 12000 —— Jade 一行塞得下，读起来快。 */
        private static String num(long value) {
            return String.format(Locale.ROOT, "%,d", value);
        }

        /** 大数值补一条桶换算；小于 1 B 时补了也是 0.01 B，没意义就不写。 */
        private static String buckets(long value, String unit) {
            if (!"mB".equals(unit) || value < 1_000L) {
                return "";
            }
            return String.format(Locale.ROOT, " (%.1f B)", value / 1_000.0D);
        }
    }
}
