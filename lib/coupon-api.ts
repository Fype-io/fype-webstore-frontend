import type { ApiResponse } from "@/types/api";
import type { TaxLine } from "@/redux/slices/userSlice";
import { getApiErrorMessage, postApi } from "./client-api";

export interface AppliedCoupon {
    code: string;
    type: "percentage" | "fixed" | "free_shipping";
    /** What it takes off the items, or the shipping it waives. */
    amount: number;
}

/** The cart priced by the server with coupons, for the address it ships to. */
export interface CheckoutQuote {
    currency: string;
    subtotal: number;
    tax: number;
    shipping: number;
    discount: number;
    total: number;
    /** False until the delivery charge can be worked out (no address yet). */
    shippingKnown: boolean;
    shippingTax: number;
    /** The items' tax by type; the tax on shipping is `shippingTax`. */
    taxLines: TaxLine[];
    coupons: AppliedCoupon[];
    /** Codes that can't be used, each with a message for the shopper. */
    rejected: { code: string; reason: string; message: string }[];
}

export async function fetchCheckoutQuote(storeId: string, couponCodes: string[], shippingAddress: Record<string, unknown> | null): Promise<CheckoutQuote> {
    try {
        const response = await postApi<ApiResponse<CheckoutQuote>>(
            `/commerce/${storeId}/checkout/preview`,
            { couponCodes, ...(shippingAddress ? { shippingAddress } : {}) },
            { withCredentials: true }
        );
        return response.data.data;
    } catch (error) {
        throw new Error(getApiErrorMessage(error, "Your coupon couldn't be checked. Please try again."));
    }
}
