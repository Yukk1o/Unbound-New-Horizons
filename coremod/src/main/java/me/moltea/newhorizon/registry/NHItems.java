package me.moltea.newhorizon.registry;

import java.util.ArrayList;
import java.util.List;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.item.CargoDroneLightItem;
import me.moltea.newhorizon.item.ElectricDrillItem;
import me.moltea.newhorizon.item.ElectricDrillTier;
import me.moltea.newhorizon.item.ElectricChainsawItem;
import me.moltea.newhorizon.item.ElectricChainsawTier;
import me.moltea.newhorizon.item.MobileBatteryItem;
import me.moltea.newhorizon.item.MobileBatteryTier;
import me.moltea.newhorizon.item.StructureBuilderItem;
import me.moltea.newhorizon.item.DockDimensionCardItem;
import me.moltea.newhorizon.item.DockDimensionCards;
import me.moltea.newhorizon.item.FreightAddressCardItem;
import me.moltea.newhorizon.item.WrenchTier;
import me.moltea.newhorizon.item.CutterTier;
import me.moltea.newhorizon.item.WireCutterItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.PickaxeItem;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.registries.DeferredItem;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 船坞系物品注册（原 {@code me.moltea.unbound.registry.ModDrones}）。
 *
 * <p><b>命名空间故意用 {@code unbound}</b>：物品 id 必须与原版逐字节一致
 * （{@code unbound:cargo_drone_light} / {@code unbound:freight_address_card} / {@code unbound:dim_card_*}），
 * 否则玩家背包、船坞链路槽、配方、语言文件与贴图路径全部失效。
 * NeoForge 允许任意 mod 向其它命名空间注册，只要 id 不重复。
 *
 * <p>这三类物品原先由 jarpatch 注入 unbound jar 注册；迁移完成后 jarpatch 侧注册必须删除，
 * 否则同一 id 两处注册 → 注册表冲突。
 */
public final class NHItems {

    /** namespace = unbound（见类注释，不可改成 new_horizoncore）。 */
    public static final DeferredRegister.Items ITEMS = DeferredRegister.createItems("unbound");

    /**
     * 新物品专用注册表（2026-12-12）：命名空间用模组自身 {@code new_horizoncore}。
     * 与上面 {@link #ITEMS}（历史原因固定 unbound）分开，避免新物品继承 unbound 命名空间。
     */
    public static final DeferredRegister.Items CORE_ITEMS =
            DeferredRegister.createItems(NewHorizonCore.MODID);

    /**
     * 精英芯片处理核心（2026-12-11）：GT micro_processor_computer 贴图改色相（内部蓝 / 灰白外框），
     * 由 new_horizoncore JAR 注册、挂 UNBOUND「设备」页。命名空间用模组自身 modid。
     */
    public static final DeferredItem<Item> ELITE_CHIP_CORE =
            ITEMS.registerItem("elite_chip_core", props -> new Item(props.stacksTo(64)));

    /**
     * 微型精英集成电路（2026-12-12）：GT nano_processor 贴图改色（内部青蓝 / 灰白引脚），
     * 由 new_horizoncore JAR 注册、挂 UNBOUND「设备」页。与 LTX 电路芯片共用专用标签 c:circuits/lv。
     */
    public static final DeferredItem<Item> MICRO_ELITE_CIRCUIT =
            ITEMS.registerItem("micro_elite_circuit", props -> new Item(props.stacksTo(64)));

    /**
     * 精英集成电路（2026-12-12）：GT nano_processor_assembly 原样贴图，
     * 由 new_horizoncore JAR 注册、挂 UNBOUND「设备」页。与 LTX 高级电路芯片共用专用标签 c:circuits/mv。
     */
    public static final DeferredItem<Item> ELITE_INTEGRATED_CIRCUIT =
            ITEMS.registerItem("elite_integrated_circuit", props -> new Item(props.stacksTo(64)));

