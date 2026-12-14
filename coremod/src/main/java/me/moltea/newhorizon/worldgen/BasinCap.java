package me.moltea.newhorizon.worldgen;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import com.mojang.serialization.codecs.RecordCodecBuilder;

import net.minecraft.util.KeyDispatchDataCodec;
import net.minecraft.world.level.levelgen.DensityFunction;

/**
 * 巨坑带的「高度上限」。写进 {@code unbound:moon/surface}：
 * <pre>
 *   surface' = min(surface, basin_cap) + ring_terrain
 * </pre>
 *
 * <p>为什么用 min 而不是减一个固定值：原月球地表是 64~100 的噪声场，直接减
 * 40 只能得到「跟着噪声起伏的坑」，做不出「一个巨大的低洼盆地」。取 min 之后，
 * 坑带的底面变成<b>绝对高度</b>（{@code floor} 一带），与原来的起伏无关；
 * 带外返回 {@code top = 240}，比任何地表都高，min 等于不生效。
 *
 * <p>{@code floor} 在 y≈44 附近（比正常地表低 20~55 格），再叠加 ±6 的低频起伏，
 * 由 {@link RingTerrain} 的巨坑继续往下挖 22~35 格。基岩顶 y=5，实心底板 y=12，
 * 所以坑底始终至少留 7 格岩层。
 */
public final class BasinCap implements DensityFunction.SimpleFunction {

    public static final MapCodec<BasinCap> DATA_CODEC = RecordCodecBuilder.mapCodec(inst -> inst.group(
            Codec.INT.fieldOf("period").orElse(10000).forGetter(BasinCap::period),
            Codec.INT.fieldOf("ice_end").orElse(7000).forGetter(BasinCap::iceEnd),
            Codec.INT.fieldOf("floor").orElse(40).forGetter(BasinCap::floor),
            Codec.INT.fieldOf("rise_at").orElse(9200).forGetter(BasinCap::riseAt),
            Codec.INT.fieldOf("seed").orElse(0).forGetter(BasinCap::seed)
    ).apply(inst, BasinCap::new));

    private static final KeyDispatchDataCodec<BasinCap> KEY_CODEC = KeyDispatchDataCodec.of(DATA_CODEC);

    /** 带外的「无限高」：比任何月球地表都高，min 相当于不生效。 */
    private static final double TOP = 240.0;

    private final int period;
    private final int iceEnd;
    private final int floor;
    private final int riseAt;
    private final int seed;

    public BasinCap(int period, int iceEnd, int floor, int riseAt, int seed) {
        if (period < 2000 || iceEnd <= 0 || iceEnd >= riseAt || riseAt >= period) {
            throw new IllegalArgumentException("必须满足 0 < ice_end < rise_at < period");
        }
        if (floor < 24) {
            throw new IllegalArgumentException("坑底太高或太低：floor=" + floor);
        }
        this.period = period;
        this.iceEnd = iceEnd;
        this.floor = floor;
        this.riseAt = riseAt;
        this.seed = seed;
    }

    public int period() {
        return period;
    }

    public int iceEnd() {
        return iceEnd;
    }

    public int floor() {
        return floor;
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
            return TOP;
        }
        double p2 = phase + RingTerrain.wobble(bx, bz, 29) * 220.0;   // 与群系分界同一套犬牙
        if (p2 < iceEnd) {
            return TOP;
        }
        double tIn = smooth((p2 - iceEnd) / 900.0);
        double tOut = smooth((phase - riseAt) / 700.0);   // 9200→9900 回到原高度，接缝连续   // 9200→9900 回到原高度，接缝连续
        double t = tIn * (1.0 - tOut);
        if (t <= 1.0e-4) {
            return TOP;
        }
        double f = floor + 9.0 * lowFreq(bx, bz);
        return TOP + (f - TOP) * t;
    }

    /** ±1 的低频起伏，让坑底不是一块绝对平板。 */
    private double lowFreq(int bx, int bz) {
        double a = vnoise(bx * 0.0021, bz * 0.0021, seed + 71);
        double b = vnoise(bx * 0.0061, bz * 0.0061, seed + 73);
        return a * 0.72 + b * 0.28;
    }

    private static double vnoise(double x, double z, int salt) {
        int x0 = (int) Math.floor(x);
        int z0 = (int) Math.floor(z);
        double fx = x - x0;
        double fz = z - z0;
        double u = fx * fx * (3.0 - 2.0 * fx);
        double v = fz * fz * (3.0 - 2.0 * fz);
        double a = h(x0, z0, salt);
        double b = h(x0 + 1, z0, salt);
        double c = h(x0, z0 + 1, salt);
        double d = h(x0 + 1, z0 + 1, salt);
        double ab = a + (b - a) * u;
        double cd = c + (d - c) * u;
        return (ab + (cd - ab) * v) * 2.0 - 1.0;
    }

    private static double h(int x, int z, int salt) {
        long v = x * 0x9E3779B97F4A7C15L ^ z * 0xC2B2AE3D27D4EB4FL ^ salt * 0x165667B19E3779F9L;
        v ^= v >>> 33;
        v *= 0xFF51AFD7ED558CCDL;
        v ^= v >>> 33;
        v *= 0xC4CEB9FE1A85EC53L;
        v ^= v >>> 33;
        return (v >>> 11) / 9007199254740992.0;
    }

    private static double smooth(double t) {
        double c = Math.min(1.0, Math.max(0.0, t));
        return c * c * (3.0 - 2.0 * c);
    }

    @Override
    public double minValue() {
        return floor - 6.0;
    }

    @Override
    public double maxValue() {
        return TOP;
    }

    @Override
    public KeyDispatchDataCodec<? extends DensityFunction> codec() {
        return KEY_CODEC;
    }
}
