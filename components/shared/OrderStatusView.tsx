"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import AuthModal from "@/components/shared/AuthModal";
import Link from "@/components/shared/StoreLink";
import { useStoreDate } from "@/components/shared/StoreDate";
import { orderStatusLabel, trackingProgress, TRACKING_STEPS } from "@/lib/order-status";
import type { OrderStatusSummary } from "@/lib/storefront-api";
import { useAppSelector } from "@/redux/hooks";
import StoreImage from "@/components/shared/StoreImage";

const CARD = "rounded-2xl border border-gray-200 bg-white p-5 md:p-6";

/** The link didn't open an order, or the backend couldn't be asked. */
export function OrderStatusProblem({ unknown }: { unknown: boolean }) {
    return (
        <div className="mx-auto flex w-full max-w-xl flex-grow flex-col items-center justify-center px-4 py-24 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{unknown ? "We couldn't find this order" : "We can't show your order right now"}</h1>
            <p className="mt-2 text-sm text-gray-500">{unknown ? "Please check the link, or reply to the message you got it in." : "Please try again in a few minutes."}</p>
            <Link href="/" className="mt-6 rounded-full bg-black px-6 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90">Go to the shop</Link>
        </div>
    );
}

/** An order's progress for anyone with the link from a WhatsApp message: status, items and tracking. The rest needs signing in. */
export default function OrderStatusView({ order, storeId, shopName }: { order: OrderStatusSummary; storeId: string; shopName: string }) {
    const router = useRouter();
    const { formatDate, formatDateTime } = useStoreDate();
    const isAuthenticated = useAppSelector((state) => state.user.isAuthenticated);
    const [signingIn, setSigningIn] = useState(false);
    const { endCard, currentStep, deliveryFailed } = trackingProgress(order.status);
    const ended = endCard !== null || currentStep === TRACKING_STEPS.length - 1;

    return (
        <div className="mx-auto w-full max-w-xl flex-grow space-y-4 px-4 py-10 md:py-16">
            <header className="pb-2">
                <p className="text-sm text-gray-500">Order {order.orderNumber} · {formatDate(order.placedAt)}</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">{endCard?.label ?? orderStatusLabel(order.status)}</h1>
                {deliveryFailed && <p className="mt-2 text-sm text-red-600">The courier couldn&apos;t deliver it and will try again.</p>}
                {!ended && order.estimatedDelivery && <p className="mt-2 text-sm text-gray-600">Expected by {formatDate(order.estimatedDelivery)}</p>}
            </header>

            {!endCard && currentStep >= 0 && (
                <ol className={CARD} aria-label="Order progress">
                    {TRACKING_STEPS.map((step, i) => {
                        const done = i <= currentStep;
                        return (
                            <li key={step.key} aria-current={i === currentStep ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
                                {i < TRACKING_STEPS.length - 1 && <span aria-hidden className={`absolute left-[9px] top-5 h-full w-0.5 ${i < currentStep ? "bg-black" : "bg-gray-200"}`} />}
                                <span aria-hidden className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${done ? "bg-black text-white" : "border-2 border-gray-200 bg-white"}`}>{done && <Check size={12} strokeWidth={3} />}</span>
                                <span className={`text-sm leading-5 ${i === currentStep ? "font-semibold text-black" : done ? "text-gray-700" : "text-gray-400"}`}>{step.label}</span>
                            </li>
                        );
                    })}
                </ol>
            )}

            {order.shipments.map((shipment) => (
                <section key={shipment.trackingNumber} className={CARD}>
                    <h2 className="text-base font-semibold">Tracking</h2>
                    <p className="mt-1 break-all text-sm text-gray-600">{shipment.carrier ? `${shipment.carrier} · ` : ""}{shipment.trackingNumber}</p>
                    {order.shipments.length > 1 && <p className="mt-1 text-sm font-medium">{orderStatusLabel(shipment.status)}</p>}
                    {shipment.updates.length > 0 && (
                        <ul className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                            {[...shipment.updates].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).map((update, i) => (
                                <li key={i} className="flex justify-between gap-4 text-sm">
                                    <span className={i === 0 ? "font-medium text-black" : "text-gray-500"}>{update.status}</span>
                                    {update.at && <span className="shrink-0 text-gray-500">{formatDateTime(update.at)}</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            ))}

            <section className={CARD}>
                <h2 className="text-base font-semibold">Items</h2>
                <ul className="mt-4 space-y-4">
                    {order.items.map((item, i) => {
                        const options = Object.values(item.options).join(" / ");
                        return (
                            <li key={i} className="flex items-center gap-4">
                                <span className="h-16 w-14 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-100">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    {item.image && <StoreImage src={item.image} sizes="56px" widths={[240]} alt="" className="h-full w-full object-cover" />}
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-medium">{item.name}</span>
                                    <span className="block text-sm text-gray-500">{options && `${options} · `}Qty {item.quantity}</span>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </section>

            <button type="button" onClick={() => (isAuthenticated ? router.push("/orders") : setSigningIn(true))}
                className="w-full rounded-full border border-gray-300 px-6 py-3 text-sm font-medium transition-colors hover:border-black">
                {isAuthenticated ? "See all your orders" : "Sign in to see the full order"}
            </button>
            {signingIn && <AuthModal isOpen onClose={() => setSigningIn(false)} storeId={storeId} shopName={shopName} platformName="Fype" />}
        </div>
    );
}
