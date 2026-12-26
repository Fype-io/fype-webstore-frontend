"use client";

import { TicketPercent, X } from "lucide-react";
import { useStoreCurrency } from "@/components/shared/StoreCurrency";
import type { CheckoutQuote } from "@/lib/coupon-api";

interface CouponBoxProps {
    codes: string[];
    quote: CheckoutQuote | null;
    typed: string;
    checking: boolean;
    error: string | null;
    disabled?: boolean;
    onType: (value: string) => void;
    onApply: () => void;
    onRemove: (code: string) => void;
}

/** Enter a coupon code; the ones in use are listed with what each takes off. */
export default function CouponBox({ codes, quote, typed, checking, error, disabled, onType, onApply, onRemove }: CouponBoxProps) {
    const { format } = useStoreCurrency();
    return (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2">
                <TicketPercent className="w-4 h-4 sm:w-5 sm:h-5 text-gray-700" size={20} />
                <h2 className="text-[16px] sm:text-lg font-bold text-gray-800 tracking-tight">Coupon</h2>
            </div>
            <form
                className="flex gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!checking && !disabled) onApply();
                }}
            >
                <input
                    aria-label="Coupon code"
                    placeholder="Enter coupon code"
                    autoComplete="off"
                    autoCapitalize="characters"
                    maxLength={30}
                    value={typed}
                    onChange={(e) => onType(e.target.value)}
                    className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-gray-200 text-base sm:text-sm font-medium uppercase placeholder:normal-case placeholder:text-gray-400 focus:outline-none focus:border-gray-900"
                />
                <button
                    type="submit"
                    disabled={!typed.trim() || checking || disabled}
                    className="px-5 py-3 rounded-xl border border-gray-900 text-gray-900 text-sm font-bold hover:bg-gray-50 disabled:border-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                    {checking ? "Checking..." : "Apply"}
                </button>
            </form>
            {error && <p role="alert" className="text-red-600 text-[13px] font-medium">{error}</p>}
            {quote && (
                <ul className="flex flex-col gap-2">
                    {quote.coupons.map((c) => (
                        <li key={c.code} className="flex items-center justify-between gap-3 rounded-xl bg-green-50 px-3 py-2 text-[13px] sm:text-sm">
                            <span className="font-bold text-gray-800 break-all">{c.code}</span>
                            <span className="flex items-center gap-2 shrink-0 text-green-700 font-semibold">
                                {c.type === "free_shipping" ? "Free shipping" : `-${format(c.amount)}`}
                                <button type="button" aria-label={`Remove ${c.code}`} disabled={disabled} onClick={() => onRemove(c.code)} className="p-1 text-gray-500 hover:text-gray-900">
                                    <X size={14} />
                                </button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {/* On a phone the payment summary isn't on this screen, so the new total is shown here. */}
            {quote && codes.length > 0 && (
                <p className="md:hidden flex justify-between text-sm font-bold text-gray-800">
                    <span>{quote.shippingKnown ? "Total" : "Total before shipping"}</span>
                    <span>{format(quote.total)}</span>
                </p>
            )}
        </section>
    );
}
