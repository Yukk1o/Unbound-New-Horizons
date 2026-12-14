package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 月球基地维生舱的运行配方类型（2026-12-12 用户定稿）。
 *
 * <p>两个类型共用同一套输入结构（氧气 + 流体燃料 + 电力，无物品无产物），
 * 但消耗量不同：
 * <ul>
 *   <li>{@code new_horizoncore:habitat_life} —— 核心舱：500mB 氧气 + 1000mB 燃料，
 *       1280 FE/t；</li>
 *   <li>{@code new_horizoncore:corridor_life} —— 走廊：数值取核心舱的 1/4
 *       （125mB 氧气 + 250mB 燃料，320 FE/t），duration 不变，单位时间消耗同样为 1/4。</li>
 * </ul>
 *
 * <p>燃料按 priority 择优（硝基苯 → 高十六烷值生物柴油 → 煤油 → 生物柴油）；
 * 配方数据走 KubeJS（{@code kubejs/server_scripts/unbound_habitat_life_recipes.js}）；
 * 由 MBD2 标准 RecipeLogic 驱动，JEI 自动显示配方页（Spec=2 流体进 + 1 化学品进、无物品）。</p>
 *
 * <p><b>氧气双路（2026-12-12）</b>：MEK 氧气同时注册了流体 {@code mekanism:oxygen}
 *（在 {@code c:oxygen} 流体标签内）和化学品 {@code mekanism:oxygen}（气管输送），故每种燃料
 * 各有两条配方并行、priority 相同，按玩家接的口自动择优：
 * <ul>
 *   <li>流体版：inputs.fluid = [c:oxygen, 燃料]；</li>
 *   <li>化学品版：inputs.fluid = [燃料] + inputs.mek_chemical = [mekanism:oxygen]。</li>
 * </ul>
 * 两版消耗量、时长、耗电完全一致，玩家用哪种供氧方式都能跑。</p>
 *
 * <p>流体/化学品/电力都从结构里的接口 part 读写（MBD2 会把 part 的 recipe handler
 * 汇总到主控 holder）。主控自身不放重复 trait，避免同一路被扣两次。</p>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class HabitatRecipes {

    /** 核心舱运行配方类型 id（满额消耗）。 */
    public static final ResourceLocation RECIPE_TYPE_ID = rl("habitat_life");

    /** 走廊运行配方类型 id（核心舱 1/4 消耗）。 */
    public static final ResourceLocation CORRIDOR_RECIPE_TYPE_ID = rl("corridor_life");

    // GUI 控件 id（NHUiBinding 手动绑接口罐；FluidSlot 自带 hover 剩余量与白色选中框）
    /** 两个流体进口按坐标排序：_0 = 氧气、_1 = 燃料。 */
    public static final String FLUID_SLOT_PREFIX = "ui:nh_hab_fluid_";
    /** 化学品进口罐（MV + LV 合并，接 MEK 气管氧气时显示）。 */
    public static final String CHEM_SLOT_PREFIX = "ui:nh_hab_chem_";
    public static final String ENERGY_BAR = "ui:nh_hab_energy_bar";
    public static final String ROW_STATUS = "ui:nh_hab_status";
    public static final String ROW_ENERGY = "ui:nh_hab_energy_row";
    public static final String ROW_HINT = "ui:nh_hab_hint";

    private HabitatRecipes() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // Spec(itemIn, itemOut, fluidIn, fluidOut, chemIn, chemOut)
        // 2 个流体输入罐（氧气/燃料）+ 1 个化学品输入罐（MEK 气管氧），无物品、无输出。
        // 流体版配方占前两格、化学品版占第三格；page 自带能量条与时长行。
        event.register(new MBDRecipeType(RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 2, 0, 1, 0))));
        event.register(new MBDRecipeType(CORRIDOR_RECIPE_TYPE_ID)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(0, 0, 2, 0, 1, 0))));
    }
}
