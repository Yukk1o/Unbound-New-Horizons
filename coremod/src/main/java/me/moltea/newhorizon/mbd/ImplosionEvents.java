package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.machine.IMultiPart;
import com.lowdragmc.mbd2.api.recipe.MBDRecipe;
import com.lowdragmc.mbd2.api.recipe.content.Content;
import com.lowdragmc.mbd2.common.capability.recipe.ForgeEnergyRecipeCapability;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineRecipeModifyEvent;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineTickEvent;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundSource;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 聚爆压缩机运行规则（2026-12-11 从 MMCR 迁移，规则原样保留）：
 *
 * <ul>
 *   <li><b>超频</b>：1 个电源口正常运行；第 2 个起每多 1 口 = 时长 ×0.5、
 *       功率（FE/t）×2，逐口叠加（总耗电不变）。能量口上限 4，
 *       即最高 3 级超频 = 8 倍速 / 8 倍功率。</li>
 *   <li><b>爆轰音</b>：工作中每 60t（3 秒）播 {@code minecraft:entity.generic.explode}
 *       （音量 1.2）——压力装药与加压阶段的节拍，沿旧版设定。</li>
 * </ul>
 *
 * <p>挂点全部走 MBD2 官方事件（与 {@link HtrEvents} 同款，反编译核实）：
 * {@code MachineRecipeModifyEvent.Before} 与 {@code MachineTickEvent}。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class ImplosionEvents {

    /** 爆轰音效 id（原版注册表直取）。 */
    private static final ResourceLocation EXPLODE_SOUND =
            ResourceLocation.fromNamespaceAndPath("minecraft", "entity.generic.explode");

    private ImplosionEvents() {
    }

    /** 本机是不是聚爆压缩机主控。 */
    private static boolean isImplosion(MBDMachine machine) {
        return machine.getDefinition().id().equals(ImplosionMachine.ID);
    }

    // ---------------- 电源口超频（配方启动前） ----------------

    @SubscribeEvent
    public static void onRecipeModify(MachineRecipeModifyEvent.Before event) {
        if (!(event.getMachine() instanceof MBDMultiblockMachine mm) || !isImplosion(mm)) {
            return;
        }
        MBDRecipe recipe = event.getRecipe();
        if (recipe == null || !mm.isFormedValid()) {
            return; // 未成型交给结构校验，不掺和
        }

        // —— 数电源输入口（LV/MV 合并计数） ——
        int energyPorts = 0;
        for (IMultiPart part : mm.getParts()) {
            if (!(part instanceof MBDMachine pm)) {
                continue;
            }
            ResourceLocation pid = pm.getDefinition().id();
            if (pid.equals(NHMvPorts.ENERGY_IN) || pid.equals(NHLvPorts.ENERGY_IN)) {
                energyPorts++;
            }
        }

        int extra = energyPorts - 1;
        if (extra > 0) {
            event.setRecipe(applyOverclock(recipe, extra));
        }
    }

    /**
     * 逐口超频（原曲线）：时长 ×0.5^extra（8 倍速封顶）、功率 ×2^extra。
     * 总耗电不变——功率翻倍完全由速度翻倍抵消，沿旧版「速度×2、功率×2」设定。
     */
    private static MBDRecipe applyOverclock(MBDRecipe recipe, int extra) {
        MBDRecipe copy = recipe.deepCopied(recipe.id);
        copy.duration = Math.max(1, (int) Math.round(recipe.duration * Math.pow(0.5, extra)));
        double feMul = Math.pow(2, extra);
        // MBDRecipe.inputs 是普通 Map（字节码核实）
        var energyInputs = copy.inputs.get(ForgeEnergyRecipeCapability.CAP);
        if (energyInputs != null) {
            for (int i = 0; i < energyInputs.size(); i++) {
                Content c = energyInputs.get(i);
                if (c.content instanceof Number) {
                    // 换新实例防串改原配方单例（HTR 同款做法）
                    energyInputs.set(i, new Content(
                            Math.min(Integer.MAX_VALUE,
                                    (int) Math.min(Integer.MAX_VALUE, Math.round(((Number) c.content).intValue() * feMul))),
                            c.perTick, c.chance, c.tierChanceBoost, c.slotName, c.uiName));
                }
            }
        }
        return copy;
    }

    // ---------------- 爆轰音（每 60t） ----------------

    @SubscribeEvent
    public static void onMachineTick(MachineTickEvent event) {
        if (!(event.machine instanceof MBDMultiblockMachine mm) || !isImplosion(mm)) {
            return;
        }
        if (!mm.isFormedValid() || mm.getLevel() == null || mm.getLevel().isClientSide) {
            return;
        }
        if (mm.getLevel().getGameTime() % 60 != 0) {
            return;
        }
        // 只在配方逻辑实际工作中发声（isActive = WORKING 状态）
        if (!mm.getRecipeLogic().isActive()) {
            return;
        }
        SoundEvent se = BuiltInRegistries.SOUND_EVENT.get(EXPLODE_SOUND);
        if (se == null) {
            return; // 理论上不会，静默跳过
        }
        var pos = mm.getPos();
        mm.getLevel().playSound(null, pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5,
                se, SoundSource.BLOCKS, 1.2F, 1.0F);
    }
}
