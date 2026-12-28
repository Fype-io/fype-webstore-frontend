import { beforeEach, describe, expect, it, vi } from "vitest";

// The tag Google looks for on a merchant's webstore: there while the store has one, and nothing for every other store.

const shop = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue({ get: () => "shop.example.com" }) }));
vi.mock("@/lib/storefront-api", () => ({ getApiBaseUrl: async () => "https://api.test", getShopByDomain: async () => shop.value, getTheme: async () => null }));
vi.mock("@/lib/theme", () => ({ loadTheme: vi.fn(), resolveThemeSlug: vi.fn() }));

import { generateMetadata } from "../(storefront)/layout";

describe("Google site verification", () => {
    beforeEach(() => { shop.value = null; });

    it("is in the page head of a store that has a tag", async () => {
        shop.value = { shopId: "S1", settings: { marketing: { googleSiteVerification: "tag-1" } } };
        expect((await generateMetadata()).verification).toEqual({ google: "tag-1" });
    });

    it("adds nothing for a store without one, or an unknown address", async () => {
        shop.value = { shopId: "S1", settings: {} };
        expect((await generateMetadata()).verification?.google).toBeUndefined();
        shop.value = null;
        expect(await generateMetadata()).toEqual({});
    });
});
