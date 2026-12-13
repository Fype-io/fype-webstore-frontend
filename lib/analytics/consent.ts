/**
 * The shopper's cookie choice (Meta step 3, D10). Kept in a first-party cookie for 180 days. `required` comes from
 * the server (window.__fypeConsentRequired, set before any tag loads): only then does a missing choice block tags.
 */

export const CONSENT_COOKIE = "fype_consent";
const MAX_AGE_S = 180 * 24 * 3600;

export type ConsentChoice = "granted" | "denied";

declare global {
    interface Window {
        __fypeConsentRequired?: boolean;
    }
}

export function readConsent(): ConsentChoice | null {
    if (typeof document === "undefined") return null;
    const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=(granted|denied)`));
    return (m?.[1] as ConsentChoice | undefined) ?? null;
}

export function writeConsent(choice: ConsentChoice): void {
    document.cookie = `${CONSENT_COOKIE}=${choice}; Max-Age=${MAX_AGE_S}; Path=/; SameSite=Lax`;
}

export const consentRequired = (): boolean => typeof window !== "undefined" && window.__fypeConsentRequired === true;

/** Whether tags may record anything now. */
export function canTrack(): boolean {
    if (typeof window === "undefined") return false;
    return !consentRequired() || readConsent() === "granted";
}

/** What an order records about consent (the server-side Purchase follows it). */
export function orderConsent(): "granted" | "denied" | "not_required" {
    if (!consentRequired()) return "not_required";
    return readConsent() === "granted" ? "granted" : "denied";
}
