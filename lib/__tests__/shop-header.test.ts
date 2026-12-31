// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/storefront-token-secret", () => ({ getStorefrontTokenSecret: vi.fn() }));

import { headers } from "next/headers";
import { getStorefrontTokenSecret } from "@/lib/storefront-token-secret";
import { SHOP_HEADER, readShopHeader, signShopHeader } from "@/lib/shop-header";
import { signToken } from "@/lib/signed-token";
import { getShopByDomain } from "@/lib/storefront-api";
import type { ShopIdentity } from "@/types/storefront";

const SECRET = "test-storefront-token-secret-0123456789abcdef";
const HOST = "shop.example.com";
const shop = { shopId: "STORE-1", shopName: "Ünïcode دكان", isPublished: true, settings: {} } as unknown as ShopIdentity;
const fromApi = { ...shop, shopName: "From the API" };

const fetchMock = vi.fn();
function withHeader(value: string | null) {
    vi.mocked(headers).mockResolvedValue({ get: (name: string) => (name === SHOP_HEADER ? value : null) } as never);
}

beforeEach(() => {
    vi.mocked(getStorefrontTokenSecret).mockResolvedValue(SECRET);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { shop: fromApi } })));
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("shop header", () => {
    it("carries a store, non-Latin names included, as plain header text", async () => {
        const token = (await signShopHeader(HOST, shop, SECRET))!;
        expect(token).toMatch(/^[A-Za-z0-9._-]+$/);
        expect(await readShopHeader(token, HOST, SECRET)).toEqual(shop);
    });

    it("refuses another host, another secret, another kind of token and an old one", async () => {
        const token = (await signShopHeader(HOST, shop, SECRET))!;
        expect(await readShopHeader(token, "other.example.com", SECRET)).toBeNull();
        expect(await readShopHeader(token, HOST, "another-secret")).toBeNull();
        const soon = Math.floor(Date.now() / 1000) + 60;
        const wrongKind = await signToken({ typ: "storefront_preview", host: HOST, shop, exp: soon }, SECRET);
        expect(await readShopHeader(wrongKind, HOST, SECRET)).toBeNull();
        const old = await signToken({ typ: "storefront_shop", host: HOST, shop, exp: soon - 120 }, SECRET);
        expect(await readShopHeader(old, HOST, SECRET)).toBeNull();
    });

    it("isn't made for a store too big for a header", async () => {
        expect(await signShopHeader(HOST, { ...shop, shopName: "x".repeat(9000) }, SECRET)).toBeNull();
    });
});

describe("getShopByDomain", () => {
    it("uses the middleware's lookup without asking the API", async () => {
        withHeader(await signShopHeader(HOST, shop, SECRET));
        expect(await getShopByDomain("https://api.example.com", HOST)).toEqual(shop);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["no header", null],
        ["a made-up header", JSON.stringify({ shopId: "STORE-1", isPublished: true })],
    ])("asks the API with %s", async (_name, value) => {
        withHeader(value);
        expect(await getShopByDomain("https://api.example.com", HOST)).toEqual(fromApi);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