    // ── 扳手四质感（2026-12-12）：GTCEu 扳手成品图改色相，注册成真·镐类工具 ──
    // 耐久见 WrenchTier（铜157/钢325/复合363/钛1717），挖掘等级沿用母版，范围后定。
    // createAttributes 固定传原版镐标准值 (1.0f, -2.8f)：伤害基数+速度修正，
    // 实际攻击伤害 = 1.0 + Tier.getAttackDamageBonus()（继承母版）。
    // 配方见 kubejs/server_scripts/unbound_wrench_recipes.js（5 块对应材料的板，阶梯摆位）
    public static final DeferredItem<PickaxeItem> COPPER_WRENCH = CORE_ITEMS.registerItem(
            "copper_wrench", props -> new PickaxeItem(WrenchTier.COPPER,
                    props.attributes(PickaxeItem.createAttributes(WrenchTier.COPPER, 1.0f, -2.8f))));
    public static final DeferredItem<PickaxeItem> STEEL_WRENCH = CORE_ITEMS.registerItem(
            "steel_wrench", props -> new PickaxeItem(WrenchTier.STEEL,
                    props.attributes(PickaxeItem.createAttributes(WrenchTier.STEEL, 1.0f, -2.8f))));
    public static final DeferredItem<PickaxeItem> COMPOSITE_ALLOY_WRENCH = CORE_ITEMS.registerItem(
            "composite_alloy_wrench", props -> new PickaxeItem(WrenchTier.COMPOSITE_ALLOY,
                    props.attributes(PickaxeItem.createAttributes(WrenchTier.COMPOSITE_ALLOY, 1.0f, -2.8f))));
    public static final DeferredItem<PickaxeItem> TITANIUM_WRENCH = CORE_ITEMS.registerItem(
            "titanium_wrench", props -> new PickaxeItem(WrenchTier.TITANIUM,
                    props.attributes(PickaxeItem.createAttributes(WrenchTier.TITANIUM, 1.0f, -2.8f))));

