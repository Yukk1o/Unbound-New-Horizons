package me.moltea.newhorizon.item;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.Level;

/**
 * 船坞「维度卡」注册表（2026-12-07 用户定稿：按维度族合并，共 9 张）。
 *
 * <p><b>规则</b>（同步写进主控 Jade TIPS，改这里要同步提示文案）：
 * <ul>
 *   <li>两台船坞<b>同一维度</b>：直接传，不需要任何卡；</li>
 *   <li>两台船坞<b>不同维度</b>：
 *     <ul>
 *       <li>{@link #FREE} 里的「太空 / 星球」维度<b>免卡</b>（unbound 的 18 个带轨道时间线的
 *           星球 + solar_system / interstellar / thalassia_system）；</li>
 *       <li>其余维度按<b>族</b>归属到一张卡（地渊 / 裂隙间域 / 虫巢 / 锻炉 / 菌络 / 异界 /
 *           人造 / 下界 / 末地），每台主控都要插<b>本端所在维度所属族</b>的卡；</li>
 *       <li>两端都在需要卡的族里 → 两台主控各插自己那张，一槽一张正好；</li>
 *       <li>清单外的维度（没归族的模组维度）无法跨维传输。</li>
 *     </ul>
 *   </li>
 * </ul>
 *
 * <p>免卡清单来源：unbound 内层包 {@code data/unbound/timeline/*.json}（18 个有轨道时间线的天体）
 * + 三个太空维度。改维度/改族只改 {@link #FREE} 与 {@link #CARDS} 两处。
 */
public final class DockDimensionCards {

    /**
     * 一张维度卡：注册名后缀、中英文名、卡面主色（0xRRGGBB）、卡面图案编号、覆盖的维度 ID。
     *
     * @param glyph 卡面屏幕图案编号（0 火 / 1 眼 / 2 下坠 / 3 裂纹 / 4 晶体 / 5 波纹 / 6 齿轮 /
     *              7 圆环 / 8 尖塔），仅贴图生成脚本使用
     */
    public record Entry(String suffix, String zh, String en, int color, int glyph, List<String> dimensions) {
    }

    /** 免卡维度：unbound 的 18 个星球 + 3 个太空维度。 */
    public static final Set<String> FREE = Set.of(
            // ---- 太空 ----
            "unbound:solar_system", "unbound:interstellar", "unbound:thalassia_system",
            // ---- 星球 / 卫星（有轨道时间线）----
            "unbound:mercury", "unbound:venus", "unbound:moon", "unbound:mars", "unbound:ceres",
            "unbound:jupiter", "unbound:io", "unbound:europa", "unbound:enceladus", "unbound:saturn",
            "unbound:titan", "unbound:miranda", "unbound:uranus", "unbound:neptune", "unbound:triton",
            "unbound:pluto", "unbound:charon", "unbound:thalassia");

    /** 9 张维度卡（按族合并；同族一张卡管全族维度）。 */
    public static final List<Entry> CARDS = List.of(
            new Entry("nether", "下界维度卡", "Nether Dimension Card", 0xB3402A, 0,
                    List.of("minecraft:the_nether")),
            new Entry("end", "末地维度卡", "End Dimension Card", 0x8E7CC3, 1,
                    List.of("minecraft:the_end")),
            // 地渊族：地渊本体 + 深地 / 下织 / 垂泪 + excessive_utilities 的深层地渊
            new Entry("depths", "地渊维度卡", "Depths Dimension Card", 0xC4482C, 2,
                    List.of("unbound:depths", "unbound:underdeep", "unbound:underweave",
                            "unbound:lament", "excessive_utilities:the_depths")),
            // 裂隙族：裂隙间域 + 吐息 / 虹膜 / 晶面（裂隙撕下的碎片维度）
            new Entry("interrift", "裂隙间域维度卡", "Interrift Dimension Card", 0x3FB08A, 3,
                    List.of("unbound:interrift", "unbound:breath", "unbound:eye", "unbound:facet")),
            new Entry("hive", "虫巢维度卡", "Hive Dimension Card", 0xBFA84C, 8,
                    List.of("unbound:hive")),
            new Entry("forge", "锻炉维度卡", "Forge Dimension Card", 0xD9803C, 6,
                    List.of("unbound:forge")),
            new Entry("mycelium", "菌络维度卡", "Mycelium Dimension Card", 0x8C88C8, 5,
                    List.of("unbound:mycelium")),
            // 异界族：其余 unbound 特殊维度（灰烬 / 低日 / 俯瞰 / 漫游者 / 货船甲板 / 登舰）
            new Entry("wilds", "异界维度卡", "Wilds Dimension Card", 0x8494A8, 7,
                    List.of("unbound:ash", "unbound:low_sun", "unbound:overlook",
                            "unbound:wanderer", "unbound:freighter_decks", "unbound:aboard")),
            // 人造族：excessive_utilities 的量子采石场三兄弟 + 末千年
            new Entry("synthetic", "人造维度卡", "Synthetic Dimension Card", 0x5FB4C4, 6,
                    List.of("excessive_utilities:quantum_quarry",
                            "excessive_utilities:quantum_quarry_end",
                            "excessive_utilities:quantum_quarry_nether",
                            "excessive_utilities:the_last_millennium")));

    /** 维度 ID → 已注册的卡物品。 */
    private static final Map<String, Supplier<? extends Item>> BY_DIMENSION = new HashMap<>();

    /** 所有归了族的维度 ID（调试 / 校验用）。 */
    private static final Set<String> COVERED = new LinkedHashSet<>();

    static {
        for (Entry e : CARDS) {
            COVERED.addAll(e.dimensions());
        }
    }

    /** 由 {@code ModDrones} 注册时调用，把「维度 → 卡物品」挂上（同族多维度指向同一张）。 */
    public static void bind(Entry entry, Supplier<? extends Item> item) {
        for (String dim : entry.dimensions()) {
            BY_DIMENSION.put(dim, item);
        }
    }

    private static String id(ResourceKey<Level> dimension) {
        return dimension.location().toString();
    }

    /** 该维度是否免卡（太空 / 星球）。 */
    public static boolean isFree(ResourceKey<Level> dimension) {
        return FREE.contains(id(dimension));
    }

    /** 该维度所属族的卡物品；免卡维度或未归族的维度返回 {@code null}。 */
    public static Item cardFor(ResourceKey<Level> dimension) {
        Supplier<? extends Item> s = BY_DIMENSION.get(id(dimension));
        return s == null ? null : s.get();
    }

    /** 是否给这个维度出了卡（同族共用）。 */
    public static boolean hasCard(ResourceKey<Level> dimension) {
        return BY_DIMENSION.containsKey(id(dimension));
    }

    /** 这个物品是否是「该维度所属族」的维度卡。 */
    public static boolean isCardFor(Item item, ResourceKey<Level> dimension) {
        Item expect = cardFor(dimension);
        return expect != null && item == expect;
    }

    /** 一张卡覆盖的维度数（TIPS 用）。 */
    public static int coverageOf(Entry entry) {
        return entry.dimensions().size();
    }

    /** 所有归族维度（调试用）。 */
    public static List<String> coveredDimensions() {
        return new ArrayList<>(COVERED);
    }

    private DockDimensionCards() {
    }
}
