package me.moltea.newhorizon.mixin;

import java.util.Map;
import java.util.function.Function;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

import modernmods.modernfoundry.library.client.materials.MaterialTooltipCache;

/**
 * 修复 Tinkers Construct 非官方移植（Modern Foundry）在创造栏/配方书搜索时的并发崩溃。
 *
 * <p>原版 Minecraft 会把物品 tooltip 构建放进后台线程池（SessionSearchTrees.updateCreativeTooltips /
 * updateRecipes），而 Modern Foundry 的 {@code MaterialTooltipCache} 用普通 {@code HashMap} 做缓存。
 * 两个后台任务同时给 Tinkers 工具生成 tooltip 时，{@code computeIfAbsent} 会抛
 * {@code ConcurrentModificationException}，表现为在创造栏搜索框打字时游戏直接崩溃。
 *
 * <p>这里只对该类的缓存读写加同一把对象锁；不改 Tinkers 的 jar、不改物品/配方，
 * 也不影响非 Tinkers 工具的 tooltip。
 */
@Mixin(MaterialTooltipCache.class)
public abstract class MaterialTooltipCacheThreadSafeMixin {

    @Redirect(
            method = { "getKey", "getDisplayName", "getColor", "getColoredDisplayName" },
            at = @At(
                    value = "INVOKE",
                    target = "Ljava/util/Map;computeIfAbsent(Ljava/lang/Object;Ljava/util/function/Function;)Ljava/lang/Object;"
            )
    )
    private static Object nhLockComputeIfAbsent(Map<Object, Object> cache, Object key,
                                                Function<Object, Object> mappingFunction) {
        synchronized (cache) {
            return cache.computeIfAbsent(key, mappingFunction);
        }
    }

    @Redirect(
            method = "lambda$static$0",
            at = @At(value = "INVOKE", target = "Ljava/util/Map;clear()V")
    )
    private static void nhLockClear(Map<Object, Object> cache) {
        synchronized (cache) {
            cache.clear();
        }
    }
}
