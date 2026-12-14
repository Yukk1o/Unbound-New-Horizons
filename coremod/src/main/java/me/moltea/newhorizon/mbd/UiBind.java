package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.DataBindingBuilder;
import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.SupplierDataSource;
import com.lowdragmc.lowdraglib2.gui.slot.ItemHandlerSlot;
import com.lowdragmc.lowdraglib2.gui.texture.ColorRectTexture;
import com.lowdragmc.lowdraglib2.gui.texture.IGuiTexture;
import com.lowdragmc.lowdraglib2.gui.texture.SpriteTexture;
import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.UIElement;
import com.lowdragmc.lowdraglib2.gui.ui.data.FillDirection;
import com.lowdragmc.lowdraglib2.gui.ui.data.Horizontal;
import com.lowdragmc.lowdraglib2.gui.ui.elements.FluidSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.lowdraglib2.gui.ui.elements.ProgressBar;
import com.lowdragmc.lowdraglib2.gui.ui.event.HoverTooltips;
import com.lowdragmc.lowdraglib2.gui.ui.event.UIEvents;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.LargeItemHandlerSlot;
import com.lowdragmc.mbd2.integration.mekanism.ChemicalSlot;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalStorage;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.function.IntSupplier;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import org.appliedenergistics.yoga.YogaPositionType;

/**
 * 机器界面共享工具（2026-12-11）。
 *
 * <p><b>为什么全部手动绑定而不用 MBD2 的 {@code part:<trait>@ui:} 自动绑定</b>：
 * {@code MBDMultiblockMachine.bindMachineUI}（字节码已核）对每个 part 的同名 trait 都会
 * 调一次 {@code initTraitUI}，而它按「元素 id 序号 = 罐序号」绑定 —— 结构里放两个
 * {@code mv_fluid_port_in}（trait 同名 {@code port_fluid}）时，第二个会把第一个刚绑好的
 * 罐覆盖掉。所以：模板槽位用 {@code ui:nh_*} 自定义 id（避开 MBD2 的全部匹配规则），
 * 在 {@code MachineUIEvent} 里按 part 的<b>方块 id + 坐标排序</b>手动收集、按序绑定。
 * 两端跑的是同一份代码、同一棵模板树，同步值数量与顺序天然一致。
 *
 * <p><b>数值行的同步写法</b>照抄 MBD2 {@code ForgeEnergyCapabilityTraitDefinition.initTraitUI}
 * 的官方模式：{@code intValS2C(getter).remoteSetter(holder::set).build()} +
 * {@code element.addSyncValue(...)} + 客户端 {@code SupplierDataSource} 拼文本。
 */
public final class UiBind {

    public static final ResourceLocation PANEL_TALL = rl("textures/gui/nh_panel_tall.png");
    public static final ResourceLocation SLOT_TEX =
            ResourceLocation.fromNamespaceAndPath("ldlib2", "textures/gui/slot.png");

    /** 凹槽外框 / 内衬（与装配机一致）。 */
    public static final int TROUGH_OUTLINE = 0xFF0D0D11;
    public static final int TROUGH_RING = 0xFF231C26;
    /** 填充色：电（蓝）/ 热（橙）/ 蒸汽（青）。 */
    public static final int FILL_ENERGY = 0xFF4FA8E0;
    public static final int FILL_HEAT = 0xFFE08A30;
    public static final int FILL_STEAM = 0xFF6FC7D8;

    /** 竖直储条统一尺寸。 */
    public static final float BAR_W = 10.0F;
    public static final float BAR_H = 54.0F;

