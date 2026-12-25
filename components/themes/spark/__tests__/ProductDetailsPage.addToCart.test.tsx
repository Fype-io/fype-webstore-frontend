import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";

const api = vi.hoisted(() => ({ getApi: vi.fn(), postApi: vi.fn() }));
vi.mock("@/lib/client-api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/client-api")>()),
    ...api,
}));
vi.mock("@/components/themes/spark/SparkCartContext", () => ({ useSparkCart: () => ({ openCart: vi.fn() }) }));
vi.mock("@/components/themes/spark/SparkHeaderShell", () => ({ default: () => null }));
vi.mock("@/components/themes/spark/sections/Footer", () => ({ default: () => null }));
vi.mock("@/components/themes/spark/ProductGallery", () => ({ default: () => null }));
vi.mock("@/components/themes/spark/Header", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/shared/AuthModal", () => ({ default: () => null }));

import ProductDetailsPage from "../ProductDetailsPage";
import { fetchUserProfile } from "@/redux/slices/userSlice";
import { makeStore } from "@/redux/store";
import type { ProductDetail } from "@/types/storefront";

const product = {
    productId: "PROD-1", slug: "mug", name: "Mug", description: "", images: ["a.jpg"], hasVariants: false,
    continueSellWhenOutOfStock: true, skuCode: "", barCode: "",
    price: { price: 100, compareAtPrice: 0, taxApplied: false, taxRate: 0 },
} as unknown as ProductDetail;

const open = () => {
    const store = makeStore();
    render(
        <Provider store={store}>
            <ProductDetailsPage shop={{ shopId: "S1", shopName: "Shop", settings: {} } as never} navPages={[]} footerPages={[]} product={product} variants={[]} variantOptions={null} relatedProducts={[]} />
        </Provider>
    );
    return store;
};
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("Add to Cart on the product page, clicked right after it opens", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        api.getApi.mockReset().mockImplementation(async (url: string) =>
            url.endsWith("/profile") ? { data: { data: { customer: { customerId: "C-1" } } } } : { data: { data: { cart: { items: [] } } } }
        );
        api.postApi.mockReset().mockResolvedValue({ data: { data: { cart: { items: [] } } } });
    });
    afterEach(() => vi.useRealTimers());

    it("says Adding… until the shopper is known, ignores a second click, then adds once to the account's cart", async () => {
        const store = open();
        fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
        const busy = screen.getByRole("button", { name: "Adding…" }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        fireEvent.click(busy);
        await wait(500);
        expect(screen.queryByText("Added to cart")).toBeNull();

        await act(async () => { await store.dispatch(fetchUserProfile({ storeId: "S1" })); });
        await wait(100);
        expect(screen.getByText("Added to cart")).toBeTruthy();
        expect(api.postApi.mock.calls.map(([url]) => url)).toEqual(["/commerce/cart/S1/add"]);
        expect((screen.getByRole("button", { name: "Add to Cart" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("the check never finishes: says it couldn't add, and the button works again", async () => {
        open();
        fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
        await wait(10_100);
        expect(screen.getByText("Could not add to cart")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Add to Cart" })).toBeTruthy();
        expect(api.postApi).not.toHaveBeenCalled();
    });
});
