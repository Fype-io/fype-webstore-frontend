import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import userReducer from "@/redux/slices/userSlice";
import CheckoutView from "../CheckoutView";
import { useRazorpayAdapter } from "@/hooks/useRazorpayAdapter";
import { postApi, putApi } from "@/lib/client-api";

// Coupons at checkout: the server's answers are faked; the box, the totals shown and what is sent are real.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/shipping-api", () => ({ calculateShippingRate: vi.fn().mockResolvedValue(null), getExpectedTAT: vi.fn().mockResolvedValue({ success: false }) }));
vi.mock("@/lib/stock-api", () => ({ fetchStockForCartItems: vi.fn().mockResolvedValue({}) }));
const { ADDRESS } = vi.hoisted(() => ({
    ADDRESS: { addressId: "a1", firstName: "T", lastName: "U", phoneNumber: "9999999999", addressLine1: "123 Main St", city: "Mumbai", state: "MH", country: "IN", postalCode: "400001", isDefault: true },
}));
vi.mock("@/lib/client-api", async () => ({
    ...(await vi.importActual<typeof import("@/lib/client-api")>("@/lib/client-api")),
    getApi: vi.fn().mockResolvedValue({ data: { success: true, data: { addresses: [ADDRESS] } } }),
    postApi: vi.fn(),
    putApi: vi.fn(),
    deleteApi: vi.fn().mockResolvedValue({ data: { success: true } }),
}));
vi.mock("@/hooks/useRazorpayAdapter", () => ({ useRazorpayAdapter: vi.fn() }));
vi.mock("@/hooks/useStripeAdapter", () => ({ useStripeAdapter: () => ({ key: "stripe", isReady: false, isLoading: false, availableMethods: [], open: vi.fn(), stripe: null }) }));

const open = vi.fn();
const cart = (quantity: number) => ({
    _id: "c", cartId: "c", items: [{ _id: "i1", productId: "p1", name: "Oud", image: "", price: 100, quantity, maxQuantity: 10 }],
    subtotal: 100 * quantity, tax: 18 * quantity, shipping: 0, discount: 0, total: 118 * quantity, itemCount: quantity,
});
const quote = (over: object = {}) => ({
    currency: "INR", subtotal: 100, tax: 14.4, shipping: 0, discount: 20, total: 94.4, shippingKnown: true, shippingTax: 0, taxLines: [],
    coupons: [{ code: "SAVE20", type: "percentage", amount: 20 }], rejected: [], ...over,
});
type Body = { couponCodes?: string[]; paymentMethod?: string; total?: number };
let answer: (body: Body) => object;
let placeOrder: () => Promise<unknown>;
const calls = (part: string) => vi.mocked(postApi).mock.calls.filter(([url]) => String(url).includes(part)).map((c) => c[1] as Body);

beforeEach(() => {
    vi.clearAllMocks();
    answer = () => quote();
    placeOrder = async () => ({ data: { success: true, data: { order: { orderId: "o1", orderNumber: "1", total: 0, items: [] } } } });
    vi.mocked(postApi).mockImplementation((async (url: string, body: Body) => {
        if (url.endsWith("/checkout/preview")) return { data: { success: true, data: answer(body) } };
        if (url.endsWith("/orders")) return placeOrder();
        return { data: { success: true, data: {} } };
    }) as unknown as typeof postApi);
    open.mockResolvedValue({ gatewayRef: { razorpay_payment_id: "p" } });
    vi.mocked(useRazorpayAdapter).mockReturnValue({
        key: "razorpay", isReady: true, isLoading: false, open,
        availableMethods: [{ id: "razorpay_upi", gatewayKey: "razorpay", title: "Pay via UPI", subtitle: "UPI" }],
    });
});

async function checkout(gateways: string[] = ["razorpay"]) {
    const store = configureStore({
        reducer: { user: userReducer },
        preloadedState: {
            user: { user: { firstName: "T", lastName: "U", email: "", phone: "1" }, isAuthenticated: true, authChecked: true, addresses: [], cart: cart(1) } as unknown as ReturnType<typeof userReducer>,
        },
    });
    render(<Provider store={store}><CheckoutView storeId="s1" shopName="Shop" hasDeliveryApp={false} hasManualShipping={false} shipmentProvider="manual" activeGateways={gateways} /></Provider>);
    await screen.findAllByText(/123 Main St/);
}
async function apply(code: string) {
    await userEvent.type(screen.getByLabelText("Coupon code"), code);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
}
const upi = () => document.querySelector('input[value="razorpay_upi"]') as HTMLInputElement;

