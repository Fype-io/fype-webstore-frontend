import { describe, it, expect } from "vitest";
import { locationOnlyStore } from "@/lib/cache/location-only-store";

describe("the store behind the location cache", () => {
    it("never has anything, and accepts writes without keeping them", async () => {
        await locationOnlyStore.set("key", { kind: "FETCH" } as never, "fetch");
        expect(await locationOnlyStore.get("key", "fetch")).toBeNull();
        await expect(locationOnlyStore.delete("key")).resolves.toBeUndefined();
    });
});
