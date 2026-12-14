package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.capability.recipe.RecipeCapability;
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
 * HTR 运行规则（2026-12-11 从 MMCR 迁移，规则原样保留）：
 *
 * <ul>
 *   <li><b>判档</b>：配方档位（tholin=3 / tantalum=4 / abyss=5，其余=1）；
 *       结构内最低线圈档 &lt; 配方档 → 取消（高档可烧低档）。</li>
 *   <li><b>超档加成</b>（原曲线）：时长 ×0.8×0.4^(extra-1)（+1 级 -20%，之后每级 ×0.4）、
 *       能耗每级 -5%。例如钛 600t：+1 级 480t / +2 级 192t / +3 级 77t。</li>
 *   <li><b>超频能量口</b>：档位 ≥3 的配方需 ≥2 个能量接口（MV/LV 电源输入口合并计数）。</li>
 *   <li><b>轰鸣</b>：工作中每 40t 播 unboundmm:htr_furnace（1.98s，首尾相接无缝；
 *       音源注册走 sounds.json 原版通道，跨 KubeJS/Java 无需共享实例）。</li>
 * </ul>
 *
 * <p>挂点全部走 MBD2 官方事件（反编译核实）：
 * {@code MachineRecipeModifyEvent.Before}（可取消/可换配方，NeoForge.EVENT_BUS）
 * 与 {@code MachineTickEvent}。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class HtrEvents {

    /**
     * 配方档位（2026-12-11 复审修正）：改从配方 JSON 内嵌 {@code data.htr_tier} 读取，
     * 不在表内/未标注 = 档位 1（沿旧版「移植配方默认 MK1 可跑」）。
     *
     * <p>为什么不用 recipe.id 查表：反编译核实 MBDRecipeSerializer.CODEC 中 id 只来自
     * JSON 的可选 "id" 字段（无则 <b>null</b>）；KubeJS {@code .id(...)} 只是 vanilla
     * 配方文件路径，不会写进 MBDRecipe.id——按 id 查表永远 miss，判档会整体失效。</p>
     */

    /** 轰鸣音效 id（KubeJS sounds.json 注册，原版注册表可直接取）。 */
    private static final ResourceLocation FURNACE_SOUND =
            ResourceLocation.fromNamespaceAndPath("unboundmm", "htr_furnace");

    private HtrEvents() {
    }

    /** 本机是不是 HTR 主控。 */
    private static boolean isHtr(MBDMachine machine) {
        return machine.getDefinition().id().equals(HtrMachine.ID);
    }

    // ---------------- 判档 + 超档加成（配方启动前） ----------------

    @SubscribeEvent
    public static void onRecipeModify(MachineRecipeModifyEvent.Before event) {
        if (!(event.getMachine() instanceof MBDMultiblockMachine mm) || !isHtr(mm)) {
            return;
        }
        MBDRecipe recipe = event.getRecipe();
        if (recipe == null || !mm.isFormedValid()) {
            return; // 未成型交给结构校验，不掺和
        }

        // —— 扫部件：线圈最低档 + 能量输入口数（LV/MV 合并） ——
        int minTier = Integer.MAX_VALUE;
        int energyPorts = 0;
        for (IMultiPart part : mm.getParts()) {
            // MBDPartMachine extends MBDMachine（字节码核实），cast 拿定义
            if (!(part instanceof MBDMachine pm)) {
                continue;
            }
            ResourceLocation pid = pm.getDefinition().id();
            int t = HtrMachine.coilTierOf(pid);
            if (t > 0 && t < minTier) {
                minTier = t;
            }
            if (pid.equals(NHMvPorts.ENERGY_IN) || pid.equals(NHLvPorts.ENERGY_IN)) {
                energyPorts++;
            }
        }

        int tier = recipe.data != null && recipe.data.contains("htr_tier")
                ? Math.max(1, recipe.data.getInt("htr_tier")) : 1;

        // 线圈检测可用（部件列表非空即结构数据可靠，MMCR 版 fail-open 场景在此不存在）
        if (minTier != Integer.MAX_VALUE) {
            if (minTier < tier) {
                event.setCanceled(true); // 低档线圈烧高档配方
                return;
            }
            int extra = minTier - tier;
            if (extra > 0) {
                event.setRecipe(applyOverdrive(recipe, extra));
            }
        }

        if (tier >= 3 && energyPorts < 2) {
            event.setCanceled(true); // 超频配方需 ≥2 能量接口
        }
    }

    /** 超档加成（原曲线）：时长 ×0.8×0.4^(extra-1)，能耗每级 -5%。 */
    private static MBDRecipe applyOverdrive(MBDRecipe recipe, int extra) {
        MBDRecipe copy = recipe.deepCopied(recipe.id);
        float timeMul = (float) (0.8 * Math.pow(0.4, extra - 1));
        copy.duration = Math.max(20, Math.round(recipe.duration * timeMul));
        double feMul = 1.0 - 0.05 * extra;
        // MBDRecipe.inputs 是普通 Map（字节码核实，非 Guava Table）
        var energyInputs = copy.inputs.get(ForgeEnergyRecipeCapability.CAP);
        if (energyInputs != null) {
            for (int i = 0; i < energyInputs.size(); i++) {
                Content c = energyInputs.get(i);
                if (c.content instanceof Number) {
                    // 换新实例防串改原配方单例
                    energyInputs.set(i, new Content(
                            Math.max(1, (int) Math.round(((Number) c.content).intValue() * feMul)),
                            c.perTick, c.chance, c.tierChanceBoost, c.slotName, c.uiName));
                }
            }
        }
        return copy;
    }

    // ---------------- 运行轰鸣（每 40t） ----------------

    @SubscribeEvent
    public static void onMachineTick(MachineTickEvent event) {
        if (!(event.machine instanceof MBDMultiblockMachine mm) || !isHtr(mm)) {
            return;
        }
        if (!mm.isFormedValid() || mm.getLevel() == null || mm.getLevel().isClientSide) {
            return;
        }
        if (mm.getLevel().getGameTime() % 40 != 0) {
            return;
        }
        // 只在配方逻辑实际工作中发声（isActive = WORKING 状态）
        if (!mm.getRecipeLogic().isActive()) {
            return;
        }
        SoundEvent se = BuiltInRegistries.SOUND_EVENT.get(FURNACE_SOUND);
        if (se == null) {
            return; // sounds.json 未加载（理论上不会），静默跳过
        }
        var pos = mm.getPos();
        mm.getLevel().playSound(null, pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5,
                se, SoundSource.BLOCKS, 0.9F, 1.0F);
    }
}
