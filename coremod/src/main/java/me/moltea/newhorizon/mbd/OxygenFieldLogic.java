package me.moltea.newhorizon.mbd;

import com.lowdragmc.mbd2.api.recipe.RecipeLogic;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.config.event.MachineTickEvent;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import it.unimi.dsi.fastutil.longs.LongSet;
import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.unbound.life.AirZones;
import net.minecraft.core.BlockPos;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;

/**
 * 「氧气立场发生器」运行逻辑（配套 {@link OxygenFieldMachine}）。
 *
 * <p><b>供氧</b>：配方工作中即以本机为中心生成 30×30×60 的 {@link AirZones.Room}
 * 空气区（含中心上下各 30、水平各 15），每刻 hold 续期（TTL 50t）；UNBOUND 原生
 * 呼吸/耗氧系统直接读该区，玩家眼睛在区内即免氧。停机 / 断电 / 缺氧 → 配方停 →
 * close 立即失压。</p>
 *
 * <p><b>范围粒子</b>：GUI 按钮切换持久化 NBT 开关；开且工作中时，服务端沿立场边框
 * 每 8t 发射一次性冷色粒子（END_ROD），关闭即停。粒子走原版 S2C，客户端自动可见。</p>
 *
 * <p>耗氧/耗电由 MBD2 配方系统按注册配方完成，这里不重复扣料。</p>
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID)
public final class OxygenFieldLogic {

    private static final int PARTICLE_INTERVAL = 4;
    /**
     * 粒子边框采样步长（每 N 格发一个）。2026-12-14 从 3 改为 1：
     * 原 3 格一个点时 60 格高的竖棱只有 21 个离散亮点，视觉上断断续续、
     * 看起来「范围不完整」。改成逐格连续线框，12 条棱 + 腰部一圈共 16 条线。
     */
    private static final int EDGE_STEP = 1;

    private OxygenFieldLogic() {
    }

    private static boolean isOxygenField(MBDMachine machine) {
        return machine.getDefinition().id().equals(OxygenFieldMachine.ID);
    }

    // ── GUI 按钮：范围显示开关（持久化） ──────────────────────────────
    public static boolean isShow(MBDMachine machine) {
        return machine.getCustomData().getBoolean(OxygenFieldMachine.NBT_SHOW_FIELD);
    }

    public static void toggleShow(MBDMachine machine) {
        var tag = machine.getCustomData();
        tag.putBoolean(OxygenFieldMachine.NBT_SHOW_FIELD, !tag.getBoolean(OxygenFieldMachine.NBT_SHOW_FIELD));
    }

    // ── 每刻：写空气区 + 范围粒子 ────────────────────────────────────
    @SubscribeEvent
    public static void onMachineTick(MachineTickEvent event) {
        MBDMachine machine = event.machine;
        if (!(machine instanceof MBDMachine) || !isOxygenField(machine)) {
            return;
        }
        Level level = machine.getLevel();
        if (level == null || level.isClientSide) {
            return;
        }
        ServerLevel server = (ServerLevel) level;
        BlockPos pos = machine.getPos();

        RecipeLogic logic = machine.getRecipeLogic();
        boolean working = logic != null && logic.isActive();
        if (!working) {
            AirZones.of(server).close(pos);
            return;
        }

        // 30×30×60 长方体格子集（水平 ±15，竖直 ±30）
        LongSet cells = buildFieldCells(pos);
        AirZones.of(server).hold(server, pos, new AirZones.Room(cells));

        if (isShow(machine) && server.getGameTime() % PARTICLE_INTERVAL == 0L) {
            spawnFieldParticles(server, pos);
        }
    }

    private static LongSet buildFieldCells(BlockPos pos) {
        LongSet cells = new LongOpenHashSet(OXYGEN_FIELD_CELLS_HINT);
        int hx = OxygenFieldMachine.HALF_X;
        int hz = OxygenFieldMachine.HALF_Z;
        int hy = OxygenFieldMachine.HALF_Y;
        for (int dy = -hy; dy <= hy; dy++) {
            for (int dx = -hx; dx <= hx; dx++) {
                for (int dz = -hz; dz <= hz; dz++) {
                    cells.add(BlockPos.asLong(pos.getX() + dx, pos.getY() + dy, pos.getZ() + dz));
                }
            }
        }
        return cells;
    }

    private static final int OXYGEN_FIELD_CELLS_HINT =
            (2 * OxygenFieldMachine.HALF_X + 1) *
            (2 * OxygenFieldMachine.HALF_Z + 1) *
            (2 * OxygenFieldMachine.HALF_Y + 1);

    /**
     * 沿立场边框发射冷色粒子（逐格连续），显示完整 30×30×60 长方体。
     * 2026-12-14 重写：原版只画 12 条棱且每 3 格一个点，60 格高的竖棱
     * 看起来是断续亮点、「范围不完整」。现在：
     *   · 4 条竖棱（y0..y1）+ 上下两面各 4 条横棱 = 12 条棱，逐格连续；
     *   · 补 4 条腰线（中心高度 yMid 的水平边框），侧面也能看清 30×30 截面；
     *   · 每点 2 个粒子（一高一低微偏移），END_ROD 无拖尾但更醒目。
     */
    private static void spawnFieldParticles(ServerLevel server, BlockPos pos) {
        int hx = OxygenFieldMachine.HALF_X;
        int hz = OxygenFieldMachine.HALF_Z;
        int hy = OxygenFieldMachine.HALF_Y;
        int x0 = pos.getX() - hx, x1 = pos.getX() + hx;
        int y0 = pos.getY() - hy, y1 = pos.getY() + hy;
        int yMid = pos.getY();
        int z0 = pos.getZ() - hz, z1 = pos.getZ() + hz;

        // 四条竖棱（贯穿 y0..y1）
        for (int x : new int[]{x0, x1}) {
            for (int z : new int[]{z0, z1}) {
                for (int y = y0; y <= y1; y += EDGE_STEP) {
                    emit(server, x + 0.5, y + 0.5, z + 0.5);
                }
            }
        }
        // 三个高度的水平边框：底面 y0 / 中心腰线 yMid / 顶面 y1
        for (int y : new int[]{y0, yMid, y1}) {
            for (int x = x0; x <= x1; x += EDGE_STEP) {
                emit(server, x + 0.5, y + 0.5, z0 + 0.5);
                emit(server, x + 0.5, y + 0.5, z1 + 0.5);
            }
            for (int z = z0; z <= z1; z += EDGE_STEP) {
                emit(server, x0 + 0.5, y + 0.5, z + 0.5);
                emit(server, x1 + 0.5, y + 0.5, z + 0.5);
            }
        }
    }

    private static void emit(ServerLevel server, double x, double y, double z) {
        // 2 个粒子、极小竖向偏移：让连续线更醒目，仍无速度无拖尾（冷色 END_ROD）
        server.sendParticles(ParticleTypes.END_ROD, x, y, z, 2, 0.0, 0.08, 0.0, 0.0);
    }
}
