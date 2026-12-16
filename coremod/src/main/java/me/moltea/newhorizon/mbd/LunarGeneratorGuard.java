package me.moltea.newhorizon.mbd;

import net.minecraft.ChatFormatting;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 月球「常规燃料发电机」禁用的公共判定与提示工具（2026-12-12 用户定稿）。
 *
 * <p><b>规则</b>：仅在 {@code unbound:moon} 维度生效。凡被本工具类拦下的发电机，
 * 一律不推进配方、不产出电力；并<b>只给放置者</b>发一条红字提示
 * 「真空环境无法使用常规发电机！」，带冷却避免每 tick 刷屏。</p>
 *
 * <p><b>放行（绝不拦）</b>：太阳能 / 风能 / 生物能 / 裂变聚变 / 汽轮机（均为特殊或太阳能），
 * 以及我们自己 MBD2 的太阳能阵列 / 再生燃料电池 / 蒸汽一套（聚光塔·储罐·汽轮机）/ 真空燃烧器。
 * 这些机器根本不会调用本工具类，故天然不受影响。</p>
 *
 * <p><b>放置者来源</b>：第三方 BE（EU/UNBOUND/MEK）的 owner UUID 由 KubeJS
 * {@code BlockEvents.placed} 写入 NBT 键 {@link #OWNER_NBT}；EU 额外兼容其原生
 * {@code OwnerUUID}。MBD2 内燃机同样读这个键。</p>
 *
 * <p><b>兜底</b>：旧机器（放置时还没有 owner 记录）或放置者不在线时，
 * 改为提示机器附近 {@link #NEARBY_RADIUS} 格内的玩家——谁在旁边谁看得到，
 * 仍然带冷却，避免一台机器每 tick 刷屏。</p>
 */
public final class LunarGeneratorGuard {

    public static final ResourceLocation MOON =
            ResourceLocation.fromNamespaceAndPath("unbound", "moon");

    /** 存放放置者 UUID 的 NBT 键。 */
    public static final String OWNER_NBT = "NewHorizonOwner";
    /** EU 原生 owner 键（GpDrainBlockEntity.OWNER_UUID_NBT）。 */
    private static final String EU_OWNER_NBT = "OwnerUUID";

    /** 提示冷却：每名玩家 5 秒最多一条。key = UUID，value = 上次发送的 gametime。 */
    private static final Map<UUID, Long> LAST_WARN = new HashMap<>();

    private static final long COOLDOWN_TICKS = 100L;

    /** 兜底提示半径（格）：找不到放置者时提示机器附近的玩家。 */
    private static final double NEARBY_RADIUS = 12.0;

    /** 提示文本（与用户给定文案一致）。 */
    public static final Component MESSAGE = Component.literal("真空环境无法使用常规发电机！")
            .withStyle(ChatFormatting.RED);

    private LunarGeneratorGuard() {
    }

    /** 该世界是否为月球维度。 */
    public static boolean isMoon(Level level) {
        return level != null && !level.isClientSide()
                && MOON.equals(level.dimension().location());
    }

    /**
     * 给该方块的放置者发红字提示（带冷却，使用默认的「常规发电机」文案）。
     * 找不到放置者（旧机器无 owner 记录 / 放置者不在线）时，降级提示机器附近的玩家。
     *
     * @param be 发电机所在方块实体（用于取 NBT 与世界）
     */
    public static void warnOwner(BlockEntity be) {
        warnOwner(be, MESSAGE);
    }

    /**
     * 给该方块的放置者发自定义红字提示（带冷却）。
     * 供非发电机的月球禁用机器（如 IE 水泵）复用同一套定位 + 冷却逻辑，
     * 只换提示文案，避免各 Mixin 各自复制一份冷却/兜底代码。
     *
     * @param be      被拦下的方块实体（用于取 NBT 与世界）
     * @param message 要发给玩家的提示文本
     */
    public static void warnOwner(BlockEntity be, Component message) {
        if (be == null || be.getLevel() == null || be.getLevel().isClientSide()) {
            return;
        }
        Level level = be.getLevel();
        if (level.getServer() == null) {
            return;
        }
        UUID owner = readOwner(be);
        Player player = owner == null
                ? null
                : level.getServer().getPlayerList().getPlayer(owner);
        if (player != null) {
            warnPlayer(player, owner, level.getGameTime(), message);
            return;
        }
        // 兜底：旧机器没有 owner 记录，或放置者当前不在线 → 提示附近的玩家
        warnNearby(be, level, message);
    }

    /** 提示机器附近半径内的玩家，冷却按各自 UUID 计，避免一台机器每 tick 刷屏。 */
    private static void warnNearby(BlockEntity be, Level level, Component message) {
        BlockPos pos = be.getBlockPos();
        double r2 = NEARBY_RADIUS * NEARBY_RADIUS;
        long now = level.getGameTime();
        for (Player p : level.getServer().getPlayerList().getPlayers()) {
            if (p.level() != level) {
                continue;
            }
            if (p.distanceToSqr(pos.getX(), pos.getY(), pos.getZ()) > r2) {
                continue;
            }
            warnPlayer(p, p.getUUID(), now, message);
        }
    }

    /** 单名玩家发送 + 冷却，冷却 key 用玩家 UUID（新放置与兜底路径共用）。 */
    private static void warnPlayer(Player player, UUID key, long now, Component message) {
        Long last = LAST_WARN.get(key);
        if (last != null && now - last < COOLDOWN_TICKS) {
            return;
        }
        LAST_WARN.put(key, now);
        player.sendSystemMessage(message);
    }

    /** 兼容旧调用：默认文案。 */
    private static void warnNearby(BlockEntity be, Level level) {
        warnNearby(be, level, MESSAGE);
    }

    /** 兼容旧调用：默认文案。 */
    private static void warnPlayer(Player player, UUID key, long now) {
        warnPlayer(player, key, now, MESSAGE);
    }

    /** 从 NBT 读放置者：优先我们写入的键，其次 EU 原生键。 */
    private static UUID readOwner(BlockEntity be) {
        var tag = be.getPersistentData();
        if (tag.hasUUID(OWNER_NBT)) {
            return tag.getUUID(OWNER_NBT);
        }
        if (tag.hasUUID(EU_OWNER_NBT)) {
            return tag.getUUID(EU_OWNER_NBT);
        }
        return null;
    }

    /** 供 KubeJS 放置事件写入 owner 的便捷方法（避免脚本反射 NBT API）。 */
    public static void writeOwner(BlockEntity be, UUID owner) {
        if (be == null || owner == null) {
            return;
        }
        be.getPersistentData().putUUID(OWNER_NBT, owner);
        be.setChanged();
    }

    /** 便于 Mixin 判断某方块实体类型是否属于被禁的第三方发电机。 */
    public static boolean isOneOf(BlockEntity be, BlockEntityType<?>... types) {
        if (be == null) {
            return false;
        }
        for (BlockEntityType<?> t : types) {
            if (t != null && t == be.getType()) {
                return true;
            }
        }
        return false;
    }

    /** 便于 Mixin 按坐标清理冷却缓存（方块被挖掉时）。 */
    public static void forget(BlockPos pos) {
        // 冷却按玩家 UUID 记录，方块移除无需特殊处理；保留空实现供扩展。
    }
}
