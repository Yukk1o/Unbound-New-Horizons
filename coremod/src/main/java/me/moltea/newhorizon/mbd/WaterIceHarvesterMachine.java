package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.UITemplate;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import org.appliedenergistics.yoga.YogaPositionType;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.items.ItemHandlerHelper;

/**
 * 「水冰采集器」—— 单方块 MBD2 机器（2026-12-12 用户定稿，纯 COREMOD 实现）。
 *
 * <p><b>注册</b>：{@link #ID} 用 {@code new_horizoncore} 自有命名空间（COREMOD），
 * 创造页挂 {@code unbound:devices}（UNBOUND-新视野：设备）。无配方类型：产出完全由环境驱动，
 * 走自定义 Energy trait 的 {@code serverTick}，不接 MBD2 配方系统。
 *
 * <p><b>工作条件</b>（全部满足才工作，否则停机且状态退回 base）：
 * <ol>
 *   <li>维度 = {@code unbound:moon}；</li>
 *   <li>所在生物群系 = {@code unbound:moon_cold_trap}（冷陷群系）；</li>
 *   <li>机体正下方一格 = 三种水冰之一（kubejs:water_ice / mid_water_ice / deep_water_ice）；</li>
 *   <li>能量 ≥ {@link #FE_PER_TICK}（248 FE/t）。</li>
 * </ol>
 *
 * <p><b>产出</b>：随机产出三种水冰之一，速率 60 ~ 192 个/分钟之间波动（60 个/分保底，
 * 192 个/分 = 3 组上限）。按 tick 累加产出进度，不写配方、不消耗下方冰块。
 *
 * <p><b>外观</b>：机身五面复用高级现代化机器外壳，正面是钻头观察窗、正下方一格是钻头洞；
 * 工作时切到 {@code working} 状态，正面/底部贴图播放 4 帧钻头旋转动画（每帧严格 16×16）。
 *
 * <p><b>GUI</b>：只有能量条 + 16 格存储条，无输入槽、无进度箭头。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class WaterIceHarvesterMachine {

    /** 方块/物品 ID：COREMOD 自有命名空间。 */
    public static final ResourceLocation ID = rl("water_ice_harvester");

    private static final ResourceLocation MODEL_IDLE = rl("block/water_ice_harvester");
    private static final ResourceLocation MODEL_WORKING = rl("block/water_ice_harvester_working");
    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");
    private static final ResourceLocation GUI_PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/machine_panel.png");
    /** 高面板 176x212：16 格存储 + 4 行背包（3 行 + hotbar）需要比标准 166 更高的底图。 */
    private static final ResourceLocation GUI_PANEL_TALL = rl("textures/gui/nh_panel_tall.png");
    private static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");

    // ── 运行状态码（GUI 行 + Jade 悬停共用；存 trait 字段，服务端求值经同步下发）──
    public static final int ST_WORKING = 0;
    public static final int ST_NO_POWER = 1;
    public static final int ST_WRONG_DIM = 2;
    public static final int ST_WRONG_BIOME = 3;
    public static final int ST_NO_ICE = 4;
    public static final int ST_FULL = 5;

    /** 工作功率（FE/t）。 */
    public static final int FE_PER_TICK = 248;
    /** 缓冲：约 4 秒满功率，够吸收供能波动。 248*80 ≈ 20000。 */
    public static final int FE_CAPACITY = 20_000;
    /** 灌电速率留足 248/t。 */
    public static final int FE_RECEIVE = 1_024;
    /** 存储格子数。 */
    public static final int SLOTS = 16;

    /** 维度 / 群系门控。 */
    private static final ResourceLocation MOON = ResourceLocation.fromNamespaceAndPath("unbound", "moon");
    private static final ResourceLocation COLD_TRAP =
            ResourceLocation.fromNamespaceAndPath("unbound", "moon_cold_trap");

    /** 三种水冰：下方需要其一，产出也是这三者随机。 */
    private static final ResourceLocation[] ICE_IDS = {
            ResourceLocation.fromNamespaceAndPath("kubejs", "water_ice"),
            ResourceLocation.fromNamespaceAndPath("kubejs", "mid_water_ice"),
            ResourceLocation.fromNamespaceAndPath("kubejs", "deep_water_ice")
    };

    /** 产出区间（个/分钟）：60 保底 ~ 192（3 组）上限。 */
    private static final double RATE_MIN_PER_MIN = 60.0;
    private static final double RATE_MAX_PER_MIN = 192.0;

    public static final String TRAIT_ENERGY = "harvester_energy";
    public static final String TRAIT_OUTPUT = "harvester_output";

    private WaterIceHarvesterMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(buildDefinition());
    }

    private static MBDMachineDefinition buildDefinition() {
        // base = 待机（静态窗口 / 静态钻头）；working = 逐帧动画（4 帧 16×16）
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(MODEL_IDLE)
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", w -> w.modelRenderer(MODEL_WORKING).lightLevel(2))
                .build();

        // 能量：只进不出，六面可接；自定义 trait 负责环境判定 + 扣电 + 产出
        ForgeEnergyCapabilityTraitDefinition energy = new HarvesterEnergyDefinition();

        // 物品输出：16 格，六面主动外推，仅输出
        ItemSlotCapabilityTraitDefinition output = new ItemSlotCapabilityTraitDefinition();
        output.setName(TRAIT_OUTPUT);
        output.setSlotSize(SLOTS);
        output.setDropItems(true);
        output.setRecipeHandlerIO(IO.OUT);
        output.setGuiIO(IO.OUT);
        output.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO autoIO = output.getAutoIO();
        autoIO.setAllIO(IO.OUT);
        autoIO.setInterval(1);
        autoIO.setEnable(true);

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(buildUI())
                .build();
        settings.addTraitDefinition(energy);
        settings.addTraitDefinition(output);

        return MBDMachineDefinition.builder()
                .id(ID)
                .rootState(root)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.literal("§7单方块：机身 = 高级现代化机器外壳，正面钻头视窗 / 底面钻头洞"),
                                Component.literal("§8仅输入 FE、自动输出物品；GUI 只有能量条 + 16 格存储"),
                                Component.literal("§8条件：月球·冷陷群系 + 下方一格是水冰/中层水冰/深层水冰 + 248 FE/t"),
                                Component.literal("§8随机产出三种水冰之一，60 ~ 192 个/分钟（最高 3 组）")))
                        .build())
                .machineSettings(() -> settings)
                .build();
    }

    // ---------------- 环境驱动逻辑（自定义 Energy trait） ----------------

    private static final class HarvesterEnergyDefinition extends ForgeEnergyCapabilityTraitDefinition {
        HarvesterEnergyDefinition() {
            setName(TRAIT_ENERGY);
            setCapacity(FE_CAPACITY);
            setMaxReceive(FE_RECEIVE);
            setMaxExtract(0);          // 只进不出，机器自己消耗
            setRecipeHandlerIO(IO.IN);
            setGuiIO(IO.IN);
            getCapabilityIO().setAllIO(IO.IN);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new HarvesterEnergyTrait(machine, this);
        }
    }

    private static final class HarvesterEnergyTrait extends ForgeEnergyCapabilityTrait {
        /** 产出进度累加器（不足 1 个时不产出）。 */
        private double progress = 0.0;
        /** 当前目标速率（个/分钟），每隔一段时间重掷，制造波动。 */
        private double ratePerMin = RATE_MIN_PER_MIN;
        private int rateCountdown = 0;
        /** 当前状态 / 停机原因码（见 ST_*）。GUI 行与 Jade 悬停都读这个值。 */
        private int status = ST_NO_POWER;

        HarvesterEnergyTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        /** 供 GUI 与 Jade 读取当前状态（getter 在服务端执行，intValS2C / serverData 下发）。 */
        int status() {
            return status;
        }

        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine machine = getMachine();
            if (machine == null || storage == null) {
                return;
            }
            final Level level = machine.getLevel();
            if (!(level instanceof ServerLevel server) || storage.getEnergyStored() < FE_PER_TICK) {
                stop(machine, ST_NO_POWER);
                return;
            }
            final BlockPos pos = machine.getPos();

            // 1) 维度：只在月球
            if (!MOON.equals(level.dimension().location())) {
                stop(machine, ST_WRONG_DIM);
                return;
            }
            // 2) 群系：只在冷陷群系
            var biomeHolder = level.getBiome(pos);
            ResourceLocation biomeId = biomeHolder.unwrapKey()
                    .map(key -> key.location()).orElse(null);
            if (!COLD_TRAP.equals(biomeId)) {
                stop(machine, ST_WRONG_BIOME);
                return;
            }
            // 3) 正下方一格必须是三种水冰之一
            Block below = level.getBlockState(pos.below()).getBlock();
            boolean hasIce = false;
            for (ResourceLocation ice : ICE_IDS) {
                Block candidate = net.minecraft.core.registries.BuiltInRegistries.BLOCK.get(ice);
                if (candidate != null && candidate != net.minecraft.world.level.block.Blocks.AIR
                        && candidate == below) {
                    hasIce = true;
                    break;
                }
            }
            if (!hasIce) {
                stop(machine, ST_NO_ICE);
                return;
            }

            // 4) 输出槽必须有空间（无空间不耗电、不产）
            ItemSlotCapabilityTrait out = machine.getTraitByName(
                    ItemSlotCapabilityTrait.class, TRAIT_OUTPUT);
            if (out == null || !hasSpace(out)) {
                stop(machine, ST_FULL);
                return;
            }

            // —— 全部条件满足：扣电、进入工作态 ——
            status = ST_WORKING;
            storage.extractEnergy(FE_PER_TICK, false);
            machine.setMachineState("working");

            // 重掷速率：每 200 tick（10 秒）换一次目标，区间内均匀波动
            if (--rateCountdown <= 0) {
                ratePerMin = RATE_MIN_PER_MIN
                        + server.getRandom().nextDouble() * (RATE_MAX_PER_MIN - RATE_MIN_PER_MIN);
                rateCountdown = 200;
            }
            // 每 tick 产出期望 = ratePerMin / 1200（1200 tick = 1 分钟 @20tps）
            progress += ratePerMin / 1200.0;
            while (progress >= 1.0) {
                progress -= 1.0;
                ResourceLocation ice = ICE_IDS[server.getRandom().nextInt(ICE_IDS.length)];
                Item item = net.minecraft.core.registries.BuiltInRegistries.ITEM.get(ice);
                if (item == null || item == Items.AIR) {
                    continue;
                }
                ItemStack remain = ItemHandlerHelper.insertItemStacked(
                        out.storage, new ItemStack(item), false);
                if (!remain.isEmpty()) {
                    progress = 0.0; // 塞不下了，停本轮
                    break;
                }
            }
        }

        private void stop(MBDMachine machine, int reason) {
            status = reason;
            if ("working".equals(machine.getMachineStateName())) {
                machine.setMachineState("base");
            }
        }

        /** 输出槽是否有任一格还能塞下 1 个水冰。 */
        private static boolean hasSpace(ItemSlotCapabilityTrait out) {
            for (int i = 0; i < out.storage.getSlots(); i++) {
                ItemStack stack = out.storage.getStackInSlot(i);
                if (stack.isEmpty() || stack.getCount() < stack.getMaxStackSize()) {
                    return true;
                }
            }
            return false;
        }
    }

    // ---------------- GUI：能量条 + 16 格存储，无其他控件 ----------------

    private static UITemplate buildUI() {
        UIElement root = new UIElement();
        // 176x212 高面板：16 格存储区 + 4 行背包（3 行 + hotbar）用标准 166 会溢出底边
        root.layout(l -> l.width(176.0F).height(212.0F));
        root.style(s -> s.backgroundTexture(SpriteTexture.of(GUI_PANEL_TALL)));

        Label title = new Label();
        title.setValue(Component.translatable("block.new_horizoncore.water_ice_harvester"));
        title.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        abs(title, 6.0F, 3.0F, 150.0F, 10.0F);
        root.addChild(title);

        // 能量条凹槽（直角深色边框）
        root.addChild(rect(8.0F, 20.0F, 10.0F, 54.0F, 0xFF0D0D11));
        root.addChild(rect(9.0F, 21.0F, 8.0F, 52.0F, 0xFF2F2A34));
        ProgressBar energy = new ProgressBar();
        energy.setId("ui:" + TRAIT_ENERGY);
        energy.progressBarStyle(s -> s.fillDirection(FillDirection.DOWN_TO_UP));
        energy.barContainer(c -> c.layout(l -> l.paddingAll(2.0F))
                .style(s -> s.background(IGuiTexture.EMPTY)));
        energy.barBackground.style(s -> s.backgroundTexture(new ColorRectTexture(0xFF2F2A34)));
        energy.bar.style(s -> s.backgroundTexture(new ColorRectTexture(0xFFC62C2C)));
        energy.label(l -> l.setDisplay(false));
        abs(energy, 8.0F, 20.0F, 10.0F, 54.0F);
        root.addChild(energy);

        // 16 格存储（4×4，原版槽位皮肤）
        for (int i = 0; i < SLOTS; i++) {
            ItemSlot slot = new ItemSlot();
            slot.setId("ui:" + TRAIT_OUTPUT + "_" + i);
            slot.style(s -> s.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
            abs(slot, 26.0F + (i % 4) * 18.0F, 20.0F + (i / 4) * 18.0F, 18.0F, 18.0F);
            root.addChild(slot);
        }

        // 状态提示行：不工作原因（运行时由 WaterIceHarvesterUiBinding 绑定）
        Label status = new Label();
        status.setId(WaterIceHarvesterUiBinding.STATUS_LABEL_ID);
        status.textStyle(s -> s.fontSize(8.0F).textShadow(false));
        abs(status, 8.0F, 96.0F, 160.0F, 10.0F);
        root.addChild(status);

        // 背包（原版 3×9）：必须 apply(vanillaSlot)，否则 ItemSlot 默认深色圆角皮肤
        // 4 行 = 3 行背包 + 1 行 hotbar，高度 76；放在 212 高面板里完整显示
        Label inv = new Label();
        inv.setValue(Component.translatable("gui.unbound.advanced_assembler.inventory"));
        inv.textStyle(s -> s.fontSize(8.0F).textColor(0xFF404040).textShadow(false));
        abs(inv, 8.0F, 110.0F, 60.0F, 9.0F);
        root.addChild(inv);
        com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots inventory =
                new com.lowdragmc.lowdraglib2.gui.ui.elements.inventory.InventorySlots();
        inventory.apply(WaterIceHarvesterMachine::vanillaSlot);
        abs(inventory, 8.0F, 120.0F, 162.0F, 76.0F);
        root.addChild(inventory);

        return UITemplate.of(root);
    }

    /** 统一槽位皮肤：换成原版灰格贴图（ItemSlot 默认是深色圆角现代风）。 */
    private static void vanillaSlot(com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot slot) {
        slot.style(s -> s.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
    }

    private static UIElement rect(float x, float y, float w, float h, int color) {
        UIElement e = new UIElement();
        e.style(s -> s.backgroundTexture(new ColorRectTexture(color)));
        abs(e, x, y, w, h);
        return e;
    }

    private static void abs(UIElement e, float x, float y, float w, float h) {
        e.layout(l -> l.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(w).height(h));
    }

    // ── 状态查询（GUI 绑定 / Jade 悬停共用）────────────────────────────

    /** 取机器当前状态码；服务端的 trait 字段是唯一真值来源。 */
    static int status(MBDMachine machine) {
        if (machine == null) {
            return ST_WRONG_DIM;
        }
        ForgeEnergyCapabilityTrait energy =
                machine.getTraitByName(ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
        return energy instanceof HarvesterEnergyTrait harvester ? harvester.status : ST_WRONG_DIM;
    }

    /** 状态码 → 带颜色的提示文本（GUI 行与 Jade 悬停共用同一份文案）。 */
    static Component statusText(int status) {
        String key = switch (status) {
            case ST_WORKING -> "gui.new_horizoncore.water_ice_harvester.state.run";
            case ST_NO_POWER -> "gui.new_horizoncore.water_ice_harvester.state.no_power";
            case ST_WRONG_DIM -> "gui.new_horizoncore.water_ice_harvester.state.wrong_dim";
            case ST_WRONG_BIOME -> "gui.new_horizoncore.water_ice_harvester.state.wrong_biome";
            case ST_NO_ICE -> "gui.new_horizoncore.water_ice_harvester.state.no_ice";
            case ST_FULL -> "gui.new_horizoncore.water_ice_harvester.state.full";
            default -> "gui.new_horizoncore.water_ice_harvester.state.no_power";
        };
        return Component.translatable(key);
    }
}
