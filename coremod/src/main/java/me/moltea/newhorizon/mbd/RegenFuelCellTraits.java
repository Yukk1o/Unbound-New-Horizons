package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.trait.ITrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalStorage;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import java.util.ArrayList;
import java.util.List;
import mekanism.api.Action;
import mekanism.api.MekanismAPI;
import mekanism.api.chemical.Chemical;
import mekanism.api.chemical.ChemicalStack;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.material.Fluids;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;

/**
 * 再生燃料电池的反应与发电逻辑（2026-12-09）。
 *
 * <p><b>为什么跨 trait 取料而不是靠 autoIO</b>：MBD2 的 part 只暴露自己的容器，
 * {@code ForgeEnergyCapabilityTrait.handleAutoIO} 是从「相邻方块」抽 —— 在多方块里
 * 邻居全是结构件，抽不到控制器的东西。所以这里用 {@code machine.getRecipeLogicTraits()}，
 * 它（字节码已核）在成形时返回「控制器自身 trait + 全部 part 的 trait」，
 * 于是气罐（化学品接口）与产水罐（流体输出口）都能直接被主控读写。
 *
 * <p>化学反应：2 H₂ + O₂ → 2 H₂O + 电。缺任一气体即待机，不耗气也不产水。
 */
final class RegenFuelCellTraits {

    private static Chemical HYDROGEN;
    private static Chemical OXYGEN;

    private RegenFuelCellTraits() {
    }

    static ForgeEnergyCapabilityTraitDefinition generator() {
        return new RfcDefinition();
    }

    private static Chemical chem(String path) {
        return MekanismAPI.CHEMICAL_REGISTRY.get(
                ResourceLocation.fromNamespaceAndPath("mekanism", path));
    }

    private static Chemical hydrogen() {
        if (HYDROGEN == null) {
            HYDROGEN = chem("hydrogen");
        }
        return HYDROGEN;
    }

    private static Chemical oxygen() {
        if (OXYGEN == null) {
            OXYGEN = chem("oxygen");
        }
        return OXYGEN;
    }

    private static final class RfcDefinition extends ForgeEnergyCapabilityTraitDefinition {
        RfcDefinition() {
            setName(RegenFuelCellMachine.TRAIT_ENERGY);
            setCapacity(RegenFuelCellMachine.FE_CAPACITY);
            setMaxReceive(RegenFuelCellMachine.FE_MAX);
            setMaxExtract(RegenFuelCellMachine.FE_RATE);
            setRecipeHandlerIO(IO.OUT);
            setGuiIO(IO.OUT);
            getCapabilityIO().setAllIO(IO.OUT);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new RfcTrait(machine, this);
        }
    }

    // ── 运行状态（GUI 行用；放在外层类上，RfcUiBinding 同包可读）──
    static final int ST_GEN = 1;
    static final int ST_NO_H2 = 2;
    static final int ST_NO_O2 = 3;
    static final int ST_FULL = 4;
    static final int ST_WATER = 5;
    static final int ST_UNFORMED = 6;

    private static final class RfcTrait extends ForgeEnergyCapabilityTrait {

        // ── 发电波动（2026-12-10 用户要求）──────────────────────────────────
        //   运行中随机进入「降效期」：功率 ×(0.90~0.95)，持续 200~1200 tick；触发概率 0.0008/t ≈ 平均 1 分钟一次（2026-12-11 用户反馈降效太频繁）
        //   触发：每 tick 0.4% 概率 ≈ 平均 250 tick（12.5s）一次
        private static final java.util.Random RNG = new java.util.Random();
        private int fluctTicks = 0;
        private float fluctFactor = 1.0F;

        // ── 界面状态（2026-12-11）：服务端实测值，经 intValS2C 同步给 GUI ──
        /** 上一 tick 实际发电量（FE/t）。 */
        private int lastFe = 0;
        /** 运行状态：见 ST_* 常量。 */
        private int state = ST_UNFORMED;

