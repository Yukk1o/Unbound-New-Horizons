package me.moltea.newhorizon.mbd;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import com.lowdragmc.lowdraglib2.gui.sync.bindings.impl.SupplierDataSource;
import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.lowdraglib2.gui.ui.elements.Label;
import com.lowdragmc.mbd2.api.recipe.MBDRecipe;
import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.api.recipe.content.Content;
import com.lowdragmc.mbd2.common.capability.recipe.ForgeEnergyRecipeCapability;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineUIEvent;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;

import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.fluids.FluidStack;

/**
 * 内燃机界面的三行动态文字：<b>工作状态 / 发电量 / 燃料剩余量</b>。
 *
 * <p>为什么要单独一个类：{@code UITemplate} 走 NBT 序列化同步给客户端，
 * 模板里挂的 Java 监听器会在反序列化时丢掉，所以动态部分只能是模板里的普通元素，
 * 真正的刷新放在 {@link MachineUIEvent} 里 —— MBD2 在 {@code createUI} 里先做完
 * trait / 配方逻辑绑定，再 post 这个事件，此时拿到的是<b>活</b>的 UI 与机器实例。
 *
 * <p><b>2026-12-10 的三次修订</b>（用户先后报「没燃料却在发电」「有电不输出」「一条灰线」）：
 *
 * <ol>
 *   <li><b>燃料剩余</b>：MBD2 在 {@code setupRecipe} 里用
 *       {@code recipe.handleRecipeIO(IO.IN)} 把整条配方的 1000mB <b>一次抽走</b>，
 *       于是从开工第一帧起罐里就是 0。现在把「已注入配方、还没烧完」的那 1000mB
 *       算回显示值，停机时显示的才是罐内真实余量。</li>
 *   <li><b>发电量</b>：{@code RecipeLogic.lastRecipe} 只有 {@code @Persisted}、
 *       <b>没有 {@code @DescSynced}</b>，客户端恒为 null，所以燃烧时
 *       {@code recipeRate(null)} = 0，再退回「罐里那种燃料」—— 而罐里是 0，
 *       最后显示「— 无有效燃料」。现在按方块位置缓存「最后一次看见的罐内燃料」，
 *       服务端开界面时也会补记一次（单机下静态表是共享的）。</li>
 *   <li><b>真正的原因不在界面</b>：用户后来报「完全没有燃料、放下就工作」，
 *       查实是配方 JSON 的流体写成了嵌套形式，被 MBD2 静默降级成
 *       {@code EmptyFluidIngredient}（只匹配空栈）→ 空罐也能匹配。
 *       详见 {@link CombustionEngineMachine} 类注释，配方已改成平铺形式。</li>
 * </ol>
 *
 * <p>数据全部读客户端已同步的字段（流体罐内容、{@code RecipeLogic.status} 都是
 * MBD2 同步过的），不额外发包。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class CombustionEngineUiBinding {

    /** 工作状态那一行。 */
    public static final String STATE_ID = "ui:engine_state";
    /** 发电量那一行。 */
    public static final String RATE_ID = "ui:engine_rate";
    /** 燃料剩余量那一行。 */
    public static final String TANK_ID = "ui:engine_tank";

    /** 一条配方抽走的燃料量（mB）—— 与 {@code engine_combustion/*.json} 一致。 */
    private static final int RECIPE_FUEL = 1_000;

    /**
     * 每个方块位置「最后一次看到的罐内燃料功率」。
     *
     * <p>客户端拿不到 {@code lastRecipe}，而烧起来之后罐又是空的 ——
     * 这是唯一能把「正在烧的燃料值多少 FE/t」带到界面上的办法。
     * 停机/拆机不必清理：值只用于显示，键最多几百个。
     */
    private static final Map<BlockPos, Integer> LAST_RATE = new ConcurrentHashMap<>();

    private CombustionEngineUiBinding() {
    }

    @SubscribeEvent(priority = EventPriority.LOWEST)
    public static void onMachineUi(MachineUIEvent event) {
        final UI ui = event.getUi();
        if (ui == null) {
            return;
        }
        final MBDMachine machine = event.getMachine();
        if (machine == null) {
            return;
        }
        // 三个 id 只在本机器的模板里存在；别的机器开界面时列表为空，直接返回
        final List<Label> states = ui.selectId(STATE_ID, Label.class).toList();
        if (states.isEmpty()) {
            return;
        }
        rememberRate(machine);
        for (Label label : states) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> stateText(machine)));
        }
        for (Label label : ui.selectId(RATE_ID, Label.class).toList()) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> rateText(machine)));
        }
        for (Label label : ui.selectId(TANK_ID, Label.class).toList()) {
            label.bindDataSource(SupplierDataSource.<Component>of(() -> tankText(machine)));
        }
    }

    // ── 三行文案 ─────────────────────────────────────────────────────────────

    /**
     * 「状态：运转中 / 缺燃料 / 输出受阻 / 待机 / 已停机」。
     *
     * <p>WAITING 要分两种：罐里没有有效燃料（缺燃料）vs 有燃料但能量缓冲满了
     * （输出受阻）。以前合成一句「等待进料 / 出电受阻」，玩家从字面上分不出
     * 到底是哪一种 —— 用户 2026-12-10 的困惑有一半来自这里。
     */
    private static Component stateText(MBDMachine machine) {
        final RecipeLogic logic = firstLogic(machine);
        final RecipeLogic.Status status = logic == null ? RecipeLogic.Status.IDLE : logic.getStatus();
        final String key = switch (status) {
            case WORKING -> "gui.new_horizoncore.basic_combustion_engine.state_running";
            case WAITING -> logic != null && isOutputBlocked(logic)
                    ? "gui.new_horizoncore.basic_combustion_engine.state_blocked"
                    : "gui.new_horizoncore.basic_combustion_engine.state_no_fuel";
            case SUSPEND -> "gui.new_horizoncore.basic_combustion_engine.state_suspend";
            default -> "gui.new_horizoncore.basic_combustion_engine.state_idle";
        };
        return Component.translatable("gui.new_horizoncore.basic_combustion_engine.state",
                Component.translatable(key));
    }

    /**
     * WAITING 是「进料不够」还是「出电没空间」—— 读 MBD2 给的等待原因 key，
     * 不要靠罐里有没有油去猜：缓冲满的时候那 1000mB 早被配方抽走了，罐同样是 0。
     */
    private static boolean isOutputBlocked(RecipeLogic logic) {
        final Component reason = logic.getWaitingReason();
        if (reason == null) {
            return false;
        }
        final String text = reason.getContents() instanceof TranslatableContents translatable
                ? translatable.getKey()
                : reason.getString();
        return text != null && text.contains("insufficient_out");
    }

    /** 「发电量：768 FE/t」—— 配方在跑时优先取配方，否则用罐里/缓存里的燃料额定值。 */
    private static Component rateText(MBDMachine machine) {
        final RecipeLogic logic = firstLogic(machine);
        int rate = 0;
        if (logic != null && logic.isWorking()) {
            // 服务端跑起来后这里其实拿不到（lastRecipe 不同步），留着做单机直连的兜底
            rate = recipeRate(logic.getLastRecipe());
        }
        if (rate <= 0) {
            rate = cachedRate(machine);
        }
        final Component value = rate > 0
                ? Component.translatable("gui.new_horizoncore.basic_combustion_engine.rate_value", rate)
                : Component.translatable("gui.new_horizoncore.basic_combustion_engine.rate_none");
        return Component.translatable("gui.new_horizoncore.basic_combustion_engine.rate", value);
    }

    /**
     * 「燃料剩余：3,200 / 8,000 mB」。
     *
     * <p>显示值 = 罐内实际存量 + 「已注入配方、还没烧完」的那 1000mB。
     * 后者只在配方真正 WORKING 时计入，所以停机时显示的就是罐内真实余量。
     */
    private static Component tankText(MBDMachine machine) {
        final FluidTankCapabilityTrait tank = tankOf(machine);
        final int stored = tank == null ? 0 : tank.storages[0].getFluidAmount();
        final int capacity = tank == null
                ? CombustionEngineMachine.TANK_CAPACITY
                : tank.storages[0].getCapacity();
        final RecipeLogic logic = firstLogic(machine);
        // 输出受阻时 progress 停在 duration 之前，那 1000mB 同样卡在配方里，不能算成 0
        final int injected = logic != null && (logic.isWorking() || isOutputBlocked(logic))
                ? RECIPE_FUEL
                : 0;
        final Component value = Component.literal(
                String.format("%,d / %,d mB", Math.min(stored + injected, capacity), capacity));
        return Component.translatable("gui.new_horizoncore.basic_combustion_engine.tank", value);
    }

    // ── 取值 ─────────────────────────────────────────────────────────────────

    /**
     * 记住「这台机器现在烧的是多少 FE/t」。
     *
     * <p>客户端读不到 {@code lastRecipe}，只能两侧配合：
     * 罐里还有油时直接按燃料类型记；服务端开界面时顺手把正在跑的配方功率也写进来
     * （单机里这张静态表与客户端共享），补上「用桶灌 1000mB、同一 tick 就被抽干」
     * 这种客户端一眼都看不见的死角。
     */
    private static void rememberRate(MBDMachine machine) {
        final BlockPos pos = machine.getHolder().getBlockPos();
        final FluidTankCapabilityTrait tank = tankOf(machine);
        if (tank != null) {
            final int rate = CombustionEngineMachine.rateOf(tank.storages[0].getFluid());
            if (rate > 0) {
                LAST_RATE.put(pos, rate);
                return;
            }
        }
        final var level = machine.getHolder().getLevel();
        final RecipeLogic logic = firstLogic(machine);
        if (level != null && !level.isClientSide() && logic != null && logic.isWorking()) {
            final int rate = recipeRate(logic.getLastRecipe());
            if (rate > 0) {
                LAST_RATE.put(pos, rate);
            }
        }
    }

    /** 罐里有没有「能烧的」燃料（不是笼统的"非空"—— 装了水也不该算燃料）。 */
    private static boolean hasFuel(MBDMachine machine) {
        final FluidTankCapabilityTrait tank = tankOf(machine);
        if (tank == null) {
            return false;
        }
        final FluidStack stack = tank.storages[0].getFluid();
        return !stack.isEmpty() && CombustionEngineMachine.rateOf(stack) > 0;
    }

    /**
     * 该机器「最后一次看见的燃料功率」。
     *
     * <p>罐里非空就先更新缓存再返回；罐空（燃烧中）则返回上次记下的值。
     * 开局第一帧一定是「罐里有油、还没抽」的状态，所以正常流程里缓存不会空。
     */
    private static int cachedRate(MBDMachine machine) {
        final FluidTankCapabilityTrait tank = tankOf(machine);
        final BlockPos pos = machine.getHolder().getBlockPos();
        if (tank != null) {
            final FluidStack stack = tank.storages[0].getFluid();
            final int rate = CombustionEngineMachine.rateOf(stack);
            if (rate > 0) {
                LAST_RATE.put(pos, rate);
                return rate;
            }
        }
        return pos == null ? 0 : LAST_RATE.getOrDefault(pos, 0);
    }

    /** 配方里每 tick 的发电量（{@code forge_energy} 输出内容）。 */
    private static int recipeRate(MBDRecipe recipe) {
        if (recipe == null) {
            return 0;
        }
        final List<Content> contents = recipe.getOutputContents(ForgeEnergyRecipeCapability.CAP);
        if (contents.isEmpty()) {
            return 0;
        }
        final Integer value = ForgeEnergyRecipeCapability.CAP.of(contents.get(0).content);
        return value == null ? 0 : value;
    }

    private static RecipeLogic firstLogic(MBDMachine machine) {
        final List<RecipeLogic> logics = machine.getRecipeLogics();
        return logics.isEmpty() ? null : logics.get(0);
    }

    private static FluidTankCapabilityTrait tankOf(MBDMachine machine) {
        return machine.getTraitByName(FluidTankCapabilityTrait.class, CombustionEngineMachine.TRAIT_FLUID);
    }
}
