package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.ui.elements.ItemSlot;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.api.machine.IMultiPart;
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineTickEvent;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import me.moltea.newhorizon.item.DockDimensionCards;
import mekanism.api.Action;
import mekanism.api.chemical.ChemicalStack;
import mekanism.api.chemical.IChemicalHandler;
import net.minecraft.core.BlockPos;
import net.minecraft.core.GlobalPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.energy.IEnergyStorage;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;
import net.neoforged.neoforge.fluids.capability.IFluidHandler.FluidAction;
import net.neoforged.neoforge.items.IItemHandlerModifiable;
import net.neoforged.neoforge.items.ItemHandlerHelper;

/**
 * 船坞之间的运货逻辑（2026-12-07 用户定稿：ID 配对 + 船坞对船坞 + 瞬时传输只计耗电与冷却）。
 *
 * <p>规则：
 * <ul>
 *   <li>两台船坞各持一张内容相同的「配对卡」（{@link DockAddress}），双向互为目的地；</li>
 *   <li>点「启动」→ 校验无人机 / 配对卡 / 对端在线 → <b>锁定对端</b>（对端此期间不能启动）；</li>
 *   <li>每趟 60s，期间每 tick 扣 {@value #FE_PER_TICK} FE；到点把本机仓库一次性塞进对端同位置，
 *       单趟物品总量上限 {@value #MAX_ITEMS_PER_TRIP} 个；</li>
 *   <li>启动后自动循环：有货就继续下一趟，无货 / 缺电 / 对端仓满 / 对端离线则停并解锁；</li>
 *   <li>同一时刻只允许一个方向工作，所以不会出现「甲发乙、乙又发甲」的无限互踢。</li>
 * </ul>
 *
 * <p>数据落点：配对信息只在<a href="#">卡</a>上（物品 NBT，天然持久化）；锁定与运输状态只在
 * 本静态表里（重启丢失 = 运输中断，符合预期，不需要额外持久化）。
 */
@EventBusSubscriber(modid = "new_horizoncore")
public final class DroneDockTransport {

    /** 一趟运输时长。 */
    public static final int TRIP_TICKS = 20 * 60;
    /** 船坞每 tick 耗电。 */
    public static final int FE_PER_TICK = 256;
    /** 单趟物品搬运总量上限（用户定稿：999 个）。 */
    public static final int MAX_ITEMS_PER_TRIP = 999;
    /** 单趟流体搬运总量上限（用户定稿：300 B = 300,000 mB，跨罐合计）。 */
    public static final int MAX_FLUID_PER_TRIP = 300_000;
    /** 单趟化学品搬运总量上限（用户定稿：300 B = 300,000 mB，跨罐合计）。 */
    public static final long MAX_CHEM_PER_TRIP = 300_000L;
    /**
     * 无人机电池每 tick 耗电（用户定稿：运输时同时扣无人机电）。
     *
     * <p>1,228,800 FE ÷ 1,200 tick = 1024 FE/t，正好一趟把一块 T1 电池跑空
     * （与 {@link me.moltea.newhorizon.item.CargoDroneLightItem#CAPACITY} 的设计一致）。
     */
    public static final int DRONE_FE_PER_TICK = me.moltea.newhorizon.item.CargoDroneLightItem.CAPACITY / TRIP_TICKS;

    // ---- 同步字段（写进 MBDMachine.customData，@DescSynced 所以客户端读得到）----
    /** 当前阶段名，客户端读它做状态行/按钮文案。 */
    public static final String NBT_PHASE = "UnboundDockPhase";
    /** 被谁锁住（锁主 6 位 ID），空串 = 没被锁。 */
    public static final String NBT_LOCK = "UnboundDockLock";
    /** 当前趟进度（tick），客户端读它画进度条。 */
    public static final String NBT_PROGRESS = "UnboundDockProgress";
    /** 进度同步间隔（tick）：既保证进度条顺滑，又避免每 tick 全量重发 CompoundTag。 */
    private static final int PUBLISH_STEP = 10;

