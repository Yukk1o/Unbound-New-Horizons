package me.moltea.newhorizon.item;

import java.util.List;
import net.minecraft.ChatFormatting;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;

/**
 * 船坞「维度卡」：跨维度运输的准入凭证（2026-12-07 用户定稿）。
 *
 * <p><b>一张卡管一族维度</b>（地渊 / 裂隙间域 / 虫巢 / 锻炉 / 菌络 / 异界 / 人造 / 下界 / 末地），
 * 插在<b>主控</b>的维度卡槽里。规则见 {@link DockDimensionCards}：
 * 两端不同维度时，哪一端处在「非太空/星球」维度，哪一端就要出示<b>本端维度所属族</b>的卡；
 * 太空 / 星球维度免卡。
 */
public class DockDimensionCardItem extends Item {

    private final DockDimensionCards.Entry entry;

    public DockDimensionCardItem(Properties properties, DockDimensionCards.Entry entry) {
        super(properties);
        this.entry = entry;
    }

    public DockDimensionCards.Entry entry() {
        return entry;
    }

    /** 这张卡覆盖的维度 ID（同族多个）。 */
    public List<String> dimensions() {
        return entry.dimensions();
    }

    @Override
    public void appendHoverText(ItemStack stack, TooltipContext context, List<Component> tooltip, TooltipFlag flag) {
        tooltip.add(Component.translatable("tooltip.unbound.dim_card.desc").withStyle(ChatFormatting.GRAY));
        tooltip.add(Component.translatable("tooltip.unbound.dim_card.covers", entry.dimensions().size())
                .withStyle(ChatFormatting.DARK_AQUA));
        for (String dim : entry.dimensions()) {
            tooltip.add(Component.literal("  · " + shortName(dim)).withStyle(ChatFormatting.DARK_GRAY));
        }
        tooltip.add(Component.translatable("tooltip.unbound.dim_card.slot").withStyle(ChatFormatting.DARK_GRAY));
    }

    private static String shortName(String dimensionId) {
        return dimensionId.startsWith("unbound:") ? dimensionId.substring("unbound:".length()) : dimensionId;
    }
}
