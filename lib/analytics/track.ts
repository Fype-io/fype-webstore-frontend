import { canTrack, orderConsent } from "./consent";

/**
 * One place that records shopper actions (Meta step 3): to the store's Meta Pixel (fbq) and to Google Tag
 * Manager's dataLayer. Does nothing on the server, before the tags load, or when the shopper hasn't accepted
 * cookies where the banner is required. Content ids are catalog item ids: the variant id, else the product id.
 */

export type TrackEvent = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase";

export interface TrackData {
    value?: number;
    currency?: string;
    content_ids?: string[];
    content_type?: "product";
    contents?: Array<{ id: string; quantity: number; item_price?: number }>;
    num_items?: number;
    order_id?: string;
}

type Fbq = (...args: unknown[]) => void;
declare global {
    interface Window {
        fbq?: Fbq;
        dataLayer?: unknown[];
    }
}

let storeCurrency: string | undefined;
/** The store's currency, used when an event doesn't say (set once by the tags component). */
export function setTrackingCurrency(currency: string | null | undefined): void {
    storeCurrency = currency ? currency.toUpperCase() : undefined;
}

const GTM_EVENT: Record<TrackEvent, string> = {
    PageView: "page_view",
    ViewContent: "view_item",
    AddToCart: "add_to_cart",
    InitiateCheckout: "begin_checkout",
    Purchase: "purchase",
};

export function track(event: TrackEvent, data: TrackData = {}, opts: { eventID?: string } = {}): void {
    if (typeof window === "undefined" || !canTrack()) return;
    if (event !== "PageView" && !data.currency && storeCurrency) data = { ...data, currency: storeCurrency };
    try {
        if (window.fbq) {
            if (event === "PageView") window.fbq("track", "PageView");
            else window.fbq("track", event, data, opts.eventID ? { eventID: opts.eventID } : undefined);
        }
        if (Array.isArray(window.dataLayer) && event !== "PageView") {
            window.dataLayer.push({ ecommerce: null });
            window.dataLayer.push({
                event: GTM_EVENT[event],
                ...(opts.eventID ? { event_id: opts.eventID } : {}),
                ecommerce: {
                    currency: data.currency,
                    value: data.value,
                    ...(data.order_id ? { transaction_id: data.order_id } : {}),
                    items: (data.contents ?? (data.content_ids ?? []).map((id) => ({ id, quantity: 1 }))).map((c) => ({
                        item_id: c.id,
                        quantity: c.quantity,
                        ...("item_price" in c && c.item_price !== undefined ? { price: c.item_price } : {}),
                    })),
                },
            });
        }
    } catch {
        // tracking never breaks the page
    }
}

/** The same event id the server uses for its Purchase, so Meta counts the sale once. */
export const purchaseEventId = (orderId: string): string => `purchase-${orderId}`;

// ── Landing details, kept for the order (the server-side Purchase matches the browser with them) ─────────────

const LANDING_KEY = "fype_landing_v1";
const UTM_KEYS = ["source", "medium", "campaign", "content", "term"] as const;

interface Landing {
    utm?: Partial<Record<(typeof UTM_KEYS)[number], string>>;
    fbclid?: string;
    at: number;
}

/** Called on every page view: remembers the first landing of the visit that carried campaign tags or a Meta click id. */
export function rememberLanding(href: string, now = Date.now()): void {
    try {
        const url = new URL(href);
        const utm: Landing["utm"] = {};
        for (const k of UTM_KEYS) {
            const v = url.searchParams.get(`utm_${k}`);
            if (v) utm[k] = v.slice(0, 150);
        }
        const fbclid = url.searchParams.get("fbclid") ?? undefined;
        if (!Object.keys(utm).length && !fbclid) return;
        sessionStorage.setItem(LANDING_KEY, JSON.stringify({ ...(Object.keys(utm).length ? { utm } : {}), ...(fbclid ? { fbclid } : {}), at: now }));
    } catch {
        // storage unavailable
    }
}

const cookie = (name: string): string | undefined => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : undefined;
};

/** What checkout sends with the order (see the backend's orderTracking.utils.ts). */
export function orderTrackingPayload(): {
    fbp?: string;
    fbc?: string;
    eventSourceUrl?: string;
    utm?: Landing["utm"];
    consent: "granted" | "denied" | "not_required";
} {
    if (typeof window === "undefined") return { consent: "not_required" };
    let landing: Landing | null = null;
    try {
        landing = JSON.parse(sessionStorage.getItem(LANDING_KEY) ?? "null") as Landing | null;
    } catch {
        landing = null;
    }
    const consent = orderConsent();
    const allowed = consent !== "denied";
    const fbp = allowed ? cookie("_fbp") : undefined;
    // Meta's click cookie; built from the landing's fbclid when the Pixel hasn't set it (yet).
    const fbc = allowed ? cookie("_fbc") ?? (landing?.fbclid ? `fb.1.${landing.at}.${landing.fbclid}` : undefined) : undefined;
    return {
        ...(fbp ? { fbp } : {}),
        ...(fbc ? { fbc } : {}),
        eventSourceUrl: window.location.href.split("#")[0],
        ...(landing?.utm ? { utm: landing.utm } : {}),
        consent,
    };
}

/** AddToCart from the cart the API returned after adding: the line's price, so every add-to-cart button reports the same. */
export function trackAddToCart(
    cart: { items?: Array<{ productId: string; variantId?: string; price: number }> } | null | undefined,
    added: { productId: string; variantId?: string; quantity: number }
): void {
    const line = cart?.items?.find((i) => i.productId === added.productId && (i.variantId ?? undefined) === (added.variantId ?? undefined));
    const id = added.variantId || added.productId;
    const price = Number(line?.price ?? 0);
    track("AddToCart", {
        content_ids: [id],
        content_type: "product",
        contents: [{ id, quantity: added.quantity, item_price: price }],
        value: Math.round(price * added.quantity * 100) / 100,
    });
}