    public static final String DRONE_TRAIT = "item_drone";
    public static final String LINK_TRAIT = "item_link";
    public static final String ITEM_TRAIT = DockPortPool.MAIN_ITEM;
    public static final String FLUID_TRAIT = DockPortPool.MAIN_FLUID;
    public static final String CHEM_TRAIT = DockPortPool.MAIN_CHEM;

    /** 运行状态。 */
    public enum Phase {
        /** 未启动。 */
        IDLE,
        /** 运输中。 */
        RUNNING,
        /** 被对端锁定（对端正在向我们发货）。 */
        LOCKED,
        /** 缺电（船坞 FE 不够）。 */
        NO_POWER,
        /** 无人机电池耗尽（一趟跑完刚好空）。 */
        DRONE_EMPTY,
        /** 对端离线 / 结构未成形。 */
        PEER_OFFLINE,
        /** 对端仓满，塞不进去。 */
        PEER_FULL
    }

    private static final class State {
        boolean running;
        int progress;
        GlobalPos lockedBy;
        GlobalPos locking;
        Phase phase = Phase.IDLE;
    }

    /** key = 船坞主控的全局坐标。 */
    private static final Map<GlobalPos, State> STATES = new HashMap<>();

    private DroneDockTransport() {
    }

    private static State state(GlobalPos pos) {
        return STATES.computeIfAbsent(pos, k -> new State());
    }

    public static Phase phase(MBDMachine machine) {
        if (isClient(machine)) {
            return parsePhase(machine.getCustomData().getString(NBT_PHASE));
        }
        final GlobalPos key = key(machine);
        return key == null ? Phase.IDLE : state(key).phase;
    }

    public static boolean isRunning(MBDMachine machine) {
        if (isClient(machine)) {
            return Phase.RUNNING.name().equals(machine.getCustomData().getString(NBT_PHASE));
        }
        final GlobalPos key = key(machine);
        return key != null && state(key).running;
    }

    /** 客户端：本机是否正被对端锁住（读同步字段）。 */
    public static boolean isLockedClient(MBDMachine machine) {
        return !machine.getCustomData().getString(NBT_LOCK).isEmpty();
    }

    /** 客户端：锁主的 6 位 ID（未锁 = 空串）。 */
    public static String lockedByClient(MBDMachine machine) {
        return machine.getCustomData().getString(NBT_LOCK);
    }

    public static float progressPercent(MBDMachine machine) {
        if (isClient(machine)) {
            return Math.min(1.0F, machine.getCustomData().getInt(NBT_PROGRESS) / (float) TRIP_TICKS);
        }
        final GlobalPos key = key(machine);
        if (key == null) {
            return 0.0F;
        }
        return Math.min(1.0F, state(key).progress / (float) TRIP_TICKS);
    }

    private static boolean isClient(MBDMachine machine) {
        final Level level = machine == null ? null : machine.getLevel();
        return level != null && level.isClientSide();
    }

    private static Phase parsePhase(String name) {
        if (name == null || name.isEmpty()) {
            return Phase.IDLE;
        }
        for (Phase phase : Phase.values()) {
            if (phase.name().equals(name)) {
                return phase;
            }
        }
        return Phase.IDLE;
    }

    /**
     * 把服务端状态写进 {@code customData}（@DescSynced → 客户端可读）。
     *
     * <p>只在阶段变化或进度跨过 {@value #PUBLISH_STEP} tick 时写，避免每 tick 全量重发 CompoundTag。
     */
    private static void publish(MBDMachine machine, State st, GlobalPos self) {
        final CompoundTag tag = machine.getCustomData();
        final String phase = st.running ? Phase.RUNNING.name()
                : (st.lockedBy != null ? Phase.LOCKED.name() : st.phase.name());
        final String lock = st.lockedBy == null ? "" : DockAddress.idOf(st.lockedBy.dimension(), st.lockedBy.pos());
        final boolean phaseChanged = !phase.equals(tag.getString(NBT_PHASE)) || !lock.equals(tag.getString(NBT_LOCK));
        final int oldProgress = tag.getInt(NBT_PROGRESS);
        if (!phaseChanged && oldProgress / PUBLISH_STEP == st.progress / PUBLISH_STEP) {
            return;
        }
        tag.putString(NBT_PHASE, phase);
        tag.putString(NBT_LOCK, lock);
        tag.putInt(NBT_PROGRESS, st.progress);
        machine.markDirty("customData");
    }

