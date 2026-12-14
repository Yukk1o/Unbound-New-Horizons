package me.moltea.newhorizon.compat;

import java.util.List;

import mezz.jei.api.IModPlugin;
import mezz.jei.api.JeiPlugin;
import mezz.jei.api.gui.builder.IRecipeLayoutBuilder;
import mezz.jei.api.gui.drawable.IDrawable;
import mezz.jei.api.gui.ingredient.IRecipeSlotsView;
import mezz.jei.api.helpers.IJeiHelpers;
import mezz.jei.api.recipe.IFocusGroup;
import mezz.jei.api.recipe.RecipeType;
import mezz.jei.api.recipe.RecipeIngredientRole;
import mekanism.api.MekanismAPI;
import mekanism.api.chemical.Chemical;
import mekanism.api.chemical.ChemicalStack;
import mekanism.client.recipe_viewer.jei.ChemicalStackRenderer;
import mekanism.client.recipe_viewer.jei.MekanismJEI;
import mezz.jei.api.recipe.category.IRecipeCategory;
import mezz.jei.api.registration.IRecipeCatalystRegistration;
import mezz.jei.api.registration.IRecipeCategoryRegistration;
import mezz.jei.api.registration.IRecipeRegistration;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.material.Fluids;

/**
 * 硬编码配方机器的 JEI 分类（2026-12-10 二轮）。
 *
 * <p>水冰熔水器 / 电极成型机的工艺写在方块实体里（不是 datapack 配方），
 * MBD2 不会替它们生成 JEI 页 —— 于是玩家在 JEI 里只看到「有这台机器、没有任何配方」。
 * 本插件把两条固定工艺显式画出来，并挂上机器作为催化剂。
 *
 * <p>数值必须与方块实体常量同步，改那边记得改这里：
 * <ul>
 *   <li>{@code IceMelterBlockEntity}：100t / 512 FE·t，出水量 1000 / 1500 / 2000mB</li>
 *   <li>{@code ElectrodePressBlockEntity}：200t / 1024 FE·t，8 焦炭粉 + 500mB 杂酚油 → 1 锭</li>
 * </ul>
 */
@JeiPlugin
public final class NHHardcodedJeiPlugin implements IModPlugin {

