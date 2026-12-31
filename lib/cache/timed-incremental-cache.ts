import type { IncrementalCache } from "./max-age-incremental-cache";

// Logs how long one cache layer takes to read and write (`wrangler tail`), to tell what the data cache costs.
// Keys and values are never logged. Keeps the cache's name: deploys pick the cache to populate by it.
export function withTiming(cache: IncrementalCache, layer: string): IncrementalCache {
    const log = (step: string, startedAt: number, result: string) =>
        console.log(`[timing] ${layer}-${step} ${Date.now() - startedAt}ms ${result}`);
    return {
        name: cache.name,
        get: async (key, cacheType) => {
            const startedAt = Date.now();
            const entry = await cache.get(key, cacheType);
            log("get", startedAt, entry ? "found" : "empty");
            return entry;
        },
        set: async (key, value, cacheType) => {
            const startedAt = Date.now();
            await cache.set(key, value, cacheType);
            log("set", startedAt, "done");
        },
        delete: (key) => cache.delete(key),
    };
}
