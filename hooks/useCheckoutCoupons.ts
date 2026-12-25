"use client";

import { useEffect, useRef, useState } from "react";
import { fetchCheckoutQuote, type CheckoutQuote } from "@/lib/coupon-api";

/**
 * The coupons on this checkout. The server decides whether each code can be used and prices the cart with them; that is
 * asked again whenever `basis` (cart, address) changes, and a code that no longer fits is dropped with the reason.
 * Without codes nothing is requested and `quote` is null: the checkout uses its own totals.
 */
export function useCheckoutCoupons(storeId: string, basis: string | null, shippingAddress: Record<string, unknown> | null) {
    const [codes, setCodes] = useState<string[]>([]);
    const [typed, setTyped] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [round, setRound] = useState(0);
    const [answer, setAnswer] = useState<{ key: string; codes: string[]; quote: CheckoutQuote } | null>(null);
    const key = basis && codes.length ? JSON.stringify([basis, codes, round]) : null;
    const latest = useRef({ codes, answer, shippingAddress });
    useEffect(() => {
        latest.current = { codes, answer, shippingAddress };
    });

    useEffect(() => {
        if (!key) return;
        let live = true;
        const asked = latest.current.codes;
        fetchCheckoutQuote(storeId, asked, latest.current.shippingAddress)
            .then((quote) => {
                if (!live) return;
                if (quote.rejected.length) {
                    const refused = new Set(quote.rejected.map((r) => r.code));
                    setError(quote.rejected[0].message);
                    setCodes(asked.filter((c) => !refused.has(c)));
                    return;
                }
                setAnswer({ key, codes: asked, quote });
                setTyped((t) => (asked.includes(clean(t)) ? "" : t));
            })
            .catch((e: Error) => {
                if (!live) return;
                setError(e.message);
                // Keep the codes that were already accepted; a cart that could not be priced again keeps none.
                const before = latest.current.answer?.codes ?? [];
                setCodes(before.length < asked.length ? before.filter((c) => asked.includes(c)) : []);
            });
        return () => {
            live = false;
        };
    }, [key, storeId]);

    return {
        codes,
        typed,
        setTyped: (value: string) => {
            setTyped(value);
            setError(null);
        },
        error,
        /** The server's totals with the coupons; null without coupons or while they are being worked out. */
        quote: key && answer?.key === key ? answer.quote : null,
        checking: key !== null && answer?.key !== key,
        apply: () => {
            const code = clean(typed);
            if (!code) return;
            setError(null);
            if (codes.includes(code)) setTyped("");
            else setCodes([...codes, code]);
        },
        remove: (code: string) => {
            setError(null);
            setCodes(codes.filter((c) => c !== code));
        },
        /** Ask again, e.g. after an order was refused: a coupon may have just been used up. */
        recheck: () => setRound((n) => n + 1),
    };
}

const clean = (code: string) => code.trim().toUpperCase();
