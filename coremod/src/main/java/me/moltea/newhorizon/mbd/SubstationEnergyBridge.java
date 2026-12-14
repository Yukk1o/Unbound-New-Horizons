package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import java.util.List;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;

/**
 * T1 变电站的能量桥（2026-12-10）。
 *
 * <p><b>为什么必须自己写</b>：MBD2 的 part（能源接口）各自持有独立的 storage，
 * {@code ForgeEnergyCapabilityTrait.handleAutoIO} 只跟**相邻方块**交换 —— 在多方块里
 * 邻居全是结构件，所以电缆灌进接口的 15 MFE 会一直卡在接口里、进不了主控。
 * （{@code RegenFuelCellTraits} 遇到的是同一个问题，解法也一样：跨 trait 直接搬。）
 *
 * <p><b>搬法</b>：每 tick
 * <ul>
 *   <li>入口（{@code t1_substation_energy_in}）→ 主控，上限 15 MFE/t</li>
 *   <li>主控 → 出口（{@code t1_substation_energy_out}），上限 8 MFE/t</li>
 * </ul>
 * 按**方块 id** 区分入口/出口（trait name 两者同为 {@code port_energy}，靠名字分不开）。
 */
final class SubstationEnergyBridge {

    private SubstationEnergyBridge() {
    }

    static ForgeEnergyCapabilityTraitDefinition definition() {
        return new BridgeDefinition();
    }

    private static final class BridgeDefinition extends ForgeEnergyCapabilityTraitDefinition {
        BridgeDefinition() {
            setName(T1SubstationMachine.TRAIT_ENERGY);
            setCapacity(T1SubstationMachine.FE_CAPACITY);
            setMaxReceive(T1SubstationMachine.FE_MAX_IN);
            setMaxExtract(T1SubstationMachine.FE_MAX_OUT);
            setRecipeHandlerIO(com.lowdragmc.mbd2.api.capability.recipe.IO.BOTH);
            setGuiIO(com.lowdragmc.mbd2.api.capability.recipe.IO.BOTH);
            getCapabilityIO().setAllIO(com.lowdragmc.mbd2.api.capability.recipe.IO.BOTH);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new BridgeTrait(machine, this);
        }
    }

    private static final class BridgeTrait extends ForgeEnergyCapabilityTrait {

        /** 诊断：每 100 tick 打一次状态，定位「电没搬过去」到底卡在哪。 */
        private int dbgTicks = 0;

        BridgeTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public void serverTick() {
            super.serverTick();
            final MBDMachine self = getMachine();
            if (self == null || storage == null || self.getHolder() == null) {
                return;
            }
            if (!(self instanceof com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine multi)
                    || !multi.isFormed()) {
                return;
            }

            final List<ITrait> traits = self.getRecipeLogicTraits();

            // 诊断日志：结构里的 energy trait 有哪几个、方块 id 是什么、各自电量多少
            if (++dbgTicks % 100 == 0) {
                StringBuilder sb = new StringBuilder("[T1桥] 主池 " + storage.getEnergyStored()
                        + "/" + storage.getMaxEnergyStored() + " · energy trait " + traits.size());
                for (ITrait t : traits) {
                    if (t == this || !(t instanceof ForgeEnergyCapabilityTrait p)) {
                        continue;
                    }
                    String id = "?";
                    try {
                        MBDMachine pm0 = p.getMachine();
                        if (pm0 != null && pm0.getHolder() != null) {
                            id = BuiltInRegistries.BLOCK.getKey(
                                    pm0.getHolder().getBlockState().getBlock()).toString();
                        }
                    } catch (Exception ignored) {
                        id = "err";
                    }
                    sb.append(" | ").append(id).append("=")
                            .append(p.storage == null ? -1 : p.storage.getEnergyStored());
                }
                me.moltea.newhorizon.NewHorizonCore.LOG.info(sb.toString());
            }
            for (ITrait trait : traits) {
                if (!(trait instanceof ForgeEnergyCapabilityTrait port) || trait == this) {
                    continue;
                }
                if (port.storage == null) {
                    continue;
                }
                MBDMachine pm = port.getMachine();
                if (pm == null || pm.getHolder() == null) {
                    continue;
                }
                ResourceLocation id = BuiltInRegistries.BLOCK.getKey(
                        pm.getHolder().getBlockState().getBlock());

                if (NHMvPorts.T1_ENERGY_IN.equals(id)) {
                    // 入口 → 主控
                    int space = storage.getMaxEnergyStored() - storage.getEnergyStored();
                    if (space <= 0) {
                        continue;
                    }
                    int want = Math.min(T1SubstationMachine.FE_MAX_IN, space);
                    int got = port.storage.extractEnergy(want, true);
                    if (got > 0) {
                        int moved = port.storage.extractEnergy(got, false);
                        if (moved > 0) {
                            storage.receiveEnergy(moved, false);
                        }
                    }
                } else if (NHMvPorts.T1_ENERGY_OUT.equals(id)) {
                    // 主控 → 出口
                    int space = port.storage.getMaxEnergyStored() - port.storage.getEnergyStored();
                    if (space <= 0) {
                        continue;
                    }
                    int want = Math.min(T1SubstationMachine.FE_MAX_OUT, space);
                    int got = storage.extractEnergy(want, true);
                    if (got > 0) {
                        int moved = storage.extractEnergy(got, false);
                        if (moved > 0) {
                            port.storage.receiveEnergy(moved, false);
                        }
                    }
                }
            }
        }
    }
}
