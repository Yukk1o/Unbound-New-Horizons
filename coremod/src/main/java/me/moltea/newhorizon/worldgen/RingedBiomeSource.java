package me.moltea.newhorizon.worldgen;

import java.util.stream.Stream;

import com.mojang.serialization.Codec;
import com.mojang.serialization.MapCodec;
import com.mojang.serialization.codecs.RecordCodecBuilder;

import net.minecraft.core.Holder;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.biome.BiomeSource;
import net.minecraft.world.level.biome.Climate;

/**
 * 径向环带群系源：内圈沿用原版 {@code multi_noise}，外面套三条同心环带。
 *
 * <pre>
 *   r = √(x²+z²)，phase = r mod period（period = 8000）
 *
 *   0        ~ calm_end   原版 multi_noise（水冰/月海/高地…逐格一致，不做任何改动）
 *   calm_end ~ ice_end    冰陷群系（默认 unbound:moon_cold_trap）—— 纯冰陷，不混原群系
 *   ice_end  ~ rise_at+700  巨型陨石坑群系（rise_at 与地形侧共用，700 格渐出）
 *   rise_at+700 ~ period   回到原群系（坑壁外侧的坡）
 *   然后周期循环：period 之后再走一遍原群系 → 冰陷 → 巨坑
 * </pre>
 *
 * <p>两条环带边界各自叠一层低频摆动（±220 格），所以是犬牙交错但**整段成环**，
 * 不是把两种群系打碎混在一起。
 *
 * <p>为什么必须自己写：{@code minecraft:multi_noise} 只吃 6 个气候参数，没有「距原点半径」
 * 这个维度，做不出同心圆环带。原版 multi_noise 整个当作 {@code base} 套进来，
 * 所以 0~4K 的原群系分布与原版**完全一致**（水冰群系不会丢）。
 */
public class RingedBiomeSource extends BiomeSource {

    public static final MapCodec<RingedBiomeSource> DATA_CODEC = RecordCodecBuilder.mapCodec(inst -> inst.group(
            BiomeSource.CODEC.fieldOf("base").forGetter(RingedBiomeSource::base),
            Biome.CODEC.fieldOf("ice_biome").forGetter(RingedBiomeSource::iceBiome),
            Biome.CODEC.fieldOf("ring_biome").forGetter(RingedBiomeSource::ringBiome),
            Codec.INT.fieldOf("period").orElse(10000).forGetter(RingedBiomeSource::period),
            Codec.INT.fieldOf("calm_end").orElse(4000).forGetter(RingedBiomeSource::calmEnd),
            Codec.INT.fieldOf("ice_end").orElse(7000).forGetter(RingedBiomeSource::iceEnd),
            Codec.INT.fieldOf("rise_at").orElse(0).forGetter(RingedBiomeSource::riseAt),
            Codec.INT.fieldOf("seed").orElse(0).forGetter(RingedBiomeSource::seed)
    ).apply(inst, RingedBiomeSource::new));

    private final BiomeSource base;
    private final Holder<Biome> iceBiome;
    private final Holder<Biome> ringBiome;
    private final int period;
    private final int calmEnd;
    private final int iceEnd;
    private final int riseAt;
    private final int seed;

    public RingedBiomeSource(BiomeSource base, Holder<Biome> iceBiome, Holder<Biome> ringBiome,
                             int period, int calmEnd, int iceEnd, int riseAt, int seed) {
        if (period < 2000 || calmEnd <= 0 || calmEnd >= iceEnd || iceEnd >= period) {
            throw new IllegalArgumentException("环带半径必须满足 0 < calm_end < ice_end < period");
        }
        // rise_at <= 0 时兼容旧档：沿用 period*0.92
        if (riseAt <= 0) {
            riseAt = (int) (period * 0.92);
        }
        if (riseAt <= iceEnd || riseAt >= period) {
            throw new IllegalArgumentException("rise_at 必须满足 ice_end < rise_at < period");
        }
        this.base = base;
        this.iceBiome = iceBiome;
        this.ringBiome = ringBiome;
        this.period = period;
        this.calmEnd = calmEnd;
        this.iceEnd = iceEnd;
        this.riseAt = riseAt;
        this.seed = seed;
    }

    public BiomeSource base() {
        return base;
    }

    public Holder<Biome> iceBiome() {
        return iceBiome;
    }

    public Holder<Biome> ringBiome() {
        return ringBiome;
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

    public int riseAt() {
        return riseAt;
    }

    public int seed() {
        return seed;
    }

    @Override
    protected MapCodec<? extends BiomeSource> codec() {
        return DATA_CODEC;
    }

    @Override
    protected Stream<Holder<Biome>> collectPossibleBiomes() {
        // ice_biome 通常也在 base 里，Set 化时会去重；这里仍显式并入，避免以后换 base 时丢群系
        return Stream.concat(base.possibleBiomes().stream(), Stream.of(iceBiome, ringBiome));
    }

    @Override
    public Holder<Biome> getNoiseBiome(int quartX, int quartY, int quartZ, Climate.Sampler sampler) {
        switch (band(quartX << 2, quartZ << 2)) {
            case 1:
                return iceBiome;
            case 2:
                return ringBiome;
            default:
                return base.getNoiseBiome(quartX, quartY, quartZ, sampler);
        }
    }

    /** 0 = 原群系，1 = 冰陷带，2 = 巨坑带。 */
    private int band(int bx, int bz) {
        double r = Math.sqrt((double) bx * bx + (double) bz * bz);
        double phase = r - Math.floor(r / period) * period;
        if (phase >= period * 0.99) {
            return 0;                                   // 坑壁外侧：已经回到原群系
        }
        double j1 = wobble(bx, bz, 11) * 220.0;
        double j2 = wobble(bx, bz, 29) * 220.0;
        if (phase + j1 < calmEnd) {
            return 0;
        }
        if (phase + j2 < iceEnd) {
            return 1;
        }
        // 与 ring_terrain / basin_cap 的 rise_at 渐出对齐：到 rise_at+700 回到原群系，
        // 不再让巨坑群系一路铺到 period*0.99（否则 period 一放大就吞掉整个维度）。
        double out = 1.0 - smooth((phase + j2 - riseAt) / 700.0);
        return out > 0.5 ? 2 : 0;
    }

    /** 两个不共周期的低频波叠加，给出几百格尺度的边界摆动（犬牙）。 */
    private static double wobble(int x, int z, int salt) {
        double s = salt * 0.37;
        double a = Math.sin(x * 0.0041 + 1.7 + s) * Math.cos(z * 0.0037 - 0.6 + s * 0.7);
        double b = Math.sin((x + z) * 0.0023 + 2.9 - s);
        return a * 0.6 + b * 0.4;
    }

    private static double smooth(double t) {
        double c = Math.min(1.0, Math.max(0.0, t));
        return c * c * (3.0 - 2.0 * c);
    }
}
