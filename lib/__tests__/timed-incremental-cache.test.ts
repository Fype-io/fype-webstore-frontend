import { afterEach, describe, expect, it, vi } from "vitest";
import { withTiming } from "@/lib/cache/timed-incremental-cache";
import type { IncrementalCache } from "@/lib/cache/max-age-incremental-cache";

afterEach(() => vi.restoreAllMocks());

function fakeCache(entry: unknown) {
    return {
        name: "fake-cache",
        get: vi.fn().mockResolvedValue(entry),
        set: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as IncrementalCache & { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };
}

describe("withTiming", () => {
    it("passes reads through and logs the layer, time and whether something was saved, never the key", async () => {
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        const entry = { value: {}, lastModified: 1 };

        await expect(withTiming(fakeCache(entry), "r2").get("secret-key", "fetch")).resolves.toBe(entry);
        await expect(withTiming(fakeCache(null), "cache").get("secret-key", "fetch")).resolves.toBeNull();

        expect(log.mock.calls[0][0]).toMatch(/^\[timing\] r2-get \d+ms found$/);
        expect(log.mock.calls[1][0]).toMatch(/^\[timing\] cache-get \d+ms empty$/);
    });

    it("passes writes through, logs them and keeps the cache's name", async () => {
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        const inner = fakeCache(null);
        const timed = withTiming(inner, "r2");

        await timed.set("secret-key", {} as never, "fetch");

        expect(inner.set).toHaveBeenCalledWith("secret-key", {}, "fetch");
        expect(log.mock.calls[0][0]).toMatch(/^\[timing\] r2-set \d+ms done$/);
        expect(timed.name).toBe("fake-cache");
    });
});
