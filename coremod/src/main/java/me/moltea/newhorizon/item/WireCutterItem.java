package me.moltea.newhorizon.item;

import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.PickaxeItem;
import net.minecraft.world.item.Tier;

/**
 * 剪线钳（2026-12-13）：真·镐类工具，但只用来剪电线、不能挖方块
 * （挖掘拦截由 {@link CutterTier} 的 Tool 组件实现，见该类注释）。
 *
 * <p><b>为什么单独建类</b>：要让剪线钳能像 IE 剪线钳那样，作为「工具材料」参与
 * IE 那批合成配方（铜线/钢线/剥线/模具蓝图等，ingredient 已由 KubeJS 改成
 * tag {@code immersiveengineering:tools/wirecutters}），且合成时<b>扣 1 点耐久、
 * 工具本身不被消耗</b>。原版 {@link PickaxeItem} 没有 crafting remaining 行为，
 * 直接进配方会被吃掉，故覆写 NeoForge 的
 * {@code hasCraftingRemainingItem(stack)} / {@code getCraftingRemainingItem(stack)}。
 *
 * <p>扣耐久实现与 IE 的 damageCopy 语义一致：复制一份、damageValue +1，
 * 达到上限则工具损坏（返回空），否则返回扣过耐久的副本继续留在合成格。
 */
public class WireCutterItem extends PickaxeItem {

    public WireCutterItem(Tier tier, Properties props) {
        super(tier, props);
    }

    @Override
    public boolean hasCraftingRemainingItem(ItemStack stack) {
        return true;
    }

    @Override
    public ItemStack getCraftingRemainingItem(ItemStack stack) {
        if (!stack.isDamageableItem()) {
            return stack.copy();
        }
        int next = stack.getDamageValue() + 1;
        if (next >= stack.getMaxDamage()) {
            return ItemStack.EMPTY; // 耐久耗尽，工具损坏
        }
        ItemStack copy = stack.copy();
        copy.setDamageValue(next);
        return copy;
    }
}
