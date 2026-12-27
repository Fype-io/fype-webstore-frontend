"use client";

import { getApi } from "./client-api";
import { orderSegment } from "./order-url";

/** A shopper's own invoice or credit note. */
export interface OrderInvoice {
    invoiceId: string;
    kind: "invoice" | "credit_note";
    /** Invoice, Tax invoice, Bill of supply or Credit note. */
    title: string;
    number: string;
}

const base = (storeId: string, orderId: string) => `/commerce/${storeId}/orders/${orderSegment(orderId)}/invoices`;

/** The order's documents; none when the store makes no invoices, or they can't be read. */
export async function getOrderInvoices(storeId: string, orderId: string): Promise<OrderInvoice[]> {
    try {
        const res = await getApi<{ data?: { invoices?: OrderInvoice[] } }>(base(storeId, orderId), { withCredentials: true });
        return res.data?.data?.invoices ?? [];
    } catch {
        return [];
    }
}

/** Saves the PDF on the shopper's device. */
export async function downloadOrderInvoice(storeId: string, orderId: string, invoice: OrderInvoice): Promise<void> {
    const res = await getApi<Blob>(`${base(storeId, orderId)}/${invoice.invoiceId}/pdf`, { responseType: "blob", withCredentials: true });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${invoice.title}-${invoice.number}.pdf`.replace(/[^\w.-]+/g, "-");
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Safari reads the file after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
