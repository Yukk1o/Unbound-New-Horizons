package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineTickEvent;
import com.lowdragmc.mbd2.common.runtime.RuntimeAutoIO;
import com.lowdragmc.mbd2.common.trait.IAutoIOTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.capabilities.Capabilities;
import net.neoforged.neoforge.energy.IEnergyStorage;

import java.util.Locale;

/**
 * 内燃机的「主动往后侧推电」运行时兜底 + 六面能力体检。
 *
 * <p>为什么需要这个类：MBD2 的 trait 参数在定义（{@code buildDefinition()}）里设好之后，
 * 机器实例真正读到的是 {@code RuntimeValue}——它优先取<b>存档里持久化的 override</b>，
 * 取不到才回落到定义里的值。老存档里的这台机器可能带着旧版留下的运行时值
 * （{@code auto_io.enable=false}、{@code interval=20}），只改定义改不动它。
 *
 * <p>这里每 tick 只做一次很便宜的读取：发现 enable 没开、或者推送间隔不是 1 tick，
 * 就当场纠正一次（只纠正一次，之后值就对上了，不再写）。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class CombustionEngineAutoIOFallback {

    /** 体检间隔（tick）：10 秒一条，够定位问题又不刷屏。定位完把这里删掉即可。 */
    private static final int PROBE_INTERVAL = 200;

    private CombustionEngineAutoIOFallback() {
    }

    @SubscribeEvent
    public static void onMachineTick(MachineTickEvent event) {
        final MBDMachine machine = event.machine;
        if (machine == null || !CombustionEngineMachine.ID.equals(machine.getDefinition().id())) {
            return;
        }
        if (!(machine.getTraitByName(CombustionEngineMachine.TRAIT_ENERGY) instanceof IAutoIOTrait autoIO)) {
            return;
        }
        final RuntimeAutoIO runtime = autoIO.getRuntimeAutoIO();
        if (runtime == null) {
            return;
        }
        // 注意：getOffsetTimer() = gameTime + 随机 offset(0~1200)，不是"机器自己的 tick 计数"，
        // 所以只能取模，不能判等。
        if (Math.floorMod(machine.getOffsetTimer(), PROBE_INTERVAL) == 0L) {
            probe(machine, runtime);
        }
        // 正常情况：enable = true 且 interval = 1，直接返回（每 tick 两次字段读，可忽略）
        if (runtime.enable.get() && runtime.intervalTicks() == 1) {
            return;
        }
        autoIO.setAutoIOInterval(1);
        autoIO.setAutoIOEnabled(true);
        machine.getFrontFacing().ifPresent(front -> autoIO.setAutoIOSide(front.getOpposite(), IO.OUT));
    }

    /**
     * 打一条体检：朝向 + autoIO 状态 + <b>六个面真实能查到的 IEnergyStorage</b>。
     *
     * <p>这一行能直接区分两种完全不同的故障：
     * 六面全 {@code null} → 能力根本没注册（问题在 trait / capability 注册）；
     * BACK 面有且 {@code OUT} → 能力正常，问题在"没人来抽"或"邻居收不了"。
     */
    private static void probe(MBDMachine machine, RuntimeAutoIO runtime) {
        if (!(machine.getLevel() instanceof ServerLevel server)) {
            return;
        }
        final StringBuilder caps = new StringBuilder();
        final StringBuilder neighbours = new StringBuilder();
        for (Direction side : Direction.values()) {
            final IEnergyStorage cap = server.getCapability(Capabilities.EnergyStorage.BLOCK, machine.getPos(), side);
            caps.append(side.name().toLowerCase(Locale.ROOT)).append('=');
            if (cap == null) {
                caps.append("null");
            } else {
                caps.append(cap.canExtract() ? "OUT" : "no-extract")
                        .append('/').append(cap.getEnergyStored());
            }
            caps.append(' ');

            // 邻居一侧：autoIO 推电时查的就是这个
            final IEnergyStorage nb = server.getCapability(Capabilities.EnergyStorage.BLOCK,
                    machine.getPos().relative(side), side.getOpposite());
            neighbours.append(side.name().toLowerCase(Locale.ROOT)).append('=')
                    .append(nb == null ? "-" : ("recv:" + (nb.canReceive() ? "Y" : "N")))
                    .append(' ');
        }
        NewHorizonCore.LOG.info(
                "[combustion] front={} working={} autoIO(enable={},interval={}) stored={} caps[{}] neighbours[{}]",
                machine.getFrontFacing().orElse(null), machine.getMachineStateName(),
                runtime.enable.get(), runtime.intervalTicks(), storedEnergy(machine),
                caps.toString().trim(), neighbours.toString().trim());
    }

    private static int storedEnergy(MBDMachine machine) {
        return machine.getTraitByName(CombustionEngineMachine.TRAIT_ENERGY)
                instanceof ForgeEnergyCapabilityTrait energy ? energy.getStorage().getEnergyStored() : -1;
    }
}
