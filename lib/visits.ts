import { getPreviewMode } from "./editor-preview";

export type VisitEvent = "pageview" | "add_to_cart" | "checkout" | "purchase";

/**
 * Counts this visit for the store's own traffic reports (separate from Meta and GTM, so it needs no consent banner):
 * nothing is kept on the shopper's device, no cookie goes with it, and it says only which step was reached.
 * Never waits, never throws. Theme previews aren't visits.
 */
export function countVisit(storeId: string, event: VisitEvent): void {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (!apiBaseUrl || typeof window === "undefined" || getPreviewMode() !== null) return;
    // keepalive: the call survives the shopper moving on to the next page.
    void fetch(`${apiBaseUrl}/commerce/${storeId}/visits/${event}`, { method: "POST", keepalive: true, credentials: "omit", mode: "no-cors" }).catch(() => {});
}
