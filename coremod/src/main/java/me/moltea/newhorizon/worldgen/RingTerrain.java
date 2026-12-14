package me.moltea.newhorizon.worldgen;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import com.mojang.serialization.codecs.RecordCodecBuilder;

import net.minecraft.util.KeyDispatchDataCodec;
import net.minecraft.world.level.levelgen.DensityFunction;

/**
 * 巨坑带的「挖坑项」（返回 ≤0 的加法偏移，单位：格）。
 *
 * <p>底理由 {@link BasinCap} 先压到绝对高度 y≈40，这里再往下挖，最深到 y≈6（被地板削到 10）：
 * <ul>
 *   <li>五层陨石坑按「格点 + 泊松式抖动」铺满全带，格点越小越密：
 *       直径 400~920 / 190~480 / 90~230 / 40~104 / 18~48，层间<b>累加</b>，
 *       所以大坑里套中坑、中坑里套小坑，叠出真正的密集麻坑地貌。</li>
 *   <li>四组不同尺度的「地裂网」：沿噪声零等值线挖窄沟（宽 6~14 格，深 4~16），
 *       多组叠成网状裂隙，横穿坑壁与平台。</li>
 * </ul>
 *
 * <p>深度用<b>软膝饱和</b>收敛：≤26 格线性累加，超过部分按指数逼近 34 格上限，
 * 于是单坑就能挖到 y≈10，多坑重叠也不会击穿地板。{@code final_density} 的
 * y=10 地板兜底，基岩顶 y=5，始终留 ≥5 格实心岩层（与"基岩往上 5 格"一致）。
 *
 * <p>冰陷带这里返回 0 —— 冰陷带的地形由 {@link IceMask} × 远场落差公式负责。
 */
public final class RingTerrain implements DensityFunction.SimpleFunction {

    public static final MapCodec<RingTerrain> DATA_CODEC = RecordCodecBuilder.mapCodec(inst -> inst.group(
            Codec.INT.fieldOf("period").orElse(10000).forGetter(RingTerrain::period),
            Codec.INT.fieldOf("ice_end").orElse(7000).forGetter(RingTerrain::iceEnd),
            Codec.INT.fieldOf("rise_at").orElse(9200).forGetter(RingTerrain::riseAt),
            Codec.INT.fieldOf("seed").orElse(0).forGetter(RingTerrain::seed)
    ).apply(inst, RingTerrain::new));

    private static final KeyDispatchDataCodec<RingTerrain> KEY_CODEC = KeyDispatchDataCodec.of(DATA_CODEC);

    /** 软膝起点：这个深度以内线性累加，保持单个大坑的形状不被压扁。 */
    private static final double KNEE = 26.0;
    /** 绝对最深：再多的坑叠在一起也只挖到这里。 */
    private static final double MAX_DIG = 34.0;

    private final int period;
    private final int iceEnd;
    private final int riseAt;
    private final int seed;

    public RingTerrain(int period, int iceEnd, int riseAt, int seed) {
        if (period < 2000 || iceEnd <= 0 || iceEnd >= riseAt || riseAt >= period) {
            throw new IllegalArgumentException("必须满足 0 < ice_end < rise_at < period");
        }
        this.period = period;
        this.iceEnd = iceEnd;
        this.riseAt = riseAt;
        this.seed = seed;
    }

    public int period() {
        return period;
    }

    public int iceEnd() {
        return iceEnd;
    }

    public int riseAt() {
        return riseAt;
    }

    public int seed() {
        return seed;
    }

    @Override
    public double compute(FunctionContext ctx) {
        int bx = ctx.blockX();
        int bz = ctx.blockZ();
        double r = Math.sqrt((double) bx * bx + (double) bz * bz);
        double phase = r - Math.floor(r / period) * period;
        if (phase >= period * 0.99) {
            return 0.0;
        }
        double p2 = phase + wobble(bx, bz, 29) * 220.0;
        if (p2 < iceEnd) {
            return 0.0;                                   // 冰陷带：不挖坑
        }
        double wIn = smooth((p2 - iceEnd) / 600.0);           // 进带渐强
        double wOut = 1.0 - smooth((phase - riseAt) / 700.0); // 回升段渐出
        double w = wIn * wOut;
        if (w <= 1.0e-4) {
            return 0.0;
        }

        double c = 0.0;
        c += crater(bx, bz, 900, 0.95, 200.0, 460.0, 34.0, 16.0, seed + 211);  // 超巨坑
        c += crater(bx, bz, 430, 0.94, 95.0, 240.0, 26.0, 12.0, seed + 223);   // 大坑
        c += crater(bx, bz, 200, 0.92, 45.0, 115.0, 18.0, 8.0, seed + 227);    // 中坑
        c += crater(bx, bz, 95, 0.88, 20.0, 52.0, 11.0, 4.0, seed + 229);      // 小坑
        c += crater(bx, bz, 44, 0.78, 9.0, 24.0, 6.0, 2.0, seed + 233);        // 微坑
        c += rifts(bx, bz, seed + 311);                                        // 地裂网

        if (c <= 0.0) {
            return 0.0;
        }
        return -w * softSat(c);
    }

    /** 软膝饱和：KNEE 以内原样，超出部分指数逼近 MAX_DIG。 */
    private static double softSat(double c) {
        if (c <= KNEE) {
            return c;
        }
        double over = c - KNEE;
        double room = MAX_DIG - KNEE;
        return KNEE + room * (1.0 - Math.exp(-over / room));
    }

