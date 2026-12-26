import type { ShopIdentity } from "@/types/storefront";

/**
 * Which tags the storefront loads and whether the cookie banner is needed (Meta step 3, D3 and D10 of
 * docs/meta-integration-plan.md). Server-side: used by both the storefront and the checkout layouts.
 *
 * One Meta Pixel only: the connected Meta Pixel when sales measurement is on, otherwise the Pixel ID pasted in the
 * old Meta Pixel app. Never both, so no event is counted twice.
 */

export const META_PIXEL_ID_PATTERN = /^\d{10,20}$/;
export const GTM_CONTAINER_ID_PATTERN = /^GTM-[A-Z0-9]{4,10}$/;

/** EU, EEA and UK: where "Automatic" shows the cookie banner. */
const CONSENT_COUNTRIES = new Set([
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
    "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB",
]);

export type ConsentMode = "auto" | "on" | "off";

export interface TrackingConfig {
    metaPixelId?: string;
    /** "connected" = the Meta connection's Pixel (the server also sends purchases); "pasted" = the old app's ID. */
    metaPixelSource?: "connected" | "pasted";
    gtmContainerId?: string;
    consentMode: ConsentMode;
    /** The shopper must accept before any tag records anything. */
    consentRequired: boolean;
}

export function resolveTrackingConfig(shop: ShopIdentity | null, opts: { noTags: boolean; country?: string | null }): TrackingConfig {
    const marketing = shop?.settings?.marketing;
    const meta = marketing?.meta;
    const consentMode: ConsentMode = meta?.consent === "on" || meta?.consent === "off" ? meta.consent : "auto";
    const country = (opts.country ?? "").toUpperCase();
    const consentRequired = consentMode === "on" || (consentMode === "auto" && CONSENT_COUNTRIES.has(country));
    // The theme customizer's verified preview loads no tags: its URL carries the preview token, and a merchant's
    // editing isn't store traffic. Nor does an order status page: its URL is the key to that order.
    if (opts.noTags) return { consentMode, consentRequired: false };

    let metaPixelId: string | undefined;
    let metaPixelSource: TrackingConfig["metaPixelSource"];
    if (meta?.signals !== false && meta?.pixelId && META_PIXEL_ID_PATTERN.test(meta.pixelId)) {
        metaPixelId = meta.pixelId;
        metaPixelSource = "connected";
    } else if (marketing?.metaPixel?.enabled && marketing.metaPixel.pixelId && META_PIXEL_ID_PATTERN.test(marketing.metaPixel.pixelId)) {
        metaPixelId = marketing.metaPixel.pixelId;
        metaPixelSource = "pasted";
    }
    const gtm = marketing?.googleTagManager;
    const gtmContainerId = gtm?.enabled && gtm.containerId && GTM_CONTAINER_ID_PATTERN.test(gtm.containerId) ? gtm.containerId : undefined;
    return { metaPixelId, metaPixelSource, gtmContainerId, consentMode, consentRequired };
}