    private static final ResourceLocation UID =
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "hardcoded_machines");
    private static final ResourceLocation PANEL =
            ResourceLocation.fromNamespaceAndPath("unbound", "textures/gui/jei_assembler_panel.png");

    /** 水冰熔水。 */
    public static final RecipeType<IceMelt> ICE_MELTING = new RecipeType<>(
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "ice_melting"), IceMelt.class);
    /** 电极成型。 */
    public static final RecipeType<ElectrodePress> ELECTRODE_PRESS = new RecipeType<>(
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "electrode_pressing"), ElectrodePress.class);

    /** 水冰 → 水。 */
    public record IceMelt(ItemStack input, int water, int ticks, int fePerTick) {
    }

    /** 再生燃料电池发电子（trait 驱动，本无配方表，这里只为 JEI 展示）。 */
    public static final RecipeType<FuelCell> FUEL_CELL = new RecipeType<>(
            ResourceLocation.fromNamespaceAndPath("new_horizoncore", "fuel_cell"), FuelCell.class);

    /** 焦炭粉 + 杂酚油 → 高定向热解石墨锭。 */
    public record ElectrodePress(ItemStack powder, int powderCount, int creosote, ItemStack output,
                                 int ticks, int fePerTick) {
    }

    /** 2 H₂ + O₂ → 2 H₂O + 829 FE，每 tick 最多 2 组 = 1658 FE/t（用户定稿）。 */
    public record FuelCell(int h2, int o2, int water, int fePerUnit, int unitsPerTick) {
    }

    @Override
    public ResourceLocation getPluginUid() {
        return UID;
    }

    @Override
    public void registerCategories(IRecipeCategoryRegistration registration) {
        IJeiHelpers helpers = registration.getJeiHelpers();
        registration.addRecipeCategories(
                new IceMeltCategory(helpers),
                new PressCategory(helpers),
                new FuelCellCategory(helpers));
    }

    @Override
    public void registerRecipes(IRecipeRegistration registration) {
        registration.addRecipes(ICE_MELTING, List.of(
                new IceMelt(stack("kubejs:water_ice"), 1000, 100, 512),
                new IceMelt(stack("kubejs:mid_water_ice"), 1500, 100, 512),
                new IceMelt(stack("kubejs:deep_water_ice"), 2000, 100, 512)));

        registration.addRecipes(ELECTRODE_PRESS, List.of(
                new ElectrodePress(stack("kubejs:dust_dense_coking_coal"), 8, 500,
                        new ItemStack(BuiltInRegistries.ITEM.get(
                                ResourceLocation.parse("kubejs:graphite_electrode")), 2), 200, 1024)));

        registration.addRecipes(FUEL_CELL, List.of(
                new FuelCell(2, 1, 2, 829, 2)));
    }

    @Override
    public void registerRecipeCatalysts(IRecipeCatalystRegistration registration) {
        registration.addRecipeCatalyst(stack("new_horizoncore:ice_melter"), ICE_MELTING);
        registration.addRecipeCatalyst(stack("new_horizoncore:electrode_press"), ELECTRODE_PRESS);
        registration.addRecipeCatalyst(stack("new_horizoncore:regen_fuel_cell"), FUEL_CELL);
    }

    // ---------------- 分类 ----------------

    private abstract static class Base<T> implements IRecipeCategory<T> {
        private final RecipeType<T> type;
        private final Component title;
        private final IDrawable background;
        private final IDrawable icon;
        private final IDrawable arrow;
        private final IDrawable arrowFull;

        Base(IJeiHelpers helpers, RecipeType<T> type, String titleKey, String iconId) {
            this.type = type;
            this.title = Component.translatable(titleKey);
            this.background = helpers.getGuiHelper().createDrawable(PANEL, 0, 0, 176, 92);
            this.icon = helpers.getGuiHelper().createDrawableItemStack(stack(iconId));
            this.arrow = helpers.getGuiHelper().getRecipeArrow();
            this.arrowFull = helpers.getGuiHelper().getRecipeArrowFilled();
        }

        @Override
        public RecipeType<T> getRecipeType() {
            return type;
        }

        @Override
        public Component getTitle() {
            return title;
        }

        @Override
        public IDrawable getBackground() {
            return background;
        }

        @Override
        public IDrawable getIcon() {
            return icon;
        }

        @Override
        public int getWidth() {
            return 176;
        }

        @Override
        public int getHeight() {
            return 92;
        }

        /** 输出箭头（灰底 + 白箭头，与机器面板同一套）。 */
        void drawArrow(GuiGraphics graphics, int x, int y) {
            arrow.draw(graphics, x, y);
            arrowFull.draw(graphics, x, y);
        }

        /** 右下角两行小字：持续时间 / 每 tick 耗电。 */
        void drawStats(GuiGraphics graphics, int ticks, int fePerTick) {
            var font = Minecraft.getInstance().font;
            String t = "持续时间：" + ticks + "t";
            String e = fePerTick + " FE/t";
            graphics.drawString(font, Component.literal(t), 10, 68, 0xFF404040, false);
            graphics.drawString(font, Component.literal(e), 10, 79, 0xFF404040, false);
        }
    }

    private static final class IceMeltCategory extends Base<IceMelt> {
        IceMeltCategory(IJeiHelpers helpers) {
            super(helpers, ICE_MELTING, "jei.new_horizoncore.ice_melting", "new_horizoncore:ice_melter");
        }

        @Override
        public void setRecipe(IRecipeLayoutBuilder builder, IceMelt recipe, IFocusGroup focuses) {
            builder.addInputSlot(18, 18).addItemStack(recipe.input());
            builder.addOutputSlot(112, 10).setFluidRenderer(8000, false, 18, 54)
                    .addFluidStack(Fluids.WATER, recipe.water());
        }

        @Override
        public void draw(IceMelt recipe, IRecipeSlotsView slots, GuiGraphics graphics,
                         double mouseX, double mouseY) {
            drawArrow(graphics, 74, 26);
            drawStats(graphics, recipe.ticks(), recipe.fePerTick());
        }
    }

    private static final class PressCategory extends Base<ElectrodePress> {
        PressCategory(IJeiHelpers helpers) {
            super(helpers, ELECTRODE_PRESS, "jei.new_horizoncore.electrode_pressing", "new_horizoncore:electrode_press");
        }

        @Override
        public void setRecipe(IRecipeLayoutBuilder builder, ElectrodePress recipe, IFocusGroup focuses) {
            builder.addInputSlot(16, 30).addItemStack(recipe.powder().copyWithCount(recipe.powderCount()));
            builder.addInputSlot(40, 10).setFluidRenderer(8000, false, 18, 54)
                    .addFluidStack(fluid("immersiveengineering:creosote"), recipe.creosote());
            // 模具（杆模具）不消耗，只是成型腔
            builder.addInputSlot(16, 62).addItemStack(stack("immersiveengineering:mold_rod"));
            builder.addOutputSlot(112, 30).addItemStack(recipe.output());
        }

        @Override
        public void draw(ElectrodePress recipe, IRecipeSlotsView slots, GuiGraphics graphics,
                         double mouseX, double mouseY) {
            drawArrow(graphics, 74, 26);
            drawStats(graphics, recipe.ticks(), recipe.fePerTick());
            graphics.drawString(Minecraft.getInstance().font,
                    Component.translatable("jei.new_horizoncore.mold_not_consumed"), 62, 66, 0xFF606060, false);
        }
    }

    /**
     * 再生燃料电池：2 化学品 + 水输出。
     *
     * <p>氢 / 氧是 Mek 化学品（没有物品形态），所以用 {@code MekanismJEI.TYPE_CHEMICAL}
     * 的槽位 + {@code ChemicalStackRenderer} 渲染，和其它机器一样用格子看，不写纯文字。
     */
    /**
     * 再生燃料电池：2 化学品 + 水输出。
     *
     * <p>氢 / 氧是 Mek 化学品（没有物品形态），所以用 {@code MekanismJEI.TYPE_CHEMICAL}
     * 的槽位 + {@code ChemicalStackRenderer} 渲染，和其它机器一样用格子看，不写纯文字。
     */
    private static final class FuelCellCategory extends Base<FuelCell> {
        FuelCellCategory(IJeiHelpers helpers) {
            super(helpers, FUEL_CELL, "jei.new_horizoncore.fuel_cell", "new_horizoncore:regen_fuel_cell");
        }

        @Override
        public void setRecipe(IRecipeLayoutBuilder builder, FuelCell recipe, IFocusGroup focuses) {
            builder.addSlot(RecipeIngredientRole.INPUT, 16, 8)
                    .setCustomRenderer(MekanismJEI.TYPE_CHEMICAL, new ChemicalStackRenderer(1000, 16, 16))
                    .addIngredient(MekanismJEI.TYPE_CHEMICAL, chem("mekanism:hydrogen", recipe.h2()));
            builder.addSlot(RecipeIngredientRole.INPUT, 16, 38)
                    .setCustomRenderer(MekanismJEI.TYPE_CHEMICAL, new ChemicalStackRenderer(1000, 16, 16))
                    .addIngredient(MekanismJEI.TYPE_CHEMICAL, chem("mekanism:oxygen", recipe.o2()));
            builder.addOutputSlot(84, 8).setFluidRenderer(8000, false, 18, 54)
                    .addFluidStack(Fluids.WATER, recipe.water());
        }

        @Override
        public void draw(FuelCell recipe, IRecipeSlotsView slots, GuiGraphics graphics,
                         double mouseX, double mouseY) {
            drawArrow(graphics, 46, 26);
            var font = Minecraft.getInstance().font;
            graphics.drawString(font, Component.literal("氢"), 38, 12, 0xFF204060, false);
            graphics.drawString(font, Component.literal("氧"), 38, 42, 0xFF204060, false);
            graphics.drawString(font, Component.literal(recipe.fePerUnit() + " FE"), 112, 22, 0xFF6B3A1E, false);
            graphics.drawString(font, Component.literal(
                    "每 tick 最多 " + recipe.unitsPerTick() + " 组 = "
                            + (recipe.fePerUnit() * recipe.unitsPerTick()) + " FE/t"), 10, 68, 0xFF404040, false);
            graphics.drawString(font, Component.literal(
                    "缺任一气体即待机，不耗气也不产水"), 10, 79, 0xFF606060, false);
        }
    }

    /** 取 Mek 化学品栈（注册表可能还没就绪，失败就返回空栈）。 */
    private static ChemicalStack chem(String id, long amount) {
        var holder = MekanismAPI.CHEMICAL_REGISTRY.getHolder(ResourceLocation.parse(id));
        if (holder.isEmpty()) {
            return ChemicalStack.EMPTY;
        }
        return new ChemicalStack(holder.get(), amount);
    }

    // ---------------- 小工具 ----------------

    private static ItemStack stack(String id) {
        return new ItemStack(BuiltInRegistries.ITEM.get(ResourceLocation.parse(id)));
    }

    private static net.minecraft.world.level.material.Fluid fluid(String id) {
        return BuiltInRegistries.FLUID.get(ResourceLocation.parse(id));
    }
}
