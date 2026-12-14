package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.gui.ui.UI;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import java.util.List;
import java.util.function.IntSupplier;
import net.minecraft.network.chat.Component;

/**
 * 再生燃料电池界面绑定（2026-12-11 重写）。
 *
 * <p>旧版两个致命伤（用户截图问题的根因）：
 * <ol>
 *   <li>开头「模板里已有 {@code ui:rfc_power} 就 return」—— 而模板恰好有这个 id，
 *       导致后面的悬停白线 / 电量文字绑定<b>一次都没执行过</b>；</li>
 *   <li>模板槽位 id 没按 trait 名写，能量条写成 {@code ui:energy}（trait 叫
 *       {@code rfc_energy}）—— 能量条与氢/氧/水槽<b>从没被绑过数据</b>。</li>
 * </ol>
 *
 * <p>新版：由 {@link NHUiBinding} 分发进来，模板 id 全部用 {@code ui:rfc_*} 自定义名，
 * 在这里按结构里实际的接口数量手动绑定；电量、输出口、功率、波动四行全部走
 * {@code intValS2C} 同步（MBD2 官方 ForgeEnergy 条的同款写法）。
 */
public final class RfcUiBinding {

    private RfcUiBinding() {
    }

    static void bind(UI ui, MBDMachine machine) {
        // ── 能量条（合计 = 主控缓冲 + 全部输出口缓冲）────────────────────────
        final List<com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait> outPorts =
                UiBind.energyTraits(machine, NHMvPorts.ENERGY_OUT);
        UiBind.bindBar(ui, RegenFuelCellUi.ENERGY_BAR,
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainStored(machine) + UiBind.sumStored(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainCapacity(machine) + UiBind.sumCapacity(outPorts)));
        UiBind.bindHoverLines(ui, RegenFuelCellUi.ENERGY_BAR);
        UiBind.bindTooltip(ui, RegenFuelCellUi.ENERGY_BAR, new IntSupplier[] {
                () -> (int) Math.min(Integer.MAX_VALUE, RegenFuelCellTraits.mainStored(machine)),
                () -> (int) Math.min(Integer.MAX_VALUE, RegenFuelCellTraits.mainCapacity(machine)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainStored(machine) + UiBind.sumStored(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainCapacity(machine) + UiBind.sumCapacity(outPorts)),
        }, v -> List.of(
                Component.translatable("gui.new_horizoncore.rfc.tip.main",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])),
                Component.translatable("gui.new_horizoncore.rfc.tip.out",
                        UiBind.fmt(v[2]), UiBind.fmt(v[3])),
                Component.translatable("gui.new_horizoncore.rfc.tip.total",
                        UiBind.fmt(v[4]), UiBind.fmt(v[5]))));

        // ── 四行状态 ─────────────────────────────────────────────────────
        UiBind.bindRow(ui, RegenFuelCellUi.ROW_ENERGY, new IntSupplier[] {
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainStored(machine) + UiBind.sumStored(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE,
                        RegenFuelCellTraits.mainCapacity(machine) + UiBind.sumCapacity(outPorts)),
        }, v -> Component.translatable("gui.new_horizoncore.rfc.row.energy",
                UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        UiBind.bindRow(ui, RegenFuelCellUi.ROW_OUT, new IntSupplier[] {
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumStored(outPorts)),
                () -> (int) Math.min(Integer.MAX_VALUE, UiBind.sumCapacity(outPorts)),
        }, v -> v[1] <= 0
                ? Component.translatable("gui.new_horizoncore.rfc.row.out.none")
                : Component.translatable("gui.new_horizoncore.rfc.row.out",
                        UiBind.fmt(v[0]), UiBind.fmt(v[1])));

        UiBind.bindRow(ui, RegenFuelCellUi.ROW_POWER, new IntSupplier[] {
                () -> RegenFuelCellTraits.lastFe(machine),
                () -> RegenFuelCellTraits.state(machine),
        }, v -> v[1] == RegenFuelCellTraits.ST_GEN
                ? Component.translatable("gui.new_horizoncore.rfc.row.power.on",
                        UiBind.fmt(v[0]))
                : Component.translatable("gui.new_horizoncore.rfc.row.power.off",
                        UiBind.fmt(0L), stateKey(v[1])));

        UiBind.bindRow(ui, RegenFuelCellUi.ROW_FLUCT, new IntSupplier[] {
                () -> RegenFuelCellTraits.fluctTicks(machine),
                () -> RegenFuelCellTraits.fluctPercent(machine),
        }, v -> v[0] > 0
                ? Component.translatable("gui.new_horizoncore.rfc.row.fluct.active",
                        v[1], (v[0] + 19) / 20)
                : Component.translatable("gui.new_horizoncore.rfc.row.fluct.stable"));

        // ── 槽位：按结构里实际接口数量绑定，缺的隐藏 ────────────────────────
        UiBind.bindChemSlots(ui, RegenFuelCellUi.CHEM_PREFIX, chemTraits(machine));
        UiBind.bindFluidSlots(ui, RegenFuelCellUi.FLUID_PREFIX,
                UiBind.fluidTanks(machine, NHMvPorts.FLUID_OUT));
    }

    private static List<com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait> chemTraits(MBDMachine machine) {
        java.util.List<com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait> out =
                new java.util.ArrayList<>();
        for (MBDMachine pm : UiBind.ports(machine, NHMvPorts.CHEM_IN)) {
            com.lowdragmc.mbd2.common.trait.ITrait trait = pm.getTraitByName("port_chemical");
            if (trait instanceof com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait chem) {
                out.add(chem);
            }
        }
        return out;
    }

    private static Component stateKey(int state) {
        return Component.translatable("gui.new_horizoncore.rfc.state." + state);
    }
}