        static final int ST_GEN = 1;
        static final int ST_NO_H2 = 2;
        static final int ST_NO_O2 = 3;
        static final int ST_FULL = 4;
        static final int ST_WATER = 5;
        static final int ST_UNFORMED = 6;

        RfcTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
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
            if (!(level instanceof ServerLevel)) {
                return;
            }
            // 没成形就只是几块方块，不反应
            if (!(machine instanceof MBDMultiblockMachine multi) || !multi.isFormed()) {
                lastFe = 0;
                state = ST_UNFORMED;
                return;
            }

            // 0) 波动计时 —— 必须在气体检查**之前**推进：
            //    放在后面时，一断气计时就冻结，「不超过 1 分钟」的承诺会被破坏（2026-12-11 修正）
            if (fluctTicks > 0) {
                if (--fluctTicks == 0) {
                    fluctFactor = 1.0F;
                }
            } else if (RNG.nextFloat() < 0.0008F) {
                fluctFactor = 0.90F + RNG.nextFloat() * 0.05F;    // -5% ~ -10%
                fluctTicks = 200 + RNG.nextInt(1001);             // 10 ~ 60 秒
            }

            final Chemical h2 = hydrogen();
            final Chemical o2 = oxygen();
            if (h2 == null || o2 == null) {
                lastFe = 0;
                state = ST_NO_H2;
                return;
            }

            final List<ITrait> traits = machine.getRecipeLogicTraits();

            // 1) 数气：按气体种类累加，与罐位无关（玩家接哪一面都行）
            long gasH2 = 0L;
            long gasO2 = 0L;
            final List<ChemicalStorage> gasTanks = new ArrayList<>();
            for (ITrait trait : traits) {
                if (!(trait instanceof ChemicalTankCapabilityTrait chem)) {
                    continue;
                }
                for (ChemicalStorage tank : chem.storages) {
                    gasTanks.add(tank);
                    final ChemicalStack stack = tank.getChemicalInTank(0);
                    if (stack.isEmpty()) {
                        continue;
                    }
                    if (stack.is(h2)) {
                        gasH2 += stack.getAmount();
                    } else if (stack.is(o2)) {
                        gasO2 += stack.getAmount();
                    }
                }
            }
            if (gasH2 < RegenFuelCellMachine.H2_PER_UNIT) {
                lastFe = 0;
                state = ST_NO_H2;
                return;
            }
            if (gasO2 < RegenFuelCellMachine.O2_PER_UNIT) {
                lastFe = 0;
                state = ST_NO_O2;
                return;
            }

            // 2) 水罐剩余空间（只往空罐或已经装水的罐里灌）
            long waterSpace = 0L;
            final List<FluidStorage> waterTanks = new ArrayList<>();
            for (ITrait trait : traits) {
                if (!(trait instanceof FluidTankCapabilityTrait fluid)) {
                    continue;
                }
                for (FluidStorage tank : fluid.storages) {
                    if (!tank.getFluid().isEmpty() && tank.getFluid().getFluid() != Fluids.WATER) {
                        continue;
                    }
                    waterTanks.add(tank);
                    waterSpace += tank.getCapacity() - tank.getFluidAmount();
                }
            }

            // 3) 本轮能反应几个单元：受气量 / 水空间 / 电量空间 / 单 tick 上限共同限制
            final int energySpace = storage.getMaxEnergyStored() - storage.getEnergyStored();
            int units = (int) Math.min(RegenFuelCellMachine.UNITS_PER_TICK,
                    Math.min(gasH2 / RegenFuelCellMachine.H2_PER_UNIT,
                            gasO2 / RegenFuelCellMachine.O2_PER_UNIT));
            units = (int) Math.min(units, waterSpace / RegenFuelCellMachine.WATER_PER_UNIT);
            units = Math.min(units, energySpace / RegenFuelCellMachine.FE_PER_UNIT);
            if (units <= 0) {
                lastFe = 0;
                // 电装不下优先报「电量已满」，其次才是水罐满
                state = energySpace < RegenFuelCellMachine.FE_PER_UNIT ? ST_FULL : ST_WATER;
                return;
            }

