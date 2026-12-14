package me.moltea.newhorizon.registry;

import java.util.ArrayList;
import java.util.List;

import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.newhorizon.block.ElectrodePressBlock;
import me.moltea.newhorizon.block.IceMelterBlock;
import me.moltea.newhorizon.block.RotorBlock;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent;
import net.neoforged.neoforge.registries.DeferredBlock;
import net.neoforged.neoforge.registries.DeferredItem;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 方块 / 物品注册入口。
 *
 * <p>阶段 1（本次）：把原先住在 KubeJS 脚本 {@code unbound_drone_dock.js} 里的 7 个船坞结构方块
 * 搬进本模组自己的注册表，作为「脱离补丁 jar / 脱离脚本」的第一批内容。
 * 属性逐项照抄 KubeJS 版：硬度 / 抗性 / 金属音效 / 铁镐可挖。
 *
 * <p>连接纹理：6 个方块使用 {@code fusion:connecting} 模型（资源侧 json 已带 loader），
 * 因此这里**不**声明 {@code noOcclusion()}——与 KubeJS 原状一致；
 * 只有 {@link #POC_FRAME}（镂空 cutout 验证方块）保留 {@code noOcclusion()}。
 */
public final class NHBlocks {

    public static final DeferredRegister.Blocks BLOCKS =
            DeferredRegister.createBlocks(NewHorizonCore.MODID);
    public static final DeferredRegister.Items ITEMS =
            DeferredRegister.createItems(NewHorizonCore.MODID);

    /** 创造页里需要追加的物品（按注册顺序）。 */
    private static final List<DeferredItem<BlockItem>> TAB_ITEMS = new ArrayList<>();

    // ── POC 验证方块（镂空 cutout + noOcclusion） ──────────────────────────────
    public static final DeferredBlock<Block> POC_FRAME = simple("poc_frame", 8.0F, 14.0F, true);

    // ── 通用钛机壳（所有 MBD 多方块共用的外壳方块） ────────────────────────────
    /**
     * 通用钛机壳：Fusion connecting 模型，走**原版 blockstate 渲染**。
     *
     * <p>为什么是普通 Block 而不是 MBD 的 part 方块：MBD 的 {@code IModelRenderer.renderModel}
     * 直接调 {@code BakedModel.getQuads(...)}，从不调 {@code getModelData(level,pos,state,..)}，
     * 而 Fusion 的 connecting 判定完全依赖 ModelData 里的 RENDER_DATA（含 world/pos）。
     * 拿不到 pos → 每块都按「无邻居」出图 → 纹理永远不连接。走原版渲染就没有这个断层。
     */
    public static final DeferredBlock<Block> COMMON_TITANIUM_CASING =
            simple("common_titanium_casing", 6.0F, 12.0F, false);

    /**
     * <b>钛机壳框架</b>（2026-12-10 用户要求）。
     *
     * <p>「通用航天级复合合金框架」（{@link #POC_FRAME}）的同款结构件，贴图逐像素复制、
     * 只把紫黑合金配色换成钛机壳色板（灰蓝 #3E444B→#D2DCE8）。孔型 / 斜撑 / 角块
     * 完全一致，两者可混搭在同一结构里而不显得跳。
     *
     * <p>镂空 cutout + {@code noOcclusion}，与 POC_FRAME 同一套渲染设定。
     */
    public static final DeferredBlock<Block> TITANIUM_CASING_FRAME =
            simple("titanium_casing_frame", 6.0F, 12.0F, true);

    // ── CSP 聚光储热发电（2026-12-09 用户定稿配色/用途） ───────────────────────
    // 用户明确：**机壳/框架一律复用现成的「通用钛机壳」和「通用航天级复合合金框架」**，
    // 新增方块只有「汽轮机床板基座」这一个 —— 也就是下面的 ALLOY_CASING。

    /**
     * 通用航天级复合合金机壳：紫黑锻造斜纹，与「通用航天级复合合金框架」同套配色。
     *
     * <p>用途：汽轮机 13×7 床板基座（唯一新增的机壳方块）。贴图周期取 16 的因数
     * （4px 一带），3×3 平铺无缝，所以走普通 cube 模型，不用 Fusion connecting。
     */
    public static final DeferredBlock<Block> ALLOY_CASING =
            simple("alloy_casing", 6.0F, 12.0F, false);

    /** 月壤烧结块：储热介质（罐心 3×3×3 就是 33 块）。石质音效、砖面。 */
    public static final DeferredBlock<Block> REGOLITH_BRICK =
            simple("regolith_brick", 2.5F, 4.0F, false, SoundType.STONE);

    /** 定日镜：塔基镜场里的反射镜（顶面镜片，侧面金属背板）。 */
    public static final DeferredBlock<Block> HELIOSTAT =
            simple("heliostat", 3.0F, 6.0F, false);

    /** 吸热器：塔身上段与顶口的受光面（侧面管排，顶面腔式采光口）。 */
    public static final DeferredBlock<Block> RECEIVER =
            simple("receiver", 4.0F, 8.0F, false);

    /**
     * 汽轮机转子：13 格一整条，横躺在缸体轴线上（轴心高度 = 床板上 3 格）。
     *
     * <p>机器<b>成型后自动变 3D</b>：主控把每一格切成 {@code assembled=true}，本体模型隐藏，
     * 改由 {@code client.RotorRenderer} 画真 3D 叶轮并绕轴旋转（见 {@link RotorBlock}）。
     * 没成型时仍是普通贴图方块，方便摆结构。
     */
    public static final DeferredBlock<RotorBlock> CSP_ROTOR = registerRotor("csp_rotor");

    /**
     * 防爆玻璃：汽轮机缸体两端端盖与侧面观察窗（2026-12-09 用户定稿）。
     *
     * <p>抗性拉满（40）但硬度低，玻璃不该挡挖掘；{@code noOcclusion} + 模型里
     * {@code render_type=translucent} 才能真透明。不透光遮挡（isViewBlocking=false）
     * 让生物/玩家不会把它当实心墙。
     */
    public static final DeferredBlock<Block> BLAST_GLASS =
            registerGlass("blast_glass");

    /**
     * <b>外隔热内置加热器</b>（2026-12-09 用户命名定稿）。
     *
     * <p>一块顶两件事：<b>外表面隔热</b>（不向环境漏热）＋<b>内表面发热</b>（直贴炉膛）。
     * 因为它本身就是「带隔热层的炉壁」，所以在焦化机结构里直接当筒体侧墙用
     * （y=1 / y=5 两排，L1~L4 共 46 格），不需要另配一层钛机壳。
     *
     * <p>贴图：两侧陶瓷隔热板 + 中间下沉电阻带（见 {@code gen_heater_tex.py}）。
     */
    public static final DeferredBlock<Block> INSULATED_HEATER =
            simple("insulated_heater", 6.0F, 12.0F, false);

    /**
     * <b>电极成型机</b>（S2 最后一台，单方块）。
     *
     * <p>机身六面直接引用 {@code kubejs:block/elite_casing_*}（高级现代化机器外壳），
     * 只有正面是自绘的压机视窗（外壳打底 + 挖窗 + 逐帧动画），见
     * {@link me.moltea.newhorizon.block.ElectrodePressBlock}。
     *
     * <p>带方块实体（物品 / 能量 / 杂酚油罐 / 容器菜单），所以不能用 {@link #simple}。
     */
    public static final DeferredBlock<ElectrodePressBlock> ELECTRODE_PRESS =
            registerElectrodePress("electrode_press");

    /**
     * 水冰熔水器（S2-4，单方块，钛制 + 高级现代化机器外壳）——
     * {@link me.moltea.newhorizon.block.IceMelterBlock}。
     *
     * <p>带方块实体（水冰槽 / FE / 出水罐 / 容器菜单）。
     */
    public static final DeferredBlock<IceMelterBlock> ICE_MELTER =
            registerElectrodePressLike("ice_melter");

    // ── 最后三台机器的结构方块（2026-12-09） ─────────────────────────────────
    /**
     * <b>高热光照器</b>：树木栽培场 L4 的两排灯轨（各 14 格，正压水培槽上方）。
     *
     * <p>发光等级 15 —— 它本来就是「高热 + 补光」的灯，进温室顶就该把里面照亮；
     * 同时它是多方块的结构件（不是灯具装饰），所以照样可挖、可合成、进设备页。
     */
    public static final DeferredBlock<Block> GROW_LIGHT = registerGrowLight("grow_light");

    /**
     * <b>水培槽</b>：温室两条沿长向贯通 14 格的长槽（顶面是定植板 + 水槽 + 苗）。
     *
     * <p>只是结构件：真值（种什么、长多久）由主控的配方逻辑管，槽本身不存物品。
     */
    public static final DeferredBlock<Block> HYDROPONIC_TROUGH =
            simple("hydroponic_trough", 3.0F, 6.0F, false);

    /**
     * <b>水冷铜坩埚</b>：电子束熔炼炉中心的 3×3 熔池。
     *
     * <p>分瓣铜壁 + 缝里的冷却水夹套（贴图可见），对应真实电子束炉的水冷铜坩埚。
     */
    public static final DeferredBlock<Block> COPPER_CRUCIBLE =
            simple("copper_crucible", 4.0F, 8.0F, false);

    // ── 月球巨型陨石坑群系（moon_impact_basin） ──────────────────────────────
    /** 撞击层：角砾 + 气孔，脆（硬度低、掉得快）。 */
    public static final DeferredBlock<Block> IMPACT_ROCK   = stone("impact_rock",   1.2F,  3.0F);
    /** 沉淀层：致密层理，坚硬。 */
    public static final DeferredBlock<Block> SEDIMENT_ROCK = stone("sediment_rock", 4.5F,  9.0F);
    /** 赛特斯石英矿（居多）——掉落 ae2:certus_quartz_crystal。 */
    public static final DeferredBlock<Block> CERTUS_ORE    = stone("certus_ore",    3.0F,  3.0F);
    /** 福鲁克伊斯矿（稀少）——掉落 ae2:fluix_crystal。 */
    public static final DeferredBlock<Block> FLUIX_ORE     = stone("fluix_ore",     3.0F,  3.0F);

    // ── 船坞结构方块（6 个，从 KubeJS 迁移） ──────────────────────────────────
    // 2026-12-09：dock_support（船坞支撑钢架）已按用户要求删除，船坞 S 位改用 POC_FRAME。
    // 2026-12-09 二次：船坞机身也不再用专属钛机壳，结构里统一改成 COMMON_TITANIUM_CASING；
    //   dock_hull 方块本体保留注册（旧存档不坏），但**不再进创造页**，避免与通用机壳重复。
    public static final DeferredBlock<Block> DOCK_HULL       = simpleUnlisted("dock_hull", 6.0F, 10.0F);
    public static final DeferredBlock<Block> DOCK_FOUNDATION = simple("dock_foundation", 8.0F, 14.0F, false);
    public static final DeferredBlock<Block> DOCK_RAIL       = simple("dock_rail",       5.0F,  9.0F, false);
    public static final DeferredBlock<Block> DOCK_PUSHER     = simple("dock_pusher",     5.0F,  9.0F, false);
    public static final DeferredBlock<Block> DOCK_BATTERY    = simple("dock_battery",    4.0F,  9.0F, false);

    // ── T1 变电站（2026-12-10）─────────────────────────────────────────────
    /** T1 变电站电池：船坞电池的蓝色版，用作变电站储能层的结构件。 */
    public static final DeferredBlock<Block> T1_SUBSTATION_BATTERY = simple("t1_substation_battery", 4.0F, 9.0F, false);

    public static final DeferredBlock<Block> DOCK_PORT       = simple("dock_port",       5.0F,  9.0F, false);

    private NHBlocks() {
    }

    /**
     * 注册一个「金属结构方块」并自动配套 BlockItem。
     *
     * @param id          方块 id（不含命名空间）
     * @param hardness    硬度
     * @param resistance  抗性
     * @param noOcclusion 是否不遮挡邻居（只有 alpha 镂空的 cutout 方块需要）
     */
    private static DeferredBlock<Block> simple(String id, float hardness, float resistance, boolean noOcclusion) {
        return simple(id, hardness, resistance, noOcclusion, SoundType.METAL);
    }

    /** 同上，但可以指定音效（月壤烧结块是石质）。 */
    private static DeferredBlock<Block> simple(String id, float hardness, float resistance,
                                               boolean noOcclusion, SoundType sound) {
        DeferredBlock<Block> block = BLOCKS.register(id, () -> {
            BlockBehaviour.Properties p = BlockBehaviour.Properties.of()
                    .strength(hardness, resistance)
                    .sound(sound)
                    .requiresCorrectToolForDrops();
            if (noOcclusion) {
                p = p.noOcclusion();
            }
            return new Block(p);
        });
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }

    /**
     * 注册带方块实体的单方块机器（电极成型机）。
     *
     * <p>硬度 / 抗性 / 音效与其它钛制机器一致；不遮挡邻居（整块立方体，无镂空），
     * `requiresCorrectToolForDrops` 配了 pickaxe 标签与战利品表，挖了会掉。
     */
    private static DeferredBlock<ElectrodePressBlock> registerElectrodePress(String id) {
        DeferredBlock<ElectrodePressBlock> block = BLOCKS.register(id, () -> new ElectrodePressBlock(
                BlockBehaviour.Properties.of()
                        .strength(5.0F, 10.0F)
                        .sound(SoundType.METAL)
                        .requiresCorrectToolForDrops()));
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }

    /** 与电极成型机同规格的钛制单方块机器（金属音效、镐挖、需正确工具）。 */
    private static DeferredBlock<IceMelterBlock> registerElectrodePressLike(String id) {
        DeferredBlock<IceMelterBlock> block = BLOCKS.register(id, () -> new IceMelterBlock(
                BlockBehaviour.Properties.of()
                        .strength(5.0F, 10.0F)
                        .sound(SoundType.METAL)
                        .requiresCorrectToolForDrops()));
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }


    /**
     * 注册「高热光照器」：金属灯壳、铁镐可挖、<b>发光等级 15</b>。
     *
     * <p>{@code lightLevel} 用 lambda 常量即可 —— 这个方块没有状态属性，
     * 不需要按 state 分支；灯轨在温室顶部，照亮的正是下方水培槽。
     */
    private static DeferredBlock<Block> registerGrowLight(String id) {
        DeferredBlock<Block> block = BLOCKS.register(id, () -> new Block(
                BlockBehaviour.Properties.of()
                        .strength(3.0F, 6.0F)
                        .sound(SoundType.METAL)
                        .lightLevel(state -> 15)
                        .requiresCorrectToolForDrops()));
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }

    /**
     * 注册转子方块：金属、铁镐可挖，**带方块实体**（存转速 + 驱动 3D 渲染）。
     */
    private static DeferredBlock<RotorBlock> registerRotor(String id) {
        DeferredBlock<RotorBlock> block = BLOCKS.register(id, () -> new RotorBlock(
                BlockBehaviour.Properties.of()
                        .strength(4.0F, 8.0F)
                        .sound(SoundType.METAL)
                        .requiresCorrectToolForDrops()));
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }

    /**
     * 注册一个「玻璃类方块」：不遮挡、不挡视线、不用镐、高抗性。
     *
     * <p>透明靠资源侧的 {@code render_type=translucent}（模型 json），不需要客户端注册渲染层。
     */
    private static DeferredBlock<Block> registerGlass(String id) {
        DeferredBlock<Block> block = BLOCKS.register(id, () -> new Block(
                BlockBehaviour.Properties.of()
                        .strength(0.6F, 40.0F)
                        .sound(SoundType.GLASS)
                        .noOcclusion()
                        .isViewBlocking((state, level, pos) -> false)
                        .isSuffocating((state, level, pos) -> false)));
        TAB_ITEMS.add(ITEMS.registerSimpleBlockItem(id, block));
        return block;
    }

    /**
     * 注册一个「金属结构方块」并自动配套 BlockItem，但**不进「设备」创造页**。
     *
     * <p>用于已被其它方块取代、仅为旧存档兼容而保留的方块（例如 {@code dock_hull}）。
     */
    private static DeferredBlock<Block> simpleUnlisted(String id, float hardness, float resistance) {        DeferredBlock<Block> block = BLOCKS.register(id, () -> new Block(
                BlockBehaviour.Properties.of()
                        .strength(hardness, resistance)
                        .sound(SoundType.METAL)
                        .requiresCorrectToolForDrops()));
        ITEMS.registerSimpleBlockItem(id, block);
        return block;
    }

    /**
     * 注册一个「岩石类方块」：石质音效、铁镐可挖、requiresCorrectToolForDrops。
     * 与 {@link #simple} 的区别：音效（metal → stone），以及**不进「设备」创造页**——
     * 撞击层 / 沉淀层 / 两种矿只在 {@link NHCreativeTabs} 的「世界」页出现（2026-12-09 用户要求）。
     */
    private static DeferredBlock<Block> stone(String id, float hardness, float resistance) {
        DeferredBlock<Block> block = BLOCKS.register(id, () -> new Block(
                BlockBehaviour.Properties.of()
                        .strength(hardness, resistance)
                        .sound(SoundType.STONE)
                        .requiresCorrectToolForDrops()));
        ITEMS.registerSimpleBlockItem(id, block);
        return block;
    }

    // ── 精英高端机器外壳（2026-12-12） ────────────────────────────────────────
    /**
     * 精英高端机器外壳：上层沉淀硬化型镍基高温合金（718）拉丝金属、下层四氟乙烯（PTFE）哑光，
     * 六面独立贴图（top / bottom / side / front / back），金属音效、铁镐可挖。
     *
     * <p>材质结构照抄「高级现代化机器外壳」（格栅 / 分模槽 / 检修板 / 拉丝条纹），
     * 只换材料质感与明暗。挂 UNBOUND「设备」页。
     */
    public static final DeferredBlock<Block> ELITE_HIGH_CASING =
            simple("elite_high_casing", 6.0F, 12.0F, false);

    public static void register(IEventBus modBus) {
        BLOCKS.register(modBus);
        ITEMS.register(modBus);
        modBus.addListener(NHBlocks::onTabContents);
    }

    /** 往 unbound 已有的「UNBOUND-新视野：设备」页里追加条目（跨 mod 集成验证点）。 */
    private static void onTabContents(BuildCreativeModeTabContentsEvent event) {
        ResourceLocation devices = ResourceLocation.fromNamespaceAndPath("unbound", "devices");
        if (event.getTabKey().location().equals(devices)) {
            for (DeferredItem<BlockItem> item : TAB_ITEMS) {
                event.accept(item.get());
            }
            // 船坞系物品（无人机 / 地址卡 / 维度卡）同样并入设备页
            for (DeferredItem<? extends net.minecraft.world.item.Item> item : NHItems.tabItems()) {
                event.accept(item.get());
            }
        }
    }
}
