package me.moltea.newhorizon.registry;

import java.util.List;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.item.ElectricDrillItem;
import me.moltea.newhorizon.item.ElectricChainsawItem;
import me.moltea.newhorizon.item.MobileBatteryItem;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.registries.DeferredHolder;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 创造模式页「UNBOUND-新视野：世界」。
 *
 * <p><b>为什么由本模组注册而不是 KubeJS</b>：本包使用的 KubeJS（2101.7.x）只提供
 * {@code StartupEvents.modifyCreativeTab} 修改<b>已有</b>页，没有新建页的注册类型
 * （{@code ItemBuilder} 里的报错文案即「use StartupEvents.modifyCreativeTab!」）。
 * 新建页只能走 Java 的 {@link Registries#CREATIVE_MODE_TAB}。
 *
 * <p><b>为什么不叫 unbound:world</b>：unbound 自己已有一个 {@code unbound:worlds} 页
 * （{@code ModTab.WORLDS}，ModBlocks / ModOres / ModFlora 等都在往里加东西），
 * 只是缺 {@code itemGroup.unbound.worlds} 的翻译，游戏里显示成原始键名。
 * 为避免同一语义出现两个页，本页独立放在 {@code new_horizoncore:worlds}。
 *
 * <p><b>内容</b>：冷阱世界要素 —— 三层水冰 + 冰霜风化层 + 四株植被 + 巨坑带四种方块。
 * 物品本体由 KubeJS 注册（{@code kubejs:*}），这里在 displayItems 生成时按 id 从
 * {@link BuiltInRegistries#ITEM} 现取，因此不持有 Item 引用、不受注册顺序影响；
 * 若某个 id 不存在只是跳过，不会崩。
 */
public final class NHCreativeTabs {

    /**
     * 结构构建器挂到 UNBOUND「设备」页（2026-12-10）。
     *
     * <p>为什么不能用 KubeJS 的 {@code StartupEvents.modifyCreativeTab}：
     * KubeJS startup 阶段早于 Java 物品注册，拿 new_horizoncore 的物品会报
     * "Item with ID ... does not exist"。这里用 NeoForge 的创造页事件，时机正确。
     */
    @net.neoforged.bus.api.SubscribeEvent
    public static void onBuildTab(net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent event) {
        if (!event.getTabKey().location().equals(
                net.minecraft.resources.ResourceLocation.fromNamespaceAndPath("unbound", "devices"))) {
            return;
        }
        event.accept(NHItems.STRUCTURE_BUILDER.get());
        // 精英芯片处理核心（2026-12-11）：GT 电路贴图改色相的 JAR 注册物品
        event.accept(NHItems.ELITE_CHIP_CORE.get());
        // 微型精英集成电路（2026-12-12）：GT nano_processor 改色，与电路芯片共用专用标签
        event.accept(NHItems.MICRO_ELITE_CIRCUIT.get());
        // 精英集成电路（2026-12-12）：GT nano_processor_assembly 原样贴图，与高级电路芯片共用专用标签
        event.accept(NHItems.ELITE_INTEGRATED_CIRCUIT.get());
        // 离子推进器（2026-12-13）：栅格式静电离子推力器，COREMOD 注册
        event.accept(NHItems.ION_THRUSTER.get());
        // HV 精英高端部件 ×8（2026-12-14）：GT 原素材改色为外壳深蓝配色，COREMOD 注册
        event.accept(NHItems.ELITE_CONVEYOR.get());
        event.accept(NHItems.ELITE_PUMP.get());
        event.accept(NHItems.ELITE_MOTOR.get());
        event.accept(NHItems.ELITE_PISTON.get());
        event.accept(NHItems.ELITE_EMITTER.get());
        event.accept(NHItems.ELITE_SENSOR.get());
        event.accept(NHItems.ELITE_ROBOT_ARM.get());
        event.accept(NHItems.ELITE_FIELD_GENERATOR.get());
        // 移动电池 ×2（2026-12-13）：设备页各放两款——空电池 + 满电池（和工具一致）
        for (var battery : java.util.List.of(
                NHItems.SMALL_MOBILE_BATTERY.get(), NHItems.MEDIUM_MOBILE_BATTERY.get())) {
            ItemStack empty = new ItemStack(battery);
            MobileBatteryItem.setEnergy(empty, 0);
            event.accept(empty);
            ItemStack full = new ItemStack(battery);
            MobileBatteryItem.setEnergy(full, battery.capacity());
            event.accept(full);
        }
    }

    public static final DeferredRegister<CreativeModeTab> TABS =
            DeferredRegister.create(Registries.CREATIVE_MODE_TAB, NewHorizonCore.MODID);

    /** 展示顺序：三层冰 → 风化层 → 四株植被（苔 / 棘草 / 瓮草两段 / 月露果四段）→ 月露果种子。 */
    private static final List<String> WORLD_ITEMS = List.of(
            // 2026-12-10：结构构建器（MBD 多方块一键成型），先挂在自己的页保证能找到
            "new_horizoncore:structure_builder",
            "kubejs:water_ice",
            "kubejs:mid_water_ice",
            "kubejs:deep_water_ice",
            "kubejs:frost_regolith",
            "kubejs:frost_moss",
            "kubejs:rime_thistle",
            "kubejs:frost_pitcher_bottom",
            "kubejs:frost_pitcher_top",
            "kubejs:moondew_seg0",
            "kubejs:moondew_seg1",
            "kubejs:moondew_seg2",
            "kubejs:moondew_seg3",
            "kubejs:moondew_seed",
            // 巨坑带（2026-12-08）：撞击层 / 沉淀层 / 赛特斯石英矿 / 福鲁克伊斯矿
            "new_horizoncore:impact_rock",
            "new_horizoncore:sediment_rock",
            "new_horizoncore:certus_ore",
            "new_horizoncore:fluix_ore"
    );

    public static final DeferredHolder<CreativeModeTab, CreativeModeTab> WORLDS =
            TABS.register("worlds", () -> CreativeModeTab.builder(CreativeModeTab.Row.TOP, 0)
                    .title(Component.translatable("itemGroup.new_horizoncore.worlds"))
                    .icon(NHCreativeTabs::tabIcon)
                    .displayItems((params, output) -> {
                        for (String id : WORLD_ITEMS) {
                            ItemStack stack = stackOf(id);
                            if (!stack.isEmpty()) {
                                output.accept(stack);
                            }
                        }
                    })
                    .build());

    /**
     * 「UNBOUND-新视野：材料」—— 自研合金材料独立成页（2026-12-10 用户要求）。
     *
     * <p>此前自研合金（高强度吸热合金 / 高强度导热合金）没有归属页，只能在搜索里翻。
     * 现在单独开页：吸热合金（银基，吸热面）+ 面板，导热合金（铜基，导走热 / 加热体外壳）。
     */
    private static final List<String> MATERIAL_ITEMS = List.of(
            "kubejs:hs_heat_alloy_ingot",
            "kubejs:hs_heat_alloy_panel",
            "kubejs:hs_thermal_alloy_ingot",
            // 极高压线圈（2026-12-14）：石墨烯材质，COREMOD 注册
            "new_horizoncore:extreme_hv_coil"
    );

    public static final DeferredHolder<CreativeModeTab, CreativeModeTab> MATERIALS =
            TABS.register("materials", () -> CreativeModeTab.builder(CreativeModeTab.Row.TOP, 1)
                    .title(Component.translatable("itemGroup.new_horizoncore.materials"))
                    .icon(NHCreativeTabs::materialIcon)
                    .displayItems((params, output) -> {
                        for (String id : MATERIAL_ITEMS) {
                            ItemStack stack = stackOf(id);
                            if (!stack.isEmpty()) {
                                output.accept(stack);
                            }
                        }
                    })
                    .build());

    /**
     * 「UNBOUND-新视野：工具页」—— 扳手四质感独立成页（2026-12-12 用户要求）。
     * 顺序：铜 → 钢 → 复合合金 → 钛（钛即原版白，压轴）。
     */
    private static final List<String> TOOL_ITEMS = List.of(
            // 机械扳手 ×4
            "new_horizoncore:copper_wrench",
            "new_horizoncore:steel_wrench",
            "new_horizoncore:composite_alloy_wrench",
            "new_horizoncore:titanium_wrench",
            // 剪线钳握把 ×4（木质/电木/橡胶/四氟乙烯）
            "new_horizoncore:grip_wood",
            "new_horizoncore:grip_bakelite",
            "new_horizoncore:grip_rubber",
            "new_horizoncore:grip_ptfe",
            // 剪线钳头 ×4（铜/钢/复合/钛）
            "new_horizoncore:head_copper",
            "new_horizoncore:head_steel",
            "new_horizoncore:head_composite_alloy",
            "new_horizoncore:head_titanium",
            // 完整剪线钳 ×4（ULV/LV/LV/MV）
            "new_horizoncore:copper_wire_cutter",
            "new_horizoncore:steel_wire_cutter",
            "new_horizoncore:composite_alloy_wire_cutter",
            "new_horizoncore:titanium_wire_cutter",
            // 电动钻头系列 ×6（2026-12-13）
            // 钻头头 ×2（基础复合 / 高级原色）
            "new_horizoncore:basic_drill_head",
            "new_horizoncore:advanced_drill_head",
            // 电动单元 ×2（基础 LV 复合握把 / 高级 MV 白握把）
            "new_horizoncore:basic_power_unit",
            "new_horizoncore:advanced_power_unit",
            // 完整电钻 ×2（基础 / 高级）
            "new_horizoncore:basic_electric_drill",
            "new_horizoncore:advanced_electric_drill",
            // 电动链锯系列 ×6（2026-12-13）
            // 链锯头 ×2（基础复合 / 高级原色）
            "new_horizoncore:basic_chainsaw_head",
            "new_horizoncore:advanced_chainsaw_head",
            // 链锯电动单元 ×2（基础蓝青 / 高级灰白）
            "new_horizoncore:basic_chainsaw_power_unit",
            "new_horizoncore:advanced_chainsaw_power_unit",
            // 完整链锯 ×2（基础 / 高级）
            "new_horizoncore:basic_electric_chainsaw",
            "new_horizoncore:advanced_electric_chainsaw"
    );

    public static final DeferredHolder<CreativeModeTab, CreativeModeTab> TOOLS =
            TABS.register("tools", () -> CreativeModeTab.builder(CreativeModeTab.Row.TOP, 2)
                    .title(Component.translatable("itemGroup.new_horizoncore.tools"))
                    .icon(NHCreativeTabs::toolIcon)
                    .displayItems((params, output) -> {
                        for (String id : TOOL_ITEMS) {
                            ItemStack stack = stackOf(id);
                            if (stack.isEmpty()) {
                                continue;
                            }
                            // 完整电钻/链锯：创造栏给两把——没电款（配方同款）+ 满电款。
                            if (stack.getItem() instanceof ElectricDrillItem) {
                                ItemStack empty = stack.copy();
                                ElectricDrillItem.setCharge(empty, 0);
                                output.accept(empty);
                                ItemStack full = stack.copy();
                                ElectricDrillItem.setCharge(full, ElectricDrillItem.getMaxCharge(full));
                                output.accept(full);
                            } else if (stack.getItem() instanceof ElectricChainsawItem) {
                                ItemStack empty = stack.copy();
                                ElectricChainsawItem.setCharge(empty, 0);
                                output.accept(empty);
                                ItemStack full = stack.copy();
                                ElectricChainsawItem.setCharge(full, ElectricChainsawItem.getMaxCharge(full));
                                output.accept(full);
                            } else {
                                output.accept(stack);
                            }
                        }
                    })
                    .build());

    /** 页图标：钛扳手（原版白），没注册就退到铜扳手，再退到铁锭。 */
    private static ItemStack toolIcon() {
        ItemStack stack = stackOf("new_horizoncore:titanium_wrench");
        if (stack.isEmpty()) {
            stack = stackOf("new_horizoncore:copper_wrench");
        }
        return stack.isEmpty() ? new ItemStack(Items.IRON_PICKAXE) : stack;
    }

    /** 页图标：表层水冰；万一它还没注册，退到浮冰，避免图标为空导致客户端崩。 */
    private static ItemStack tabIcon() {
        ItemStack stack = stackOf("kubejs:water_ice");
        return stack.isEmpty() ? new ItemStack(Items.PACKED_ICE) : stack;
    }

    /** 页图标：吸热合金锭；没注册就退到导热合金锭，再退到铁锭。 */
    private static ItemStack materialIcon() {
        ItemStack stack = stackOf("kubejs:hs_heat_alloy_ingot");
        if (stack.isEmpty()) {
            stack = stackOf("kubejs:hs_thermal_alloy_ingot");
        }
        return stack.isEmpty() ? new ItemStack(Items.IRON_INGOT) : stack;
    }

    private static ItemStack stackOf(String id) {
        Item item = BuiltInRegistries.ITEM.get(ResourceLocation.parse(id));
        if (item == null || item == Items.AIR) {
            return ItemStack.EMPTY;
        }
        return new ItemStack(item);
    }

    public static void register(IEventBus modBus) {
        TABS.register(modBus);
        modBus.register(NHCreativeTabs.class);
    }

    private NHCreativeTabs() {
    }
}
