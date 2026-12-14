package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「高级流体固化机」—— MBD2 单方块机（2026-12-11 用户定稿）。
 *
 * <p><b>定位</b>：基础流体固化机（{@code unbound:fluid_solidifier}，jar 侧 Panel 机器）
 * 的进阶版。配方与基础版<b>完全一致</b>（六条固化配方 1:1 镜像，见 server 脚本
 * {@code unbound_advanced_solidifier.js}，模具 chance=0 不消耗）。
 *
 * <p><b>外观</b>：高级机器外壳机身（{@code kubejs:block/elite_casing_*}）+
 * 基础固化机同款「观察窗」正面贴图；working 态切换到点亮窗口动画版
 * （{@code fluid_solidifier_front_on} 为逐帧动画贴图，与基础机完全同一素材）。
 *
 * <p><b>高级机器参数（对齐高级系列定稿）</b>：储电 150,000 FE / 灌电上限 5,120 FE/t
 * （基础固化机为 40,000 / 1,024）；流体仓 / 化学品仓容量与基础版一致（8,000）。
 *
 * <p><b>接口</b>：模具槽（仅 GUI）+ 物品出（六面主动外推）+ 流体入 / 化学品入
 * （六面任意角度管路输入，流体与化学品互斥，同基础固化机语义）+ 能量入（六面）。
 *
 * <p><b>GUI / JEI</b>：与基础固化机同布局语义——能量条 | 模具槽 | 流体/化学品仓 |
 * 进度箭头 | 产物槽；JEI 页 Spec(1,1,1,0,1,0)。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class AdvancedFluidSolidifierMachine {

    /** 主控（单方块整机）。 */
    public static final ResourceLocation ID = rl("advanced_fluid_solidifier");
    /** 配方类型 {@code new_horizoncore:advanced_fluid_solidifying}。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("advanced_fluid_solidifying");

    /** 高级档储电 / 灌电（对齐高级系列 150k / 5120）。 */
    public static final int FE_CAPACITY = 150_000;
    public static final int FE_MAX_IN = 5_120;

    private AdvancedFluidSolidifierMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        // baseBuilder 自带：创造页（unbound:devices）+ 方块属性（NON_Y_AXIS 等）+ 物品提示
        MBDMachineDefinition.Builder builder = AdvancedCircuitMachines.baseBuilder(
                ID, "advanced_fluid_solidifier", true,
                "tooltip.new_horizoncore.advanced_fluid_solidifier.line1",
                "tooltip.new_horizoncore.advanced_fluid_solidifier.line2",
                "tooltip.new_horizoncore.advanced_fluid_solidifier.line3",
                "tooltip.new_horizoncore.advanced_fluid_solidifier.line4");

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.advancedFluidSolidifier())
                .build();
        // 模具槽（GUI 专用，配方侧 chance=0）+ 产物出 + 流体/化学品入（任意角度）+ 能量入
        settings.addTraitDefinition(AdvancedCircuitMachines.moldSlot());
        settings.addTraitDefinition(AdvancedCircuitMachines.itemsOut(1));
        settings.addTraitDefinition(AdvancedCircuitMachines.fluidIn(1));
        settings.addTraitDefinition(AdvancedCircuitMachines.chemIn());
        settings.addTraitDefinition(AdvancedCircuitMachines.energyIn(FE_CAPACITY, FE_MAX_IN));
        builder.machineSettings(() -> settings)
                .recipeLogicSettings(AdvancedCircuitMachines.recipeLogic(RECIPE_TYPE_ID));
        event.register(builder.build());
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // JEI 页：模具进 1 + 流体进 1 + 化学品进 1 → 物品出 1（与基础固化机页同构）
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 0, 1, 0))));
    }
}
