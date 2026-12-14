package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.MBDRecipe;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineRecipeModifyEvent;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 电子束熔炼炉运行规则（2026-12-11 用户设定）：
 * <p><b>维度硬门槛</b>：所有配方只能在 UNBOUND 的 MOON 维度（{@code unbound:moon}）
 * 运行——高真空 + 低重力是电子束熔炼的物理前提。其他维度机器一律拒绝启动。
 * 拒绝原因同时显示在<b>主控 GUI 的提示行</b>（见 {@link NHUiBinding} 的 ROW_HINT 绑定），
 * 文案由本类 {@link #DENY_HINT_KEY} 提供。
 *
 * <p>挂点走 MBD2 官方事件 {@code MachineRecipeModifyEvent.Before}（与 HtrEvents 同款，
 * 可取消配方）。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class ElectronBeamEvents {

    /** 与 SolarArrayMachine.MOON 同值：unbound:moon。 */
    public static final ResourceLocation MOON =
            ResourceLocation.fromNamespaceAndPath("unbound", "moon");
    /** GUI 提示行要显示的拒绝文案翻译键（中英在各自 lang 文件里）。 */
    public static final String DENY_HINT_KEY =
            "gui.new_horizoncore.electron_beam_melter.deny_hint";

    private ElectronBeamEvents() {
    }

    /** 本机是不是电子束熔炼炉主控。 */
    public static boolean isElectronBeam(MBDMachine machine) {
        return machine.getDefinition().id().equals(ElectronBeamMelterMachine.ID);
    }

    /** 本机当前是否处于允许运行的维度（两端都能本地求值，供 GUI 绑定用）。 */
    public static boolean isAllowed(MBDMachine machine) {
        Level level = machine.getLevel();
        return level != null && MOON.equals(level.dimension().location());
    }

    /** GUI 提示行文案：月球显示原 hint，非月球显示红色拒绝语。 */
    public static Component hintComponent(MBDMachine machine) {
        return isAllowed(machine)
                ? Component.translatable("gui.new_horizoncore.electron_beam_melter.hint")
                : Component.translatable(DENY_HINT_KEY);
    }

    @SubscribeEvent
    public static void onRecipeModify(MachineRecipeModifyEvent.Before event) {
        MBDMachine machine = event.getMachine();
        if (!isElectronBeam(machine)) {
            return;
        }
        MBDRecipe recipe = event.getRecipe();
        if (recipe == null) {
            return; // 无配方交给机器自身逻辑，不掺和
        }
        Level level = machine.getLevel();
        if (level == null || level.isClientSide) {
            return;
        }
        if (MOON.equals(level.dimension().location())) {
            return; // 月球：放行全部配方
        }
        // 非月球：取消配方 → 机器不启动（真空/低重力硬门槛）
        event.setCanceled(true);
    }
}
