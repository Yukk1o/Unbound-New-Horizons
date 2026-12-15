package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import java.util.List;
import net.minecraft.world.level.Level;

/**
 * 太阳能阵列的发电存储（2026-12-09）。
 *
 * <p>只做一件事：主控 {@code solar_energy} 每 tick 按光照往自己罐里灌电，只出不进。
 *
 * <p><b>电怎么出去</b>：不再有专用电源口。结构里插的 {@link NHMvPorts#ENERGY_OUT}
 * 自带 autoIO，会按 {@code extractEnergy} 从相邻的主控把电抽进自己的 1M FE 缓冲，
 * 玩家/线缆再从接口抽。所以这里不需要任何代理代码，换任何机器都一样。
 */
final class SolarArrayTraits {

    private SolarArrayTraits() {
    }

    static ForgeEnergyCapabilityTraitDefinition generator() {
        return new GeneratorDefinition();
    }

    private static final class GeneratorDefinition extends ForgeEnergyCapabilityTraitDefinition {
        GeneratorDefinition() {
            setName(SolarArrayMachine.TRAIT_ENERGY);
            setCapacity(SolarArrayMachine.FE_CAPACITY);
            // 自己往里灌电：maxReceive 只需容得下最高一档发电量
            setMaxReceive(SolarArrayMachine.FE_MAX);
            // 对外只许抽（通用电源输出口就是从这里抽）
            setMaxExtract(SolarArrayMachine.FE_MAX_EXTRACT);
            setRecipeHandlerIO(IO.OUT);
            setGuiIO(IO.OUT);
            getCapabilityIO().setAllIO(IO.OUT);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new GeneratorTrait(machine, this);
        }
    }

    private static final class GeneratorTrait extends ForgeEnergyCapabilityTrait {
        GeneratorTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine machine = getMachine();
            if (machine == null || storage == null) {
                return;
            }
            final Level level = machine.getLevel();
            if (level == null || level.isClientSide) {
                return;
            }
            // 没成形就是一块普通方块，不发电
            if (!(machine instanceof MBDMultiblockMachine multi) || !multi.isFormed()) {
                return;
            }
            final int fe = SolarArrayMachine.fePerTick(level, machine.getPos());
            if (fe > 0) {
                storage.receiveEnergy(fe, false);
            }
            // 2026-12-15：把电推给结构里的通用电源输出口（那 1M 缓冲才是玩家/线缆抽的口子）。
            // 通用能源口内部 autoIO 已统一成「主动外推」（只推自己缓冲里的电），
            // 不会反抽主控的电，所以这里必须像再生燃料电池那样跨 trait 显式搬。
            pushEnergy(machine);
        }

        /** 只往「别的」能量 trait（电源输出口）里灌，避免自己抽自己。 */
        private void pushEnergy(MBDMachine machine) {
            final List<ITrait> traits = machine.getRecipeLogicTraits();
            for (ITrait trait : traits) {
                if (!(trait instanceof ForgeEnergyCapabilityTrait other) || other == this) {
                    continue;
                }
                if (other.storage == null) {
                    continue;
                }
                final int available = storage.extractEnergy(SolarArrayMachine.FE_MAX_EXTRACT, true);
                if (available <= 0) {
                    continue;
                }
                final int accepted = other.storage.receiveEnergy(available, false);
                if (accepted > 0) {
                    storage.extractEnergy(accepted, false);
                }
            }
        }
    }
}
