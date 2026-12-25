import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getApi: vi.fn(), postApi: vi.fn() }));
vi.mock("@/lib/client-api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/client-api")>()),
    ...api,
}));

const countVisit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/visits", () => ({ countVisit }));

import { addItemToCart } from "../addItemToCart";
import { fetchUserProfile, markAuthChecked } from "../slices/userSlice";
import { makeStore } from "../store";

const STORE = "STORE-X";
const item = { storeId: STORE, productId: "PROD-1", variantId: "VAR-1", quantity: 2 };
const cart = (name: string) => ({ data: { data: { cart: { cartId: name, items: [], subtotal: 0 } } } });
const posted = () => api.postApi.mock.calls.map(([url]) => url as string);

describe("addItemToCart", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        countVisit.mockReset();
        api.getApi.mockReset().mockImplementation(async (url: string) =>
            url.endsWith("/profile") ? { data: { data: { customer: { customerId: "C-1" } } } } : cart(url)
        );
        api.postApi.mockReset().mockImplementation(async (url: string) => cart(url));
    });
    afterEach(() => vi.useRealTimers());

    it("a returning shopper who clicks before the check is done: the item goes to their account's cart, once", async () => {
        const store = makeStore();
        const adding = store.dispatch(addItemToCart(item));
        await vi.advanceTimersByTimeAsync(3_000); // a slow connection
        expect(posted()).toEqual([]);

        await store.dispatch(fetchUserProfile({ storeId: STORE }));
        await vi.advanceTimersByTimeAsync(100);
        await adding;
        expect(posted()).toEqual([`/commerce/cart/${STORE}/add`]);
        expect(countVisit.mock.calls).toEqual([[STORE, "add_to_cart"]]);
        expect(api.postApi.mock.calls[0]![1]).toEqual({ productId: "PROD-1", variantId: "VAR-1", quantity: 2 });
        expect(api.getApi.mock.calls.map(([url]) => url)).not.toContain(`/commerce/cart/guest/${STORE}`);
    });

    it("a visitor: the visitor's cart, with no wait", async () => {
        const store = makeStore();
        store.dispatch(markAuthChecked());
        await store.dispatch(addItemToCart(item)); // no timer is advanced: it would hang here if it waited
        expect(posted()).toEqual([`/commerce/cart/guest/${STORE}/add`]);
    });

    it("a saved sign-in that is no longer valid: the visitor's cart", async () => {
        const store = makeStore();
        api.getApi.mockImplementationOnce(async () => { throw new Error("401"); });
        const adding = store.dispatch(addItemToCart(item));
        await store.dispatch(fetchUserProfile({ storeId: STORE }));
        await vi.advanceTimersByTimeAsync(100);
        await adding;
        expect(posted()).toEqual([`/commerce/cart/guest/${STORE}/add`]);
    });

    it("the check never finishes: it fails after 10 seconds and adds nothing", async () => {
        const failed = expect(makeStore().dispatch(addItemToCart(item))).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(10_100);
        await failed;
        expect(posted()).toEqual([]);
    });

    it("the server refuses the item: it fails, so the page doesn't say it was added", async () => {
        const store = makeStore();
        store.dispatch(markAuthChecked());
        api.postApi.mockRejectedValue(new Error("out of stock"));
        await expect(store.dispatch(addItemToCart(item))).rejects.toBeTruthy();
    });
});
