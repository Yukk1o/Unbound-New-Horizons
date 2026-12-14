package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineTickEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.MBDMultiblockMachine;
import java.util.ArrayList;
import java.util.List;
import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.unbound.life.AirZones;
import me.moltea.unbound.life.Rooms;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 核心舱 / 走廊的维生运行逻辑（v10：改由 MBD2 配方驱动）。
 *
 * <p><b>供氧条件</b>：结构成型 且 运行配方正在工作（{@link RecipeLogic#isWorking()}）。
 * 配方消耗氧气(c:oxygen) + 流体燃料 + 电力，不消耗物品、无产物；配方跑起来即代表
 * 「氧气与燃料到位、电够」。缺任一资源 / 断电 / 未成型 → 配方停机 → 立刻断气。
 * 扣料由配方系统做，这里不再手动扣。</p>
 *
 * <p><b>密封判定</b>仍用 UNBOUND 原生 {@link Rooms#around(ServerLevel, BlockPos, int)}
 * flood-fill：气密方块与关闭的气闸门挡住，开着的门放行；sealed=true 才把 cells 写成
 * {@link AirZones#hold(ServerLevel, BlockPos, AirZones.Zone)} 空气区（TTL 50t 每刻续期），
 * 玩家眼睛被覆盖即跳过耗氧/窒息与极寒伤害。门开 → flood 漏到世界 → sealed=false →
 * 空气区不续期 → 失压。</p>
 *
 * <p>主控嵌在墙里，从主控那格 flood 会漏到舱外；故取主控 6 邻中的空气格作扫描锚点
 *（缓存上次成功的那个），逐个试出能 flood 出密封房间的锚点。Rooms 自带 40t 缓存，
 * 每 4t 强制 forget 重扫，门开后最多 0.2s 失压。</p>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class HabitatLifeSupport {

    private static final int REFRESH_INTERVAL = 4;
    private static final int ROOM_LIMIT = 20000;

    /** 每台机器上次确认可用的舱内扫描锚点。 */
    private static final java.util.Map<BlockPos, BlockPos> ANCHOR_CACHE =
            new java.util.concurrent.ConcurrentHashMap<>();

    private HabitatLifeSupport() {
    }

    private static boolean isHabitat(MBDMachine machine) {
        var id = machine.getDefinition().id();
        return id.equals(HabitatMachines.CORE_ID) || id.equals(HabitatMachines.CORRIDOR_ID);
    }

    @SubscribeEvent
    public static void onMachineTick(MachineTickEvent event) {
        if (!(event.machine instanceof MBDMultiblockMachine mm) || !isHabitat(mm)) {
            return;
        }
        Level level = mm.getLevel();
        if (level == null || level.isClientSide) {
            return;
        }
        ServerLevel server = (ServerLevel) level;
        BlockPos pos = mm.getPos();
        long time = server.getGameTime();

        // 供氧只认配方与成型：未成型 / 配方没在工作 → 立刻断气
        if (!mm.isFormedValid()) {
            ANCHOR_CACHE.remove(pos);
            AirZones.of(server).close(pos);
            return;
        }
        RecipeLogic logic = mm.getRecipeLogic();
        if (logic == null || !logic.isWorking()) {
            AirZones.of(server).close(pos);
            return;
        }

        // 主控在墙上：从 6 邻的空气格中找出那个能 flood 出密封房间的舱内锚点。
        Rooms rooms = Rooms.of(server);
        boolean refresh = (time % REFRESH_INTERVAL == 0);
        if (refresh) {
            rooms.forget(pos);
        }

        Rooms.Room room = null;
        BlockPos goodAnchor = null;
        BlockPos cached = ANCHOR_CACHE.get(pos);
        List<BlockPos> candidates = new ArrayList<>();
        if (cached != null && server.getBlockState(cached).isAir()) {
            candidates.add(cached);
        }
        for (Direction dir : Direction.values()) {
            BlockPos n = pos.relative(dir);
            if (server.getBlockState(n).isAir() && !candidates.contains(n)) {
                candidates.add(n);
            }
        }
        for (BlockPos anchor : candidates) {
            if (refresh) {
                rooms.forget(anchor);
            }
            Rooms.Room r = rooms.around(server, anchor, ROOM_LIMIT);
            if (r.sealed() && r.volume() > 0) {
                room = r;
                goodAnchor = anchor;
                break;
            }
        }
        if (room == null) {
            ANCHOR_CACHE.remove(pos);
            AirZones.of(server).close(pos);
            return;
        }
        ANCHOR_CACHE.put(pos, goodAnchor);
        AirZones.of(server).hold(server, pos, new AirZones.Room(room.cells()));
    }
}
