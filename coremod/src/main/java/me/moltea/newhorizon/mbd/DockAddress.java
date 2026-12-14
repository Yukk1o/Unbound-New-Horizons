package me.moltea.newhorizon.mbd;

import java.util.Optional;
import net.minecraft.core.BlockPos;
import net.minecraft.core.GlobalPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.level.Level;

/**
 * 船坞地址（ID）与「货运地址卡」的读写工具。
 *
 * <p><b>ID 由位置派生</b>：{@code idOf(dim, pos)} 是「维度 + 坐标」的稳定哈希，输出 6 位
 * Base32 码（字符集 {@code 23456789ABCDEFGHJKLMNPQRSTUVWXYZ}，去掉 0/O/1/I 这类易混字符）。
 * 因此：
 * <ul>
 *   <li>同一个位置的船坞永远得到同一个 ID —— 拆了重建、区块卸载重载都不变；</li>
 *   <li>不需要往方块 NBT 里存任何东西（MBD2 的自定义持久字段要走 trait，代价大）；</li>
 *   <li>看起来仍是「随机」的 6 位码，玩家感知不到是算出来的。</li>
 * </ul>
 *
 * <p><b>配对数据只存在卡里</b>：卡的两端各写一条 {@link End}（ID + 维度 + 坐标），
 * 两台船坞各持一张内容相同的配对卡，因此「双向」天然成立，机器侧零持久化。
 */
public final class DockAddress {

    /** 卡 NBT：第一端 / 第二端。 */
    public static final String TAG_E1 = "DockEnd1";
    public static final String TAG_E2 = "DockEnd2";

    /** 6 位 Base32：去掉 0 O 1 I L 之外仍保持 32 个字符，避免混淆。 */
    private static final String ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    private static final String K_ID = "Id";
    private static final String K_DIM = "Dim";
    private static final String K_POS = "Pos";

    /** 卡上的一端：ID + 维度 + 坐标。 */
    public record End(String id, ResourceKey<Level> dimension, BlockPos pos) {

        public GlobalPos globalPos() {
            return GlobalPos.of(dimension, pos);
        }

        public boolean isAt(ResourceKey<Level> dim, BlockPos blockPos) {
            return dimension.equals(dim) && pos.equals(blockPos);
        }
    }

    /** 位置派生 ID：稳定的 6 位码。 */
    public static String idOf(ResourceKey<Level> dimension, BlockPos pos) {
        long h = pos.asLong();
        h ^= (long) dimension.location().toString().hashCode() * 0x9E3779B97F4A7C15L;
        h ^= h >>> 33;
        h *= 0xFF51AFD7ED558CCDL;
        h ^= h >>> 33;
        h *= 0xC4CEB9FE1A85EC53L;
        h ^= h >>> 33;
        StringBuilder sb = new StringBuilder(6);
        for (int i = 0; i < 6; i++) {
            sb.append(ALPHABET.charAt((int) (h & 0x1F)));
            h >>>= 5;
        }
        return sb.toString();
    }

    public static End at(ResourceKey<Level> dimension, BlockPos pos) {
        return new End(idOf(dimension, pos), dimension, pos);
    }

    // ---------------- 卡读写 ----------------

    private static CompoundTag data(ItemStack card) {
        return card.getOrDefault(DataComponents.CUSTOM_DATA, CustomData.EMPTY).copyTag();
    }

    private static void writeData(ItemStack card, CompoundTag tag) {
        card.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
    }

    public static Optional<End> end1(ItemStack card) {
        return readEnd(data(card).getCompound(TAG_E1));
    }

    public static Optional<End> end2(ItemStack card) {
        return readEnd(data(card).getCompound(TAG_E2));
    }

    public static void setEnd1(ItemStack card, End end) {
        CompoundTag tag = data(card);
        tag.put(TAG_E1, writeEnd(end));
        writeData(card, tag);
    }

    public static void setEnd2(ItemStack card, End end) {
        CompoundTag tag = data(card);
        tag.put(TAG_E2, writeEnd(end));
        writeData(card, tag);
    }

    /** 清空两端（蹲下右键用）。 */
    public static void clear(ItemStack card) {
        CompoundTag tag = data(card);
        tag.remove(TAG_E1);
        tag.remove(TAG_E2);
        writeData(card, tag);
    }

    public static boolean isPaired(ItemStack card) {
        return end1(card).isPresent() && end2(card).isPresent();
    }

    /**
     * 在配对卡上找出「另一端」：卡里的哪一条不是本机，就返回哪一条。
     * 单端卡或两端都不是本机时返回 empty。
     */
    public static Optional<End> peerOf(ItemStack card, ResourceKey<Level> selfDim, BlockPos selfPos) {
        Optional<End> e1 = end1(card);
        Optional<End> e2 = end2(card);
        if (e1.isPresent() && e1.get().isAt(selfDim, selfPos)) {
            return e2;
        }
        if (e2.isPresent() && e2.get().isAt(selfDim, selfPos)) {
            return e1;
        }
        return Optional.empty();
    }

    /** 卡是否记录了本机（任意一端）。 */
    public static boolean refersTo(ItemStack card, ResourceKey<Level> selfDim, BlockPos selfPos) {
        return end1(card).map(e -> e.isAt(selfDim, selfPos)).orElse(false)
                || end2(card).map(e -> e.isAt(selfDim, selfPos)).orElse(false);
    }

    // ---------------- NBT ----------------

    private static CompoundTag writeEnd(End end) {
        CompoundTag tag = new CompoundTag();
        tag.putString(K_ID, end.id());
        tag.putString(K_DIM, end.dimension().location().toString());
        tag.putLong(K_POS, end.pos().asLong());
        return tag;
    }

    private static Optional<End> readEnd(CompoundTag tag) {
        if (tag == null || !tag.contains(K_DIM) || !tag.contains(K_POS)) {
            return Optional.empty();
        }
        ResourceLocation dim = ResourceLocation.tryParse(tag.getString(K_DIM));
        if (dim == null) {
            return Optional.empty();
        }
        ResourceKey<Level> key = ResourceKey.create(Registries.DIMENSION, dim);
        String id = tag.getString(K_ID);
        if (id.isBlank()) {
            id = idOf(key, BlockPos.of(tag.getLong(K_POS)));
        }
        return Optional.of(new End(id, key, BlockPos.of(tag.getLong(K_POS))));
    }

    private DockAddress() {
    }
}