    private UiBind() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath("new_horizoncore", path);
    }

    // ═══════════════ 布局小件 ═══════════════

    public static Label label(String key, int color, Horizontal align) {
        Label label = new Label();
        label.setValue(Component.translatable(key));
        label.textStyle(style -> style.fontSize(8.0F).textColor(color).textShadow(false)
                .textAlignHorizontal(align));
        return label;
    }

    public static UIElement rect(float x, float y, float w, float h, int color) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(new ColorRectTexture(color)));
        absolute(element, x, y, w, h);
        return element;
    }

    public static UIElement icon(ResourceLocation tex, float x, float y, float w, float h) {
        UIElement element = new UIElement();
        element.style(style -> style.backgroundTexture(SpriteTexture.of(tex)));
        absolute(element, x, y, w, h);
        return element;
    }

    public static void absolute(UIElement element, float x, float y, float w, float h) {
        element.layout(layout -> layout.positionType(YogaPositionType.ABSOLUTE)
                .left(x).top(y).width(w).height(h));
    }

    /** 竖直储条：凹槽底 + 进度条（自带 padding 露出边框）+ 4 条悬停白线（id = barId + "_hover"）。 */
    public static ProgressBar verticalBar(UIElement root, String barId, float x, float y, int fillColor) {
        root.addChild(rect(x, y, BAR_W, BAR_H, TROUGH_OUTLINE));
        root.addChild(rect(x + 1.0F, y + 1.0F, BAR_W - 2.0F, BAR_H - 2.0F, TROUGH_RING));
        ProgressBar bar = new ProgressBar();
        bar.setId(barId);
        bar.progressBarStyle(style -> style.fillDirection(FillDirection.DOWN_TO_UP));
        bar.barContainer(container -> container
                .layout(layout -> layout.paddingAll(2.0F))
                .style(style -> style.background(IGuiTexture.EMPTY)));
        bar.barBackground.style(style -> style.backgroundTexture(new ColorRectTexture(0xFF1A1A20)));
        bar.bar.style(style -> style.backgroundTexture(new ColorRectTexture(fillColor)));
        bar.label(l -> l.setDisplay(false));
        absolute(bar, x, y, BAR_W, BAR_H);
        root.addChild(bar);
        // 悬停白边：默认隐藏，绑定阶段按悬停切换；禁点检防止 1px 线抢 hover
        for (float[] seg : new float[][]{
                {x, y, BAR_W, 1.0F},
                {x, y + BAR_H - 1.0F, BAR_W, 1.0F},
                {x, y, 1.0F, BAR_H},
                {x + BAR_W - 1.0F, y, 1.0F, BAR_H}}) {
            UIElement line = new UIElement();
            line.setId(barId + "_hover");
            line.style(style -> style.backgroundTexture(new ColorRectTexture(0xFFFFFFFF)));
            absolute(line, seg[0], seg[1], seg[2], seg[3]);
            line.setAllowHitTest(false);
            line.setDisplay(false);
            root.addChild(line);
        }
        return bar;
    }

    public static ChemicalSlot chemSlot(String id, float x, float y) {
        ChemicalSlot slot = new ChemicalSlot();
        slot.setId(id);
        slot.setFillDirection(FillDirection.DOWN_TO_UP);
        absolute(slot, x, y, 18.0F, 18.0F);
        return slot;
    }

    public static ItemSlot itemSlot(String id, float x, float y) {
        ItemSlot slot = new ItemSlot();
        slot.setId(id);
        slot.style(style -> style.backgroundTexture(SpriteTexture.of(SLOT_TEX)));
        absolute(slot, x, y, 18.0F, 18.0F);
        return slot;
    }

    public static FluidSlot fluidSlot(String id, float x, float y, float w, float h) {
        FluidSlot slot = new FluidSlot();
        slot.setId(id);
        absolute(slot, x, y, w, h);
        return slot;
    }

    // ═══════════════ part / trait 收集 ═══════════════

    /**
     * 收集结构里指定方块 id 的接口 part，按世界坐标排序（两端顺序一致）。
     * 传入多个 id 时按「id 组」分组返回次序，组内按坐标。
     */
    public static List<MBDMachine> ports(MBDMachine machine, ResourceLocation... ids) {
        List<MBDMachine> out = new ArrayList<>();
        if (machine instanceof MBDMultiblockMachine multi) {
            for (ResourceLocation id : ids) {
                List<MBDMachine> group = new ArrayList<>();
                for (var part : multi.getParts()) {
                    if (part instanceof MBDMachine pm && id.equals(pm.getDefinition().id())) {
                        group.add(pm);
                    }
                }
                group.sort(Comparator.comparingLong(pm -> pm.getPos().asLong()));
                out.addAll(group);
            }
        }
        return out;
    }

    /** 接口上的流体罐（trait 名固定 {@code port_fluid}，每口 1 罐）。 */
    public static List<FluidStorage> fluidTanks(MBDMachine machine, ResourceLocation... ids) {
        List<FluidStorage> out = new ArrayList<>();
        for (MBDMachine pm : ports(machine, ids)) {
            ITrait trait = pm.getTraitByName("port_fluid");
            if (trait instanceof FluidTankCapabilityTrait fluid) {
                out.addAll(Arrays.asList(fluid.storages));
            }
        }
        return out;
    }

    /** 接口上的化学品罐（trait 名 {@code port_chemical}，每口 2 罐）。 */
    public static List<ChemicalStorage> chemTanks(MBDMachine machine, ResourceLocation... ids) {
        List<ChemicalStorage> out = new ArrayList<>();
        for (MBDMachine pm : ports(machine, ids)) {
            ITrait trait = pm.getTraitByName("port_chemical");
            if (trait instanceof ChemicalTankCapabilityTrait chem) {
                out.addAll(Arrays.asList(chem.storages));
            }
        }
        return out;
    }

    /** 接口上的能量 trait（trait 名 {@code port_energy}）。 */
    public static List<ForgeEnergyCapabilityTrait> energyTraits(MBDMachine machine, ResourceLocation... ids) {
        List<ForgeEnergyCapabilityTrait> out = new ArrayList<>();
        for (MBDMachine pm : ports(machine, ids)) {
            ITrait trait = pm.getTraitByName("port_energy");
            if (trait instanceof ForgeEnergyCapabilityTrait fe) {
                out.add(fe);
            }
        }
        return out;
    }

    /** 接口上的物品 trait（trait 名 {@code port_items}，每口 6 格）。 */
    public static List<ItemSlotCapabilityTrait> itemTraits(MBDMachine machine, ResourceLocation... ids) {
        List<ItemSlotCapabilityTrait> out = new ArrayList<>();
        for (MBDMachine pm : ports(machine, ids)) {
            ITrait trait = pm.getTraitByName("port_items");
            if (trait instanceof ItemSlotCapabilityTrait items) {
                out.add(items);
            }
        }
        return out;
    }

    /** 接口上的化学品 trait（trait 名 {@code port_chemical}）。 */
    public static List<ChemicalTankCapabilityTrait> chemTraits(MBDMachine machine, ResourceLocation... ids) {
        List<ChemicalTankCapabilityTrait> out = new ArrayList<>();
        for (MBDMachine pm : ports(machine, ids)) {
            ITrait trait = pm.getTraitByName("port_chemical");
            if (trait instanceof ChemicalTankCapabilityTrait chem) {
                out.add(chem);
            }
        }
        return out;
    }

    /** 主控自身的具名 trait（找不到或类型不符返回 null）。 */
    public static <T extends ITrait> T controllerTrait(MBDMachine machine, Class<T> cls, String name) {
        ITrait trait = machine.getTraitByName(name);
        return cls.isInstance(trait) ? cls.cast(trait) : null;
    }

    public static long sumStored(List<ForgeEnergyCapabilityTrait> traits) {
        long sum = 0L;
        for (ForgeEnergyCapabilityTrait trait : traits) {
            if (trait.storage != null) {
                sum += trait.storage.getEnergyStored();
            }
        }
        return sum;
    }

    public static long sumCapacity(List<ForgeEnergyCapabilityTrait> traits) {
        long sum = 0L;
        for (ForgeEnergyCapabilityTrait trait : traits) {
            if (trait.storage != null) {
                sum += trait.storage.getMaxEnergyStored();
            }
        }
        return sum;
    }

    /** 千分位格式化（整数）。 */
    public static String fmt(long n) {
        return String.format("%,d", n);
    }

    // ═══════════════ 数据绑定 ═══════════════

    /** 进度条：0~1 由 cur/max 服务端计算，同步到客户端填充。 */
    public static void bindBar(UI ui, String barId, IntSupplier cur, IntSupplier max) {
        ui.selectId(barId, ProgressBar.class).forEach(bar ->
                bar.bind(DataBindingBuilder.floatValS2C(() -> {
                    int c = cur.getAsInt();
                    int m = max.getAsInt();
                    if (m <= 0) {
                        return 0.0F;
                    }
                    float v = c / (float) m;
                    return v < 0.0F ? 0.0F : (v > 1.0F ? 1.0F : v);
                }).build()));
    }

    /**
     * 数值行：服务端取 N 个整数同步过来，客户端用 formatter 拼成一行文本。
     * 未收到首包前显示空白（避免闪烁出错误值）。
     */
    public static void bindRow(UI ui, String rowId, IntSupplier[] getters,
                               Function<int[], Component> formatter) {
        ui.selectId(rowId, Label.class).forEach(label -> {
            AtomicInteger[] holders = new AtomicInteger[getters.length];
            for (int i = 0; i < getters.length; i++) {
                holders[i] = new AtomicInteger(Integer.MIN_VALUE);
                // 本地端（服务端）getter 提供数据，远端（客户端）写进 holder
                final IntSupplier getter = getters[i];
                final AtomicInteger holder = holders[i];
                var binding = DataBindingBuilder.intValS2C(getter::getAsInt)
                        .remoteSetter(holder::set)
                        .build();
                label.addSyncValue(binding.getSyncValue());
            }
            label.bindDataSource(SupplierDataSource.of(() -> {
                int[] values = new int[holders.length];
                for (int i = 0; i < holders.length; i++) {
                    values[i] = holders[i].get();
                    if (values[i] == Integer.MIN_VALUE) {
                        return Component.empty();
                    }
                }
                return formatter.apply(values);
            }));
        });
    }

    /** 纯本地行：两端各自计算（用于客户端可自行求值的量，如太阳能照度功率）。 */
    public static void bindLocalRow(UI ui, String rowId, java.util.function.Supplier<Component> supplier) {
        ui.selectId(rowId, Label.class).forEach(label ->
                label.bindDataSource(SupplierDataSource.of(supplier)));
    }

    /** 悬停提示：把 N 个同步整数拼成多行 tooltip 挂到元素上（通常与某 bindRow 共用 getter）。 */
    public static void bindTooltip(UI ui, String elementId, IntSupplier[] getters,
                                   Function<int[], List<Component>> lines) {
        ui.selectId(elementId, UIElement.class).forEach(element -> {
            AtomicInteger[] holders = new AtomicInteger[getters.length];
            for (int i = 0; i < getters.length; i++) {
                holders[i] = new AtomicInteger(Integer.MIN_VALUE);
                final IntSupplier getter = getters[i];
                final AtomicInteger holder = holders[i];
                var binding = DataBindingBuilder.intValS2C(getter::getAsInt)
                        .remoteSetter(holder::set)
                        .build();
                element.addSyncValue(binding.getSyncValue());
            }
            element.addEventListener(UIEvents.HOVER_TOOLTIPS, event -> {
                int[] values = new int[holders.length];
                for (int i = 0; i < holders.length; i++) {
                    values[i] = holders[i].get();
                    if (values[i] == Integer.MIN_VALUE) {
                        return;
                    }
                }
                event.hoverTooltips = new HoverTooltips(lines.apply(values), null, null, null);
                event.stopPropagation();
            });
        });
    }

    /**
     * 悬停白边：TICK 监听 bar 的悬停状态，切换 4 条白线（id = barId + "_hover"）显隐。
     */
    public static void bindHoverLines(UI ui, String barId) {
        List<UIElement> lines = ui.selectId(barId + "_hover", UIElement.class).toList();
        List<ProgressBar> bars = ui.selectId(barId, ProgressBar.class).toList();
        if (lines.isEmpty() || bars.isEmpty()) {
            return;
        }
        ProgressBar bar = bars.get(0);
        boolean[] hovered = {false};
        bar.addEventListener(UIEvents.TICK, event -> {
            boolean now = bar.isSelfOrChildHover();
            if (now == hovered[0]) {
                return;
            }
            hovered[0] = now;
            for (UIElement line : lines) {
                line.setDisplay(now);
            }
        });
    }

    // ═══════════════ 槽位绑定 ═══════════════

    /** 物品格：把接口 storage 逐格绑到 prefix_0、prefix_1…；多余的模板槽隐藏。 */
    public static void bindItemSlots(UI ui, String prefix, List<ItemSlotCapabilityTrait> traits) {
        int index = 0;
        for (ItemSlotCapabilityTrait trait : traits) {
            int slots = trait.storage.getSlots();
            for (int s = 0; s < slots; s++) {
                List<ItemSlot> found = ui.selectId(prefix + index, ItemSlot.class).toList();
                if (found.isEmpty()) {
                    return;
                }
                found.get(0).bind(new LargeItemHandlerSlot(trait.storage, s));
                index++;
            }
        }
        hideRest(ui, prefix, index, 64);
    }

    /**
     * 物品格（<b>只读展示</b>）：绑到 prefix_0、prefix_1…；多余的模板槽隐藏。
     *
     * <p>2026-12-11 用户定稿：多方块物品存在接口内部 → 主控 GUI 只做显示，
     * <b>不可放入也不可取出</b>（取出必须走主动输出管道）。
     * 实现：{@code setCanPlace(false) + setCanTake(false)} —— vanilla 槽位点击全被拒，
     * 内容与 tooltip 照常显示。
     */
    public static void bindItemSlotsReadOnly(UI ui, String prefix, List<ItemSlotCapabilityTrait> traits) {
        int index = 0;
        for (ItemSlotCapabilityTrait trait : traits) {
            int slots = trait.storage.getSlots();
            for (int s = 0; s < slots; s++) {
                List<ItemSlot> found = ui.selectId(prefix + index, ItemSlot.class).toList();
                if (found.isEmpty()) {
                    return;
                }
                ItemHandlerSlot slot = new ItemHandlerSlot(trait.storage, s);
                slot.setCanPlace(stack -> false);
                slot.setCanTake(player -> false);
                found.get(0).bind(slot);
                index++;
            }
        }
        hideRest(ui, prefix, index, 64);
    }

    /** 流体槽：罐列表按序绑到 prefix_0…；多余的模板槽隐藏。 */
    public static void bindFluidSlots(UI ui, String prefix, List<FluidStorage> tanks) {
        for (int i = 0; i < tanks.size(); i++) {
            List<FluidSlot> found = ui.selectId(prefix + i, FluidSlot.class).toList();
            if (found.isEmpty()) {
                return;
            }
            found.get(0).bind(tanks.get(i), 0);
        }
        hideRest(ui, prefix, tanks.size(), 32);
    }

    /**
     * 化学品槽：逐 trait / 逐罐绑到 prefix_0…（照抄 MBD2 chemical initTraitUI 的容量 + 绑定写法）。
     * 注意罐序号必须是 <b>trait 内部</b>序号 —— 每个 part 的 handler 只认自己的 0..1 号罐。
     */
    public static void bindChemSlots(UI ui, String prefix, List<ChemicalTankCapabilityTrait> traits) {
        int index = 0;
        for (ChemicalTankCapabilityTrait trait : traits) {
            for (int j = 0; j < trait.storages.length; j++) {
                List<ChemicalSlot> found = ui.selectId(prefix + index, ChemicalSlot.class).toList();
                if (found.isEmpty()) {
                    return;
                }
                ChemicalSlot slot = found.get(0);
                slot.setCapacity(trait.storages[j].getCapacity());
                slot.bind(trait.getCapContent(IO.BOTH), j);
                index++;
            }
        }
        hideRest(ui, prefix, index, 32);
    }

    private static void hideRest(UI ui, String prefix, int from, int limit) {
        for (int i = from; i < from + limit; i++) {
            List<UIElement> found = ui.selectId(prefix + i, UIElement.class).toList();
            if (found.isEmpty()) {
                return;
            }
            found.get(0).setDisplay(false);
        }
    }
}