describe("coupons at checkout", () => {
    it("without a code the server isn't asked and no code is sent", async () => {
        await checkout();
        await userEvent.click(upi());
        await userEvent.click(screen.getByText("Place order"));
        await waitFor(() => expect(calls("/orders")).toHaveLength(1));
        expect(calls("/preview")).toHaveLength(0);
        expect(calls("/orders")[0]).not.toHaveProperty("couponCodes");
    });
    it("shows what the code takes off and pays the new total with it", async () => {
        await checkout();
        await apply("save20");
        expect(await screen.findByRole("button", { name: "Remove SAVE20" })).toBeInTheDocument();
        expect(screen.getByLabelText("Coupon code")).toHaveValue("");
        expect(calls("/preview")[0]).toMatchObject({ couponCodes: ["SAVE20"], shippingAddress: { postalCode: "400001" } });
        expect(screen.getByText("Discount").parentElement).toHaveTextContent("20");
        await userEvent.click(upi());
        await userEvent.click(screen.getByText("Place order"));
        await waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining({ amount: 9440, couponCodes: ["SAVE20"] })));
        await waitFor(() => expect(calls("/orders")[0]).toMatchObject({ couponCodes: ["SAVE20"], total: 94.4 }));
    });
    it("a refused code says why, stays in the box, and leaves the accepted one in place", async () => {
        answer = (b) => (b.couponCodes?.includes("OLD") ? quote({ rejected: [{ code: "OLD", reason: "expired", message: "This coupon has expired." }] }) : quote());
        await checkout();
        await apply("SAVE20");
        await screen.findByRole("button", { name: "Remove SAVE20" });
        await apply("OLD");
        expect(await screen.findByRole("alert")).toHaveTextContent("This coupon has expired.");
        expect(screen.getByLabelText("Coupon code")).toHaveValue("OLD");
        expect(await screen.findByRole("button", { name: "Remove SAVE20" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Remove OLD" })).not.toBeInTheDocument();
    });
    it("nothing left to pay: the order is placed without a payment", async () => {
        answer = () => quote({ discount: 100, tax: 0, total: 0 });
        await checkout();
        await apply("FREE100");
        expect(await screen.findByText(/There is nothing to pay/)).toBeInTheDocument();
        expect(screen.queryByText("Pay via UPI")).not.toBeInTheDocument();
        await userEvent.click(screen.getAllByText("Place order")[0]!);
        await waitFor(() => expect(calls("/orders")[0]).toMatchObject({ paymentMethod: "free", couponCodes: ["FREE100"], total: 0 }));
        expect(open).not.toHaveBeenCalled();
    });
    it("prices again when the cart changes, and drops a code that no longer fits", async () => {
        await checkout();
        await apply("SAVE20");
        await screen.findByRole("button", { name: "Remove SAVE20" });
        answer = () => quote({ rejected: [{ code: "SAVE20", reason: "minimum_not_met", message: "Add more items to use this coupon." }] });
        vi.mocked(putApi).mockResolvedValueOnce({ data: { success: true, data: { cart: cart(2) } } } as Awaited<ReturnType<typeof putApi>>);
        await userEvent.click(screen.getAllByRole("button", { name: "Increase quantity of Oud" })[0]!);
        expect(await screen.findByText("Add more items to use this coupon.")).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("button", { name: "Remove SAVE20" })).not.toBeInTheDocument());
        expect(screen.queryByText("Discount")).not.toBeInTheDocument();
    });
    it("a coupon used up while ordering: the order is refused and the code goes", async () => {
        await checkout([]);
        await apply("SAVE20");
        await screen.findByRole("button", { name: "Remove SAVE20" });
        answer = () => quote({ rejected: [{ code: "SAVE20", reason: "limit_reached", message: "This coupon has been fully used." }] });
        placeOrder = () => Promise.reject(new Error("refused"));
        await userEvent.click(screen.getAllByText("Order now")[0]!);
        expect(await screen.findByText("This coupon has been fully used.")).toBeInTheDocument();
    });
    it("removing the code brings the normal total back; a failed check keeps nothing", async () => {
        await checkout();
        await apply("SAVE20");
        await userEvent.click(await screen.findByRole("button", { name: "Remove SAVE20" }));
        expect(screen.queryByText("Discount")).not.toBeInTheDocument();
        answer = () => { throw new Error("down"); };
        await apply("SAVE20");
        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(screen.getByText("Place order").closest("button")).toBeDisabled(); // no way to pay picked yet, not stuck checking
        expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    });
});