    private static GlobalPos key(MBDMachine machine) {
        final Level level = machine == null ? null : machine.getLevel();
        if (level == null) {
            return null;
        }
        return GlobalPos.of(level.dimension(), machine.getPos());
    }

    // ---------------- 启动 / 停止 ----------------

    /**
     * 点「启动 / 停止」。
     *
     * @return true = 状态切换成功；false = 前置条件不满足（已给玩家提示）
     */
    public static boolean toggle(MBDMachine machine, Player player) {
        final GlobalPos self = key(machine);
        if (self == null) {
            return false;
        }
        final State st = state(self);
        if (st.running) {
            stop(machine);
            if (player != null) {
                say(player, "msg.unbound.drone_dock.stopped");
            }
            return true;
        }

        if (!dronePresent(machine)) {
            if (player != null) {
                say(player, "gui.unbound.drone_dock.need_drone");
            }
            return false;
        }
        if (droneEnergy(machine) < DRONE_FE_PER_TICK) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.drone_empty");
            }
            return false;
        }
        final DockAddress.End peer = peer(machine);
        if (peer == null) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.need_card");
            }
            return false;
        }
        if (isLocked(self)) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.locked", lockerId(self));
            }
            return false;
        }
        final MBDMachine target = machineAt(machine.getLevel(), peer);
        if (target == null) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.peer_offline", peer.id());
            }
            return false;
        }
        // 跨维度准入：两端维度不同时，各自出示「本端维度所属族」的维度卡（太空/星球免卡）
        if (!self.dimension().equals(peer.dimension())) {
            if (!dimReady(machine, self.dimension())) {
                if (player != null) {
                    say(player, "msg.unbound.drone_dock.dim_self_need", dimNeedText(self.dimension()));
                }
                return false;
            }
            if (!dimReady(target, peer.dimension())) {
                if (player != null) {
                    say(player, "msg.unbound.drone_dock.dim_peer_need", dimNeedText(peer.dimension()));
                }
                return false;
            }
        }
        final State peerState = state(peer.globalPos());
        if (peerState.running) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.peer_busy", peer.id());
            }
            return false;
        }
        // 没有「船坞仓库」就没有进货仓：输入口的货无处可落，启动直接拦下（2026-12-07 用户定稿）
        if (!DockPortPool.hasWarehouse(machine)) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.need_warehouse");
            }
            return false;
        }
        if (!hasCargo(machine)) {
            if (player != null) {
                say(player, "msg.unbound.drone_dock.empty");
            }
            return false;
        }

        // 锁定对端 + 开始计时
        peerState.lockedBy = self;
        st.locking = peer.globalPos();
        st.running = true;
        st.progress = 0;
        st.phase = Phase.RUNNING;
        machine.getRecipeLogicEnabled().set(true);
        final RecipeLogic logic = machine.getRecipeLogic();
        if (logic != null) {
            logic.setDuration(TRIP_TICKS);
            logic.setProgress(0);
        }
        // 两端都同步一次：自己 = 运行中，对端 = 被锁（GUI 常显「被 XXX 占用」）
        publish(machine, st, self);
        publish(target, peerState, peer.globalPos());
        if (player != null) {
            say(player, "msg.unbound.drone_dock.started", peer.id());
        }
        return true;
    }

    /** 中止并解锁对端（回到待机）。 */
    public static void stop(MBDMachine machine) {
        stop(machine, Phase.IDLE);
    }

    // ---------------- 跨维度准入（2026-12-07 用户定稿） ----------------

    /**
     * 本端是否满足维度卡要求：该维度免卡（太空 / 星球）→ 直接通过；
     * 否则主控维度卡槽里必须是「本端维度所属族」的卡。没有归族的维度一律不通过。
     */
    public static boolean dimReady(MBDMachine side, ResourceKey<Level> dimension) {
        if (DockDimensionCards.isFree(dimension)) {
            return true;
        }
        final Item need = DockDimensionCards.cardFor(dimension);
        if (need == null) {
            return false;
        }
        final ItemStack inSlot = DroneDockMachine.dimCardStack(side);
        return !inSlot.isEmpty() && inSlot.getItem() == need;
    }

    /** 缺卡时提示用的目标物件：卡名；维度没归族时给维度 ID。 */
    public static Component dimNeedText(ResourceKey<Level> dimension) {
        final Item need = DockDimensionCards.cardFor(dimension);
        return need == null
                ? Component.translatable("msg.unbound.drone_dock.dim_unmapped",
                        dimension.location().toString())
                : need.getDescription();
    }

    /** 跨维传输的两端准入：同一维度直接放行，否则两端各查各的。 */
    public static boolean dimAdmission(MBDMachine side, ResourceKey<Level> sideDim,
                                       MBDMachine peerSide, ResourceKey<Level> peerDim) {
        if (sideDim.equals(peerDim)) {
            return true;
        }
        return dimReady(side, sideDim) && dimReady(peerSide, peerDim);
    }
    /** 中止并解锁对端，结束后停在 {@code finalPhase}（缺电 / 无人机空 / 对端离线）。 */
    private static void stop(MBDMachine machine, Phase finalPhase) {
        final GlobalPos self = key(machine);
        if (self == null) {
            return;
        }
        final State st = state(self);
        st.running = false;
        st.progress = 0;
        st.phase = finalPhase;
        final GlobalPos released = unlock(st);
        machine.getRecipeLogicEnabled().set(false);
        final RecipeLogic logic = machine.getRecipeLogic();
        if (logic != null) {
            logic.setProgress(0);
        }
        // 自己停在 finalPhase；被解锁的对端也要立刻把「被占用」清掉
        publish(machine, st, self);
        if (released != null) {
            final State peer = STATES.get(released);
            final MBDMachine peerMachine = machineAtGlobal(machine.getLevel(), released);
            if (peer != null && peerMachine != null) {
                publish(peerMachine, peer, released);
            }
        }
    }

    /** 解除对端锁；返回被解锁方的全局坐标（没有则 null）。 */
    private static GlobalPos unlock(State st) {
        final GlobalPos locked = st.locking;
        if (locked != null) {
            final State peer = STATES.get(locked);
            if (peer != null) {
                peer.lockedBy = null;
            }
            st.locking = null;
        }
        return locked;
    }

    /** 本机是否被别人锁着（且锁主仍在运行）。 */
    public static boolean isLocked(GlobalPos self) {
        final State st = STATES.get(self);
        if (st == null || st.lockedBy == null) {
            return false;
        }
        final State holder = STATES.get(st.lockedBy);
        if (holder == null || !holder.running) {
            st.lockedBy = null; // 锁主已停/被拆 → 自动失效
            return false;
        }
        return true;
    }

    private static String lockerId(GlobalPos self) {
        final State st = STATES.get(self);
        return st == null || st.lockedBy == null ? "?" : DockAddress.idOf(st.lockedBy.dimension(), st.lockedBy.pos());
    }

    // ---------------- 每 tick ----------------

    @SubscribeEvent
    public static void onTick(MachineTickEvent event) {
        final MBDMachine machine = event.getMachine();
        if (machine == null) {
            return;
        }
        final Level level = machine.getLevel();
        if (level == null || level.isClientSide()) {
            return;
        }
        if (machine.getTraitByName(ItemSlotCapabilityTrait.class, LINK_TRAIT) == null) {
            return; // 不是船坞主控
        }
        final GlobalPos self = key(machine);
        if (self == null) {
            return;
        }
        final State st = state(self);

        // 电先搬：电源接口只是「接线口」，能量每 tick 抽进主控（接口 4M 缓冲 / 1M FE/t 过流）
        pullEnergyFromPorts(machine);
        // 2026-12-07 用户定稿：接口不再有暂存 —— 输入口的货由能力代理直接落进「船坞仓库」，
        // 主控那 22 格只作为卸货（接收）区，所以这里不再有任何「接口 → 主控」的自动汇入。

        if (!st.running) {
            st.phase = isLocked(self) ? Phase.LOCKED : Phase.IDLE;
            publish(machine, st, self);
            return;
        }

        // 运行前置
        if (!dronePresent(machine)) {
            stop(machine);
            return;
        }
        final DockAddress.End peer = peer(machine);
        if (peer == null) {
            stop(machine);
            return;
        }
        final MBDMachine target = machineAt(level, peer);
        if (target == null) {
            stop(machine, Phase.PEER_OFFLINE);
            return;
        }
        // 运行中复查：维度卡被拔走 → 立刻中止并解锁对端（每 20 tick 查一次，省 trait 查找）
        if (!self.dimension().equals(peer.dimension()) && level.getGameTime() % 20L == 0
                && !dimAdmission(machine, self.dimension(), target, peer.dimension())) {
            stop(machine);
            return;
        }

        // 双路耗电：船坞 FE + 无人机电池（用户定稿：同时扣）。任一不够就停并解锁对端。
        final IEnergyStorage energy = energy(machine);
        if (energy == null || energy.extractEnergy(FE_PER_TICK, true) < FE_PER_TICK) {
            stop(machine, Phase.NO_POWER);
            return;
        }
        if (droneEnergy(machine) < DRONE_FE_PER_TICK) {
            stop(machine, Phase.DRONE_EMPTY);
            return;
        }
        energy.extractEnergy(FE_PER_TICK, false);
        drainDrone(machine, DRONE_FE_PER_TICK);

        st.phase = Phase.RUNNING;
        st.progress++;

        final RecipeLogic logic = machine.getRecipeLogic();
        if (logic != null) {
            logic.setDuration(TRIP_TICKS);
            logic.setProgress(st.progress);
        }
        publish(machine, st, self);

        if (st.progress < TRIP_TICKS) {
            return;
        }

        // 到点：一次性直塞对端
        st.progress = 0;
        if (logic != null) {
            logic.setProgress(0);
        }
        final boolean moved = transfer(machine, target);
        if (!hasCargo(machine)) {
            stop(machine); // 货发完 → 自动循环结束
        } else if (!moved) {
            st.phase = Phase.PEER_FULL; // 还有货但一点也塞不进去 → 等对端腾地方
            publish(machine, st, self);
        }
    }

    // ---------------- 槽位访问 ----------------

    private static ItemStack linkCard(MBDMachine machine) {
        final IItemHandlerModifiable handler = itemHandler(machine, LINK_TRAIT);
        return handler == null ? ItemStack.EMPTY : handler.getStackInSlot(0);
    }

    private static boolean dronePresent(MBDMachine machine) {
        return !droneStack(machine).isEmpty();
    }

    /** 槽里的无人机；不是货运无人机则为 {@link ItemStack#EMPTY}。 */
    private static ItemStack droneStack(MBDMachine machine) {
        final IItemHandlerModifiable handler = itemHandler(machine, DRONE_TRAIT);
        if (handler == null) {
            return ItemStack.EMPTY;
        }
        final ItemStack stack = handler.getStackInSlot(0);
        if (stack.isEmpty()
                || me.moltea.newhorizon.registry.NHItems.CARGO_DRONE_LIGHT.get() != stack.getItem()) {
            return ItemStack.EMPTY;
        }
        return stack;
    }

    /** 无人机电池剩余 FE。 */
    private static int droneEnergy(MBDMachine machine) {
        final ItemStack stack = droneStack(machine);
        return stack.isEmpty() ? 0 : me.moltea.newhorizon.item.CargoDroneLightItem.getEnergy(stack);
    }

    /** 从无人机电池扣电（用户定稿：运输时同时扣）；返回实际扣到的量。 */
    private static int drainDrone(MBDMachine machine, int amount) {
        final IItemHandlerModifiable handler = itemHandler(machine, DRONE_TRAIT);
        final ItemStack stack = droneStack(machine);
        if (handler == null || stack.isEmpty()) {
            return 0;
        }
        final int taken = me.moltea.newhorizon.item.CargoDroneLightItem.extract(stack, amount, false);
        if (taken > 0) {
            // setEnergy 改的是同一个 ItemStack 引用，但仍要回写一次触发保存与客户端同步
            handler.setStackInSlot(0, stack);
        }
        return taken;
    }

    /** 本机的对端（从链路卡里读）。 */
    public static DockAddress.End peer(MBDMachine machine) {
        final ItemStack card = linkCard(machine);
        if (card.isEmpty()) {
            return null;
        }
        final Level level = machine.getLevel();
        if (level == null) {
            return null;
        }
        return DockAddress.peerOf(card, level.dimension(), machine.getPos()).orElse(null);
    }

    /** 本机进货仓（船坞仓库）是否有货（22 物品格 / 4 流体 / 4 化学品任一非空）。 */
    public static boolean hasCargo(MBDMachine machine) {
        for (MBDMachine warehouse : DockPortPool.warehouses(machine)) {
            final IItemHandlerModifiable items = itemHandler(warehouse, DockPortPool.WAREHOUSE_ITEM);
            if (items != null) {
                for (int i = 0; i < items.getSlots(); i++) {
                    if (!items.getStackInSlot(i).isEmpty()) {
                        return true;
                    }
                }
            }
            final IFluidHandler fluids = fluidHandler(warehouse, DockPortPool.WAREHOUSE_FLUID);
            if (fluids != null) {
                for (int i = 0; i < fluids.getTanks(); i++) {
                    if (!fluids.getFluidInTank(i).isEmpty()) {
                        return true;
                    }
                }
            }
            final IChemicalHandler chems = chemHandler(warehouse, DockPortPool.WAREHOUSE_CHEM);
            if (chems != null) {
                for (int i = 0; i < chems.getChemicalTanks(); i++) {
                    if (!chems.getChemicalInTank(i).isEmpty()) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    // ---------------- 搬运 ----------------

    /**
     * 把本机进货仓（船坞仓库）搬进对端的卸货区（主控 22 格 / 4 罐 / 4 罐）。
     *
     * @return 是否搬动了任何东西（物品 / 流体 / 化学品）
     */
    private static boolean transfer(MBDMachine from, MBDMachine to) {
        boolean moved = false;

        final IItemHandlerModifiable dstItems = itemHandler(to, ITEM_TRAIT);
        final IFluidHandler dstFluids = fluidHandler(to, FLUID_TRAIT);
        final IChemicalHandler dstChems = chemHandler(to, CHEM_TRAIT);

        int itemBudget = MAX_ITEMS_PER_TRIP;
        int fluidBudget = MAX_FLUID_PER_TRIP;
        long chemBudget = MAX_CHEM_PER_TRIP;

        for (MBDMachine warehouse : DockPortPool.warehouses(from)) {
            if (dstItems != null && itemBudget > 0) {
                final IItemHandlerModifiable srcItems = itemHandler(warehouse, DockPortPool.WAREHOUSE_ITEM);
                if (srcItems != null) {
                    final int done = moveItems(srcItems, dstItems, itemBudget);
                    if (done > 0) {
                        itemBudget -= done;
                        moved = true;
                    }
                }
            }
            if (dstFluids != null && fluidBudget > 0) {
                final IFluidHandler srcFluids = fluidHandler(warehouse, DockPortPool.WAREHOUSE_FLUID);
                if (srcFluids != null) {
                    final int done = moveFluids(srcFluids, dstFluids, fluidBudget);
                    if (done > 0) {
                        fluidBudget -= done;
                        moved = true;
                    }
                }
            }
            if (dstChems != null && chemBudget > 0L) {
                final IChemicalHandler srcChems = chemHandler(warehouse, DockPortPool.WAREHOUSE_CHEM);
                if (srcChems != null) {
                    final int done = moveChemicals(srcChems, dstChems, chemBudget);
                    if (done > 0) {
                        chemBudget -= done;
                        moved = true;
                    }
                }
            }
        }
        return moved;
    }

    private static int moveItems(IItemHandlerModifiable src, IItemHandlerModifiable dst, int limit) {
        int moved = 0;
        for (int i = 0; i < src.getSlots() && moved < limit; i++) {
            ItemStack stack = src.getStackInSlot(i);
            if (stack.isEmpty()) {
                continue;
            }
            int allow = Math.min(stack.getCount(), limit - moved);
            ItemStack offer = stack.copyWithCount(allow);
            ItemStack remain = ItemHandlerHelper.insertItemStacked(dst, offer, false);
            int done = allow - remain.getCount();
            if (done > 0) {
                src.extractItem(i, done, false);
                moved += done;
            }
        }
        return moved;
    }

    /** 搬运流体，跨罐合计不超过 {@code limit} mB（单趟上限 300 B）。 */
    private static int moveFluids(IFluidHandler src, IFluidHandler dst, int limit) {
        int moved = 0;
        for (int i = 0; i < src.getTanks() && moved < limit; i++) {
            final FluidStack in = src.getFluidInTank(i);
            if (in.isEmpty()) {
                continue;
            }
            final int allow = Math.min(in.getAmount(), limit - moved);
            final FluidStack drained = src.drain(in.copyWithAmount(allow), FluidAction.SIMULATE);
            if (drained.isEmpty()) {
                continue;
            }
            final int filled = dst.fill(drained.copy(), FluidAction.EXECUTE);
            if (filled > 0) {
                src.drain(drained.copyWithAmount(filled), FluidAction.EXECUTE);
                moved += filled;
            }
        }
        return moved;
    }

    /** 搬运化学品，跨罐合计不超过 {@code limit} mB（单趟上限 300 B）。 */
    private static int moveChemicals(IChemicalHandler src, IChemicalHandler dst, long limit) {
        int moved = 0;
        long total = 0L;
        for (int i = 0; i < src.getChemicalTanks() && total < limit; i++) {
            final ChemicalStack in = src.getChemicalInTank(i);
            if (in.isEmpty()) {
                continue;
            }
            final long allow = Math.min(in.getAmount(), limit - total);
            if (allow <= 0) {
                continue;
            }
            final long drained = src.extractChemical(i, allow, Action.SIMULATE).getAmount();
            if (drained <= 0) {
                continue;
            }
            final ChemicalStack offer = in.copyWithAmount(drained);
            final ChemicalStack remain = dst.insertChemical(offer, Action.EXECUTE);
            final long done = drained - remain.getAmount();
            if (done > 0) {
                src.extractChemical(i, done, Action.EXECUTE);
                total += done;
                moved += (int) Math.min(Integer.MAX_VALUE, done);
            }
        }
        return moved;
    }

    // ---------------- trait 工具 ----------------

    private static IItemHandlerModifiable itemHandler(MBDMachine machine, String name) {
        final ItemSlotCapabilityTrait trait = machine.getTraitByName(ItemSlotCapabilityTrait.class, name);
        if (trait == null) {
            return null;
        }
        for (IO io : new IO[]{IO.BOTH, IO.IN, IO.OUT}) {
            if (trait.getCapContent(io) instanceof IItemHandlerModifiable modifiable) {
                return modifiable;
            }
        }
        return null;
    }

    private static IFluidHandler fluidHandler(MBDMachine machine, String name) {
        final FluidTankCapabilityTrait trait = machine.getTraitByName(FluidTankCapabilityTrait.class, name);
        if (trait == null) {
            return null;
        }
        for (IO io : new IO[]{IO.BOTH, IO.IN, IO.OUT}) {
            if (trait.getCapContent(io) instanceof IFluidHandler handler) {
                return handler;
            }
        }
        return null;
    }

    private static IChemicalHandler chemHandler(MBDMachine machine, String name) {
        final ChemicalTankCapabilityTrait trait =
                machine.getTraitByName(ChemicalTankCapabilityTrait.class, name);
        if (trait == null) {
            return null;
        }
        for (IO io : new IO[]{IO.BOTH, IO.IN, IO.OUT}) {
            if (trait.getCapContent(io) instanceof IChemicalHandler handler) {
                return handler;
            }
        }
        return null;
    }

    private static IEnergyStorage energy(MBDMachine machine) {
        return energyOf(machine, "energy");
    }

    private static IEnergyStorage energyOf(MBDMachine machine, String name) {
        final ForgeEnergyCapabilityTrait trait =
                machine.getTraitByName(ForgeEnergyCapabilityTrait.class, name);
        if (trait == null) {
            return null;
        }
        for (IO io : new IO[]{IO.IN, IO.BOTH, IO.OUT}) {
            if (trait.getCapContent(io) instanceof IEnergyStorage storage) {
                return storage;
            }
        }
        return null;
    }

    /**
     * 电源接口 → 主控缓冲。
     *
     * <p>MMCR 的电源端口是独立方块，能量只存在端口里；这里每 tick 把端口抽空灌进主控，
     * 实际过流 = 主控 maxReceive（1,000,000 FE/t），同时也是接口的 maxExtract。
     */
    private static void pullEnergyFromPorts(MBDMachine machine) {
        if (!(machine instanceof MBDMultiblockMachine multi)) {
            return;
        }
        final IEnergyStorage dst = energy(machine);
        if (dst == null) {
            return;
        }
        for (IMultiPart part : multi.getParts()) {
            if (!(part instanceof MBDMachine port)) {
                continue;
            }
            final IEnergyStorage src = energyOf(port, "port_energy");
            if (src == null) {
                continue;
            }
            final int room = dst.getMaxEnergyStored() - dst.getEnergyStored();
            if (room <= 0) {
                return;
            }
            final int available = src.extractEnergy(room, true);
            if (available <= 0) {
                continue;
            }
            final int accepted = dst.receiveEnergy(available, true);
            if (accepted <= 0) {
                continue;
            }
            final int taken = src.extractEnergy(accepted, false);
            if (taken > 0) {
                dst.receiveEnergy(taken, false);
            }
            if (dst.getMaxEnergyStored() - dst.getEnergyStored() <= 0) {
                return;
            }
        }
    }

    /** 按地址找到对端船坞主控（跨维度，自动加载区块）。 */
    public static MBDMachine machineAt(Level level, DockAddress.End end) {
        if (end == null) {
            return null;
        }
        return machineAtGlobal(level, GlobalPos.of(end.dimension(), end.pos()));
    }

    /** 按全局坐标找到船坞主控（跨维度，自动加载区块）。 */
    public static MBDMachine machineAtGlobal(Level level, GlobalPos pos) {
        if (level == null || level.getServer() == null || pos == null) {
            return null;
        }
        final ServerLevel target = level.getServer().getLevel(pos.dimension());
        if (target == null) {
            return null;
        }
        final BlockPos blockPos = pos.pos();
        if (!target.isLoaded(blockPos)) {
            target.getChunkAt(blockPos);
        }
        final BlockEntity be = target.getBlockEntity(blockPos);
        if (be == null) {
            return null;
        }
        final Optional<IMachine> machine = IMachine.ofMachine(be);
        if (machine.isEmpty() || !(machine.get() instanceof MBDMachine mbd)) {
            return null;
        }
        // 必须是船坞主控（有链路槽），不能是接口 part 或别的机器
        return mbd.getTraitByName(ItemSlotCapabilityTrait.class, LINK_TRAIT) == null ? null : mbd;
    }

    private static void say(Player player, String key, Object... args) {
        player.displayClientMessage(Component.translatable(key, args), true);
    }

    /** 供 GUI 读取：链路槽 ItemSlot（只是为了拿控件，不在这里用）。 */
    static ItemSlot unusedMarker() {
        return null;
    }
}
