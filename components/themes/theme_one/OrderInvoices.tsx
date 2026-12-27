"use client";

import { useEffect, useState } from "react";
import { downloadOrderInvoice, getOrderInvoices, type OrderInvoice } from "@/lib/invoice-api";

/** The order's invoice and credit notes to download. Nothing when the order has none. */
export default function OrderInvoices({ storeId, orderId }: { storeId: string; orderId: string }) {
    const [invoices, setInvoices] = useState<OrderInvoice[]>([]);
    const [busy, setBusy] = useState("");
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let current = true;
        void getOrderInvoices(storeId, orderId).then((found) => {
            if (current) setInvoices(found);
        });
        return () => {
            current = false;
        };
    }, [storeId, orderId]);

    if (invoices.length === 0) return null;

    const download = async (invoice: OrderInvoice) => {
        setBusy(invoice.invoiceId);
        setFailed(false);
        try {
            await downloadOrderInvoice(storeId, orderId, invoice);
        } catch {
            setFailed(true);
        } finally {
            setBusy("");
        }
    };

    return (
        <div className="pt-6 space-y-3">
            {invoices.map((invoice) => (
                <button
                    key={invoice.invoiceId}
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => void download(invoice)}
                    className="w-full py-4 flex items-center justify-center gap-2 border border-gray-200 text-gray-900 text-xs font-medium tracking-wide rounded-xl hover:bg-gray-50 transition-all disabled:opacity-60"
                >
                    <span className="material-symbols-outlined text-base">download</span>
                    {busy === invoice.invoiceId ? "Downloading..." : invoice.kind === "credit_note" ? `Download credit note ${invoice.number}` : "Download invoice"}
                </button>
            ))}
            {failed && <p role="alert" className="text-xs text-red-600 text-center">Could not download it. Please try again.</p>}
        </div>
    );
}