            // 4) 扣气 → 产水 → 发电
            draw(gasTanks, h2, (long) units * RegenFuelCellMachine.H2_PER_UNIT);
            draw(gasTanks, o2, (long) units * RegenFuelCellMachine.O2_PER_UNIT);

            int waterLeft = units * RegenFuelCellMachine.WATER_PER_UNIT;
            for (FluidStorage tank : waterTanks) {
                if (waterLeft <= 0) {
                    break;
                }
                waterLeft -= tank.fill(new FluidStack(Fluids.WATER, waterLeft), IFluidHandler.FluidAction.EXECUTE);
            }

            final int generated = (int) (units * RegenFuelCellMachine.FE_PER_UNIT * fluctFactor);
            storage.receiveEnergy(generated, false);
            lastFe = generated;
            state = ST_GEN;

            // 5) 把电推给结构里的通用电源输出口（那 1M 缓冲才是玩家/线缆抽的口子）
            pushEnergy(traits);
        }

        /** 从若干气罐里按气体种类抽走指定量（不足则抽多少算多少）。 */
        private void draw(List<ChemicalStorage> tanks, Chemical chemical, long amount) {
            long left = amount;
            for (ChemicalStorage tank : tanks) {
                if (left <= 0L) {
                    return;
                }
                final ChemicalStack stack = tank.getChemicalInTank(0);
                if (stack.isEmpty() || !stack.is(chemical)) {
                    continue;
                }
                final ChemicalStack out = tank.extractChemical(Math.min(left, stack.getAmount()), Action.EXECUTE);
                left -= out.getAmount();
            }
        }

        /** 只往「别的」能量 trait（电源输出口）里灌，避免自己抽自己。 */
        private void pushEnergy(List<ITrait> traits) {
            for (ITrait trait : traits) {
                if (!(trait instanceof ForgeEnergyCapabilityTrait other) || other == this) {
                    continue;
                }
                final int available = storage.extractEnergy(RegenFuelCellMachine.FE_RATE, true);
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

    // ── 界面查询（2026-12-11 重写）：服务端取值 → intValS2C 同步，GUI 端拼文本 ──
    //    旧版 currentFePerTick/currentFluctuation 读的是「理论满功率×系数」，没气也显示满功率，
    //    且 fluctFactor 只在服务端，客户端永远读到 1.0 —— 全部废弃。
    static int lastFe(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        return t == null ? 0 : t.lastFe;
    }

    static int state(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        return t == null ? RfcTrait.ST_UNFORMED : t.state;
    }

    static int fluctTicks(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        return t == null ? 0 : t.fluctTicks;
    }

    /** 降效百分比（5~10），无波动时 0。 */
    static int fluctPercent(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        if (t == null || t.fluctTicks <= 0) {
            return 0;
        }
        return Math.round((1.0F - t.fluctFactor) * 100);
    }

    /** 主控发电缓冲（不含输出口）。 */
    static long mainStored(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        return t == null || t.storage == null ? 0L : t.storage.getEnergyStored();
    }

    static long mainCapacity(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        RfcTrait t = find(machine);
        return t == null || t.storage == null ? RegenFuelCellMachine.FE_CAPACITY : t.storage.getMaxEnergyStored();
    }

    private static RfcTrait find(com.lowdragmc.mbd2.common.machine.MBDMachine machine) {
        if (machine == null) {
            return null;
        }
        for (com.lowdragmc.mbd2.common.trait.ITrait trait : machine.getRecipeLogicTraits()) {
            if (trait instanceof RfcTrait rfc) {
                return rfc;
            }
        }
        return null;
    }
}