    /**
     * 一层陨石坑。同一层里重叠的坑取最深那个，不同层之间由调用方累加。
     *
     * @param cell  格点尺寸（决定坑的数量密度与最大直径）
     * @param freq  每格出坑概率
     * @param rMin  坑半径下限
     * @param rMax  坑半径上限
     * @param depth 坑深
     * @param rim   坑缘抬高
     */
    private double crater(int bx, int bz, int cell, double freq,
                          double rMin, double rMax, double depth, double rim, int salt) {
        int gx = Math.floorDiv(bx, cell);
        int gz = Math.floorDiv(bz, cell);
        double best = 0.0;
        for (int dx = -1; dx <= 1; dx++) {
            for (int dz = -1; dz <= 1; dz++) {
                long h = mix(gx + dx, gz + dz, salt);
                if (((h >>> 43) & 0x1FFFF) / 131072.0 > freq) {
                    continue;
                }
                double ox = ((h >>> 5) & 0xFF) / 255.0;
                double oz = ((h >>> 13) & 0xFF) / 255.0;
                double rad = rMin + (rMax - rMin) * (((h >>> 21) & 0xFF) / 255.0);
                double px = (gx + dx + 0.10 + 0.80 * ox) * cell;
                double pz = (gz + dz + 0.10 + 0.80 * oz) * cell;
                double ddx = bx - px;
                double ddz = bz - pz;
                double d = Math.sqrt(ddx * ddx + ddz * ddz) / rad;
                double v;
                if (d < 1.0) {
                    double t = 1.0 - d * d;
                    v = depth * t * t * Math.sqrt(t);          // 碗形：中心最深
                } else if (d < 1.30) {
                    double t = (d - 1.0) / 0.30;
                    v = -rim * (1.0 - t) * (1.0 - t);          // 坑缘隆起
                } else {
                    continue;
                }
                if (v > best) {
                    best = v;
                }
            }
        }
        return best;
    }

    /**
     * 地裂网：把噪声的零等值线当作裂缝脊，|n| 小于半宽的地方往下挖。
     * 四组频率叠加，得到粗细不一的网状裂隙（不是直沟）。
     */
    private double rifts(int bx, int bz, int salt) {
        double total = 0.0;
        for (int k = 0; k < 4; k++) {
            double scale = 1.0 / (170.0 + k * 120.0);
            double n = vnoise(bx * scale, bz * scale, salt + k * 37);
            double halfW = 0.055 - k * 0.010;   // 0.055 / 0.045 / 0.035 / 0.025
            double dep = 16.0 - k * 4.0;        // 16 / 12 / 8 / 4
            double a = Math.abs(n);
            if (a < halfW) {
                double q = 1.0 - a / halfW;
                total += q * q * dep;
            }
        }
        return total;
    }

    /** 双线性值噪声，返回 -1~1。 */
    private static double vnoise(double x, double z, int salt) {
        int x0 = (int) Math.floor(x);
        int z0 = (int) Math.floor(z);
        double fx = x - x0;
        double fz = z - z0;
        double u = fx * fx * (3.0 - 2.0 * fx);
        double v = fz * fz * (3.0 - 2.0 * fz);
        double a = hv(x0, z0, salt);
        double b = hv(x0 + 1, z0, salt);
        double c = hv(x0, z0 + 1, salt);
        double d = hv(x0 + 1, z0 + 1, salt);
        double ab = a + (b - a) * u;
        double cd = c + (d - c) * u;
        return (ab + (cd - ab) * v) * 2.0 - 1.0;
    }

    private static double hv(int x, int z, int salt) {
        long v = x * 0x9E3779B97F4A7C15L ^ z * 0xC2B2AE3D27D4EB4FL ^ salt * 0x165667B19E3779F9L;
        v ^= v >>> 33;
        v *= 0xFF51AFD7ED558CCDL;
        v ^= v >>> 33;
        v *= 0xC4CEB9FE1A85EC53L;
        v ^= v >>> 33;
        return (v >>> 11) / 9007199254740992.0;
    }

    private static long mix(int x, int z, int salt) {
        long h = x * 0x9E3779B97F4A7C15L ^ z * 0xC2B2AE3D27D4EB4FL ^ salt * 0x165667B19E3779F9L;
        h ^= h >>> 33;
        h *= 0xFF51AFD7ED558CCDL;
        h ^= h >>> 33;
        h *= 0xC4CEB9FE1A85EC53L;
        h ^= h >>> 33;
        return h;
    }

    private static double smooth(double t) {
        double c = Math.min(1.0, Math.max(0.0, t));
        return c * c * (3.0 - 2.0 * c);
    }

    /** 与 RingedBiomeSource 同款边界犬牙，保证群系与地形逐格对齐。 */
    static double wobble(int x, int z, int salt) {
        double s = salt * 0.37;
        double a = Math.sin(x * 0.0041 + 1.7 + s) * Math.cos(z * 0.0037 - 0.6 + s * 0.7);
        double b = Math.sin((x + z) * 0.0023 + 2.9 - s);
        return a * 0.6 + b * 0.4;
    }

    @Override
    public double minValue() {
        return -64.0;
    }

    @Override
    public double maxValue() {
        return 0.0;
    }

    @Override
    public KeyDispatchDataCodec<? extends DensityFunction> codec() {
        return KEY_CODEC;
    }
}
