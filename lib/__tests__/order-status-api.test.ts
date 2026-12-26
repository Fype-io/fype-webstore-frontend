import { afterEach, expect, it, vi } from "vitest";
import { getOrderStatus } from "../storefront-api";

afterEach(() => vi.unstubAllGlobals());
const answer = (status: number, body: unknown = {}) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

it("asks for this store's order, never cached", async () => {
    answer(200, { data: { order: { orderNumber: "#1" } } });
    expect(await getOrderStatus("https://api.test/api/v1", "S1", "a/b")).toEqual({ orderNumber: "#1" });
    expect(fetch).toHaveBeenCalledWith("https://api.test/api/v1/commerce/S1/order-status/a%2Fb", expect.objectContaining({ cache: "no-store" }));
});
it("an unknown link is null, a failing backend throws", async () => {
    answer(404);
    expect(await getOrderStatus("https://api.test", "S1", "x")).toBeNull();
    answer(500);
    await expect(getOrderStatus("https://api.test", "S1", "x")).rejects.toThrow("500");
});
