package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.machine.IMachine;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;

/**
 * CSP 热网（2026-12-09）。
 *
 * <p><b>为什么用「能量 trait」当热量容器</b>：MBD2 的自定义 trait 需要注册新的
 * {@code TraitDefinitionType} 并配套 codec，风险高；而 {@code ForgeEnergyCapabilityTrait}
 * 已经自带「int 存储 + NBT 存档 + 客户端同步 + 定时 tick」四件套，把
 * {@code capabilityIO} 设成 {@code NONE} 之后它<b>不对外暴露任何 FE 能力</b>，
 * 内部就退化成一只纯粹的数值罐。所以热网里它叫热、不叫电，管道也接不上。
 *
 * <p><b>三种 trait 名就是三个角色标记</b>，靠名字找邻居，不需要去比对机器定义：
 * <ul>
 *   <li>{@code csp_heat_out} —— 塔（热源，只有出）</li>
 *   <li>{@code csp_heat_buf} —— 罐（缓冲，可从塔抽、可被汽轮机抽）</li>
 *   <li>{@code csp_heat_in}  —— 汽轮机（热汇，只往里抽）</li>
 * </ul>
 *
 * <p><b>传输方式</b>：不做热管道，按设计定稿「隔空取热」——罐每 2 秒扫一次
 * {@link #RADIUS} 格内的塔并抽热，汽轮机同样扫罐。扫描带缓存，避免每 tick 全量遍历。
 */
final class CspHeat {

    /** 隔空传热半径（格）。塔 ↔ 罐 ↔ 汽轮机都必须在这个范围内。 */
    static final int RADIUS = 12;

    private CspHeat() {
    }

    /** 取机器身上某个名字的「热罐」；没有就返回 null。 */
    static ForgeEnergyCapabilityTrait trait(MBDMachine machine, String name) {
        if (machine == null || name == null) {
            return null;
        }
        final ITrait trait = machine.getTraitByName(name);
        return trait instanceof ForgeEnergyCapabilityTrait fe ? fe : null;
    }

    /** 当前储热。 */
    static int stored(MBDMachine machine, String name) {
        final ForgeEnergyCapabilityTrait t = trait(machine, name);
        return t == null || t.storage == null ? 0 : t.storage.getEnergyStored();
    }

    /** 上限。 */
    static int capacity(MBDMachine machine, String name) {
        final ForgeEnergyCapabilityTrait t = trait(machine, name);
        return t == null || t.storage == null ? 0 : t.storage.getMaxEnergyStored();
    }

    /** 注热，返回实际接收量。 */
    static int add(MBDMachine machine, String name, int amount) {
        if (amount <= 0) {
            return 0;
        }
        final ForgeEnergyCapabilityTrait t = trait(machine, name);
        return t == null || t.storage == null ? 0 : t.storage.receiveEnergy(amount, false);
    }

    /** 抽热，返回实际抽到的量。 */
    static int take(MBDMachine machine, String name, int amount) {
        if (amount <= 0) {
            return 0;
        }
        final ForgeEnergyCapabilityTrait t = trait(machine, name);
        return t == null || t.storage == null ? 0 : t.storage.extractEnergy(amount, false);
    }

    /**
     * 扫出中心周围 {@link #RADIUS} 格内所有带指定热 trait 的机器。
     *
     * <p>只该在服务端、并且<b>带节流</b>调用（见各机器的 {@code refreshIn}）：
     * 25×25×25 全量方块实体查找约几毫秒，每 tick 扫会卡。
     */
    static List<MBDMachine> nearby(Level level, BlockPos center, String name) {
        final List<MBDMachine> out = new ArrayList<>();
        if (level == null || level.isClientSide) {
            return out;
        }
        final BlockPos min = center.offset(-RADIUS, -RADIUS, -RADIUS);
        final BlockPos max = center.offset(RADIUS, RADIUS, RADIUS);
        for (BlockPos pos : BlockPos.betweenClosed(min, max)) {
            final IMachine machine = IMachine.ofMachine(level, pos).orElse(null);
            if (machine instanceof MBDMachine mbd && mbd.getTraitByName(name) != null) {
                out.add(mbd);
            }
        }
        return out;
    }

    /** 过滤掉已经失效（被拆 / 区块卸载）的机器。 */
    static void prune(List<MBDMachine> machines) {
        machines.removeIf(m -> m == null || m.isInValid());
    }
}