    // ── 剪线钳系列（2026-12-13）：三类共 12 件，全部进 CORE_ITEMS ──
    // ① 剪线钳握把 ×4（普通物品，可堆叠 64）：木质/电木/橡胶/四氟乙烯
    // ② 剪线钳头   ×4（普通物品，可堆叠 64）：铜/钢/复合/钛
    // ③ 完整剪线钳 ×4（真·镐类工具 PickaxeItem）：只剪电线、不挖方块，
    //    等级 ULV/LV/LV/MV、耐久 157/236/307/430，见 CutterTier。
    // 握把 id 用 grip_ 前缀、钳头用 head_ 前缀、成钳用 *_shears 前缀，三类绝不混名。
    public static final DeferredItem<Item> WOOD_CUTTER_GRIP = CORE_ITEMS.registerItem(
            "grip_wood", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> BAKELITE_CUTTER_GRIP = CORE_ITEMS.registerItem(
            "grip_bakelite", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> RUBBER_CUTTER_GRIP = CORE_ITEMS.registerItem(
            "grip_rubber", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> PTFE_CUTTER_GRIP = CORE_ITEMS.registerItem(
            "grip_ptfe", props -> new Item(props.stacksTo(64)));

    public static final DeferredItem<Item> COPPER_CUTTER_HEAD = CORE_ITEMS.registerItem(
            "head_copper", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> STEEL_CUTTER_HEAD = CORE_ITEMS.registerItem(
            "head_steel", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> COMPOSITE_CUTTER_HEAD = CORE_ITEMS.registerItem(
            "head_composite_alloy", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> TITANIUM_CUTTER_HEAD = CORE_ITEMS.registerItem(
            "head_titanium", props -> new Item(props.stacksTo(64)));

    public static final DeferredItem<WireCutterItem> COPPER_WIRE_CUTTER = CORE_ITEMS.registerItem(
            "copper_wire_cutter", props -> new WireCutterItem(CutterTier.COPPER,
                    props.attributes(PickaxeItem.createAttributes(CutterTier.COPPER, 1.0f, -2.8f))));
    public static final DeferredItem<WireCutterItem> STEEL_WIRE_CUTTER = CORE_ITEMS.registerItem(
            "steel_wire_cutter", props -> new WireCutterItem(CutterTier.STEEL,
                    props.attributes(PickaxeItem.createAttributes(CutterTier.STEEL, 1.0f, -2.8f))));
    public static final DeferredItem<WireCutterItem> COMPOSITE_WIRE_CUTTER = CORE_ITEMS.registerItem(
            "composite_alloy_wire_cutter", props -> new WireCutterItem(CutterTier.COMPOSITE_ALLOY,
                    props.attributes(PickaxeItem.createAttributes(CutterTier.COMPOSITE_ALLOY, 1.0f, -2.8f))));
    public static final DeferredItem<WireCutterItem> TITANIUM_WIRE_CUTTER = CORE_ITEMS.registerItem(
            "titanium_wire_cutter", props -> new WireCutterItem(CutterTier.TITANIUM,
                    props.attributes(PickaxeItem.createAttributes(CutterTier.TITANIUM, 1.0f, -2.8f))));

    /**
     * 离子推进器（2026-12-13）：栅格式静电离子推力器，注册到 COREMOD（new_horizoncore 命名空间），
     * 挂 UNBOUND「设备」页 unbound:devices。高级装配机配方见
     * kubejs/server_scripts/unbound_ion_thruster.js。贴图 ion_thruster.png（超采样管线绘制）。
     */
    public static final DeferredItem<Item> ION_THRUSTER = CORE_ITEMS.registerItem(
            "ion_thruster", props -> new Item(props.stacksTo(64)));

    /**
     * 极高压线圈（2026-12-14 用户定稿）：石墨烯材质，方案A卷轴造型（绕组两条水平亮纹 + 冷灰金属端帽）。
     * 注册到 COREMOD（new_horizoncore 命名空间），挂 UNBOUND-新视野「材料」页。
     * 贴图 extreme_hv_coil.png（由 tmp_dust/coil_uhv 方案A原样管线绘制）。
     */
    public static final DeferredItem<Item> EXTREME_HV_COIL = CORE_ITEMS.registerItem(
            "extreme_hv_coil", props -> new Item(props.stacksTo(64)));

    // ── HV 精英高端部件（2026-12-14 用户定稿）────────────────────────
    // 8 件 GT 原素材改色贴图 → 精英高端外壳深蓝配色，注册到 COREMOD，
    // 挂 UNBOUND-新视野「设备」页 unbound:devices。均为普通物品堆叠 64。
    // 力场发生器为 8 帧动画贴图（elite_field_generator.png + .mcmeta）。
    public static final DeferredItem<Item> ELITE_CONVEYOR = CORE_ITEMS.registerItem(
            "elite_conveyor", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_PUMP = CORE_ITEMS.registerItem(
            "elite_pump", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_MOTOR = CORE_ITEMS.registerItem(
            "elite_motor", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_PISTON = CORE_ITEMS.registerItem(
            "elite_piston", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_EMITTER = CORE_ITEMS.registerItem(
            "elite_emitter", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_SENSOR = CORE_ITEMS.registerItem(
            "elite_sensor", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_ROBOT_ARM = CORE_ITEMS.registerItem(
            "elite_robot_arm", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ELITE_FIELD_GENERATOR = CORE_ITEMS.registerItem(
            "elite_field_generator", props -> new Item(props.stacksTo(64)));

    // ── 电动钻头系列（2026-12-13 用户定稿）──────────────────────────
    // 三类共 6 件，全部进 CORE_ITEMS，挂工具页 new_horizoncore:tools。
    // ① 钻头头 ×2（普通物品，堆叠 64）：基础=复合合金配色、高级=dull 原色。
    // ② 电动单元 ×2（普通物品，堆叠 16）：基础=LV 复合握把、高级=MV 白握把。
    // ③ 完整电钻 ×2（ElectricDrillItem 真·镐类）：基础=复合头+LV 单元，高级=dull 头+MV 单元。
    //    挖掘等级钻石；钻头耐久 1717/2029；速度 8.8/9.6；电量 3550/9800 次。
    //    钻头耐久耗尽损毁 → 返还对应电动单元；电量耗尽挖不动，可 FE 充电续用。
    public static final DeferredItem<Item> BASIC_DRILL_HEAD = CORE_ITEMS.registerItem(
            "basic_drill_head", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ADVANCED_DRILL_HEAD = CORE_ITEMS.registerItem(
            "advanced_drill_head", props -> new Item(props.stacksTo(64)));

    public static final DeferredItem<Item> BASIC_POWER_UNIT = CORE_ITEMS.registerItem(
            "basic_power_unit", props -> new Item(props.stacksTo(16)));
    public static final DeferredItem<Item> ADVANCED_POWER_UNIT = CORE_ITEMS.registerItem(
            "advanced_power_unit", props -> new Item(props.stacksTo(16)));

    public static final DeferredItem<ElectricDrillItem> BASIC_ELECTRIC_DRILL = CORE_ITEMS.registerItem(
            "basic_electric_drill", props -> new ElectricDrillItem(
                    ElectricDrillTier.BASIC, props.stacksTo(1), BASIC_POWER_UNIT.get()));
    public static final DeferredItem<ElectricDrillItem> ADVANCED_ELECTRIC_DRILL = CORE_ITEMS.registerItem(
            "advanced_electric_drill", props -> new ElectricDrillItem(
                    ElectricDrillTier.ADVANCED, props.stacksTo(1), ADVANCED_POWER_UNIT.get()));

    // ── 电动链锯系列（2026-12-13 用户定稿）──────────────────────────
    // 三类共 6 件，全部进 CORE_ITEMS，挂工具页 new_horizoncore:tools。
    // 数据设计与电钻一致，基准工具改为钻石斧；电量 3550/9800 次（1 次 = 1 FE）。
    // ① 链锯头 ×2（普通物品，堆叠 64）：基础=复合合金配色、高级=dull 钛原色。
    // ② 链锯电动单元 ×2（普通物品，堆叠 16）：基础=蓝青配色、高级=灰白配色。
    // ③ 完整链锯 ×2（ElectricChainsawItem 真·斧类）：基础=复合头+基础单元，高级=原色头+高级单元。
    //    挖掘等级钻石斧；锯头耐久 1717/2029；速度 8.8/9.6；电量 3550/9800 次。
    //    高级款整树砍伐（只挖连通原木，不伤旁树）；锯头耐久耗尽损毁 → 返还对应电动单元。
    public static final DeferredItem<Item> BASIC_CHAINSAW_HEAD = CORE_ITEMS.registerItem(
            "basic_chainsaw_head", props -> new Item(props.stacksTo(64)));
    public static final DeferredItem<Item> ADVANCED_CHAINSAW_HEAD = CORE_ITEMS.registerItem(
            "advanced_chainsaw_head", props -> new Item(props.stacksTo(64)));

    public static final DeferredItem<Item> BASIC_CHAINSAW_POWER_UNIT = CORE_ITEMS.registerItem(
            "basic_chainsaw_power_unit", props -> new Item(props.stacksTo(16)));
    public static final DeferredItem<Item> ADVANCED_CHAINSAW_POWER_UNIT = CORE_ITEMS.registerItem(
            "advanced_chainsaw_power_unit", props -> new Item(props.stacksTo(16)));

    public static final DeferredItem<ElectricChainsawItem> BASIC_ELECTRIC_CHAINSAW = CORE_ITEMS.registerItem(
            "basic_electric_chainsaw", props -> new ElectricChainsawItem(
                    ElectricChainsawTier.BASIC, props.stacksTo(1), BASIC_CHAINSAW_POWER_UNIT.get()));
    public static final DeferredItem<ElectricChainsawItem> ADVANCED_ELECTRIC_CHAINSAW = CORE_ITEMS.registerItem(
            "advanced_electric_chainsaw", props -> new ElectricChainsawItem(
                    ElectricChainsawTier.ADVANCED, props.stacksTo(1), ADVANCED_CHAINSAW_POWER_UNIT.get()));

    // ── 移动电池 ×2（2026-12-13 用户定稿，设备页）───────────────────
    // 小型 10000 FE / 中型 25000 FE；默认空电，创造栏另放满电款。
    // 下蹲右键切换放电开关，开启后背包自动给电动钻/链锯补 FE（无缺电设备不掉电）。
    public static final DeferredItem<MobileBatteryItem> SMALL_MOBILE_BATTERY = CORE_ITEMS.registerItem(
            "small_mobile_battery", props -> new MobileBatteryItem(
                    MobileBatteryTier.SMALL, props.stacksTo(1)));
    public static final DeferredItem<MobileBatteryItem> MEDIUM_MOBILE_BATTERY = CORE_ITEMS.registerItem(
            "medium_mobile_battery", props -> new MobileBatteryItem(
                    MobileBatteryTier.MEDIUM, props.stacksTo(1)));

    /** 货运无人机 T1（轻型）：自带电池，不可堆叠。 */
    /** 结构构建器：右键多方块主控一键补齐结构（扣背包材料，创造不扣）。 */
    public static final DeferredItem<StructureBuilderItem> STRUCTURE_BUILDER =
            ITEMS.registerItem("structure_builder", props -> new StructureBuilderItem(props.stacksTo(1)));

    public static final DeferredItem<CargoDroneLightItem> CARGO_DRONE_LIGHT =
            ITEMS.registerItem("cargo_drone_light", props -> new CargoDroneLightItem(props.stacksTo(1)));

    /** 货运地址卡：两台船坞的配对凭证。 */
    public static final DeferredItem<FreightAddressCardItem> FREIGHT_ADDRESS_CARD =
            ITEMS.registerItem("freight_address_card", props -> new FreightAddressCardItem(props.stacksTo(16)));

    /** 维度卡 9 张（按族合并，清单见 {@link DockDimensionCards#CARDS}）。 */
    public static final List<DeferredItem<DockDimensionCardItem>> DIMENSION_CARDS = registerDimensionCards();

    private static List<DeferredItem<DockDimensionCardItem>> registerDimensionCards() {
        List<DeferredItem<DockDimensionCardItem>> cards = new ArrayList<>(DockDimensionCards.CARDS.size());
        for (DockDimensionCards.Entry entry : DockDimensionCards.CARDS) {
            DeferredItem<DockDimensionCardItem> card = ITEMS.registerItem(
                    "dim_card_" + entry.suffix(),
                    props -> new DockDimensionCardItem(props.stacksTo(16), entry));
            // 把「维度 → 卡物品」挂上（船坞跨维判定用）
            DockDimensionCards.bind(entry, card);
            cards.add(card);
        }
        return List.copyOf(cards);
    }

    /** 创造页顺序：无人机 → 地址卡 → 9 张维度卡。 */
    public static List<DeferredItem<? extends net.minecraft.world.item.Item>> tabItems() {
        List<DeferredItem<? extends net.minecraft.world.item.Item>> out =
                new ArrayList<>(2 + DIMENSION_CARDS.size());
        out.add(CARGO_DRONE_LIGHT);
        out.add(FREIGHT_ADDRESS_CARD);
        out.addAll(DIMENSION_CARDS);
        return out;
    }

    public static void register(IEventBus modBus) {
        ITEMS.register(modBus);
        CORE_ITEMS.register(modBus);
    }

    private NHItems() {
    }
}
