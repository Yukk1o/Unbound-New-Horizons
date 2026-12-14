package me.moltea.newhorizon.worldgen;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import com.mojang.serialization.codecs.RecordCodecBuilder;

import net.minecraft.util.KeyDispatchDataCodec;
import net.minecraft.world.level.levelgen.DensityFunction;

/**
 * 冰陷环的权重（0~1）。写进 {@code unbound:moon/surface} 当乘数：
 * <pre>
 *   surface' = min(surface, basin_cap)
 *            + ice_mask * (1 - far_mask) * 「远场落差公式」
 *            + basin_craters
 * </pre>
 *
 * <p>「远场落差公式」= 原 {@code unbound:moon/surface} 里被 far_mask 乘掉的那一项
 * （山体 74×ridge + 38×hills − 62×rift，见 far_mask 那版设计图）。这样冰陷带的地形
 * 与 44K 外的冷阱<b>完全同一套形态</b>，只是把"距离门控"换成了"环带门控"。
 *
 * <p>{@code (1 - far_mask)} 是为了防重复叠加：24K 以外远场自己就会长出这套落差，
 * 若再乘一次冰陷环权重，24~27K / 34~37K 会出现 2~3 倍高度的双峰（会顶穿 y=320）。
 *
 * <p>边界与 {@link RingedBiomeSource#band} 用同一套 wobble，保证群系与地形逐格对齐。
 */
public final class IceMask implements DensityFunction.SimpleFunction {

    public static final MapCodec<IceMask> DATA_CODEC = RecordCodecBuilder.mapCodec(inst -> inst.group(
            Codec.INT.fieldOf("period").orElse(10000).forGetter(IceMask::period),
            Codec.INT.fieldOf("calm_end").orElse(4000).forGetter(IceMask::calmEnd),
            Codec.INT.fieldOf("ice_end").orElse(7000).forGetter(IceMask::iceEnd)
    ).apply(inst, IceMask::new));

    private static final KeyDispatchDataCodec<IceMask> KEY_CODEC = KeyDispatchDataCodec.of(DATA_CODEC);

    private final int period;
    private final int calmEnd;
    private final int iceEnd;

    public IceMask(int period, int calmEnd, int iceEnd) {
        if (period < 2000 || calmEnd <= 0 || calmEnd >= iceEnd || iceEnd >= period) {
            throw new IllegalArgumentException("环带半径必须满足 0 < calm_end < ice_end < period");
        }
        this.period = period;
        this.calmEnd = calmEnd;
        this.iceEnd = iceEnd;
    }

    public int period() {
        return period;
    }

    public int calmEnd() {
        return calmEnd;
    }

    public int iceEnd() {
        return iceEnd;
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
        double p1 = phase + RingTerrain.wobble(bx, bz, 11) * 220.0;
        double p2 = phase + RingTerrain.wobble(bx, bz, 29) * 220.0;
        if (p1 < calmEnd || p2 >= iceEnd) {
            return 0.0;
        }
        // 进带 500 格渐入（不出现台阶），出带 900 格渐出（接进巨坑带的坑壁）
        double in = smooth((p1 - calmEnd) / 500.0);
        double out = 1.0 - smooth((p2 - (iceEnd - 900)) / 900.0);
        return in * out;
    }

    private static double smooth(double t) {
        double c = Math.min(1.0, Math.max(0.0, t));
        return c * c * (3.0 - 2.0 * c);
    }

    @Override
    public double minValue() {
        return 0.0;
    }

    @Override
    public double maxValue() {
        return 1.0;
    }

    @Override
    public KeyDispatchDataCodec<? extends DensityFunction> codec() {
        return KEY_CODEC;
    }
}
