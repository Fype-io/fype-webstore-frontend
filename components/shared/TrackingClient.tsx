"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { readConsent, writeConsent, type ConsentChoice } from "@/lib/analytics/consent";
import { rememberLanding, setTrackingCurrency, track } from "@/lib/analytics/track";

/**
 * PageView on every route change after the first (the Pixel's own script records the first page), the visit's
 * landing details for the order, and the cookie banner when the store needs one.
 */
export default function TrackingClient({ hasTags, consentRequired, currency }: { hasTags: boolean; consentRequired: boolean; currency: string | null }) {
    setTrackingCurrency(currency);
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const first = useRef(true);
    // The saved choice is read in the browser only (undefined while rendering on the server, so no banner flashes).
    const saved = useSyncExternalStore(noSubscription, readConsent, () => undefined);
    const [decided, setDecided] = useState<ConsentChoice | null>(null);
    const choice = decided ?? saved;

    useEffect(() => {
        rememberLanding(window.location.href);
        if (first.current) {
            first.current = false;
            return;
        }
        track("PageView");
    }, [pathname, searchParams]);

    const decide = (c: ConsentChoice) => {
        writeConsent(c);
        setDecided(c);
        if (c === "granted") {
            window.fbq?.("consent", "grant");
            window.dataLayer?.push(["consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" }]);
            track("PageView");
        }
    };

    if (!consentRequired || !hasTags || choice !== null) return null;
    return <ConsentBanner onDecide={decide} />;
}

const noSubscription = () => () => {};

export function ConsentBanner({ onDecide }: { onDecide: (c: ConsentChoice) => void }) {
    return (
        <div
            role="dialog"
            aria-label="Cookies"
            className="fixed inset-x-3 bottom-3 z-[1000] mx-auto flex max-w-xl flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-800 shadow-lg sm:flex-row sm:items-center"
        >
            <p className="flex-1">We use cookies to measure our ads and improve your shopping.</p>
            <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => onDecide("denied")} className="rounded-full border border-gray-300 px-4 py-2 font-medium hover:bg-gray-50">
                    Decline
                </button>
                <button type="button" onClick={() => onDecide("granted")} className="rounded-full bg-black px-4 py-2 font-medium text-white hover:bg-gray-800">
                    Accept
                </button>
            </div>
        </div>
    );
}
