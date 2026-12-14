package me.moltea.newhorizon.worldgen;

import com.mojang.serialization.MapCodec;

import me.moltea.newhorizon.NewHorizonCore;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.level.biome.BiomeSource;
import net.minecraft.world.level.levelgen.DensityFunction;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.registries.DeferredRegister;

/**
 * 世界生成扩展点注册。
 *
 * <p>两个自定义 codec：
 * <ul>
 *   <li>{@code new_horizoncore:radial_rings} —— {@link RingedBiomeSource}，环形群系源</li>
 *   <li>{@code new_horizoncore:ring_terrain} —— {@link RingTerrain}，冰陷带大落差 + 巨坑带挖坑</li>
 *   <li>{@code new_horizoncore:basin_cap} —— {@link BasinCap}，巨坑带底面绝对高度（min 上限）</li>
 * </ul>
 *
 * <p>注册失败（codec 写错 / id 冲突）会让对应的 datapack json 解析报错，
 * 严重时直接导致月球维度加载失败、世界进不去。改这里之前务必备份
 * {@code kubejs/data/unbound/dimension/moon.json}。
 */
public final class NHWorldgen {

    public static final DeferredRegister<MapCodec<? extends BiomeSource>> BIOME_SOURCES =
            DeferredRegister.create(Registries.BIOME_SOURCE, NewHorizonCore.MODID);

    public static final DeferredRegister<MapCodec<? extends DensityFunction>> DENSITY_FUNCTION_TYPES =
            DeferredRegister.create(Registries.DENSITY_FUNCTION_TYPE, NewHorizonCore.MODID);

    private NHWorldgen() {
    }

    public static void register(IEventBus modBus) {
        BIOME_SOURCES.register("radial_rings", () -> RingedBiomeSource.DATA_CODEC);
        DENSITY_FUNCTION_TYPES.register("ring_terrain", () -> RingTerrain.DATA_CODEC);
        DENSITY_FUNCTION_TYPES.register("ice_mask", () -> IceMask.DATA_CODEC);
        DENSITY_FUNCTION_TYPES.register("basin_cap", () -> BasinCap.DATA_CODEC);
        BIOME_SOURCES.register(modBus);
        DENSITY_FUNCTION_TYPES.register(modBus);
        NewHorizonCore.LOG.info("[worldgen] 已注册 radial_rings / ring_terrain / basin_cap / ice_mask");
    }
}
