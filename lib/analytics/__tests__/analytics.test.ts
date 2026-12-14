import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveTrackingConfig } from "../tracking-config";
import { canTrack, orderConsent, writeConsent, CONSENT_COOKIE } from "../consent";
import { orderTrackingPayload, purchaseEventId, rememberLanding, setTrackingCurrency, track, trackAddToCart } from "../track";
import type { ShopIdentity } from "@/types/storefront";

// Meta step 3: one Pixel, the cookie banner rules, and what each event records.

const shop = (marketing: NonNullable<ShopIdentity["settings"]>["marketing"]): ShopIdentity =>
    ({ shopId: "S1", shopName: "YB", isActive: true, settings: { marketing } }) as ShopIdentity;

const clearCookies = () => {
    for (const c of document.cookie.split(";")) document.cookie = `${c.split("=")[0].trim()}=; Max-Age=0; Path=/`;
};

describe("resolveTrackingConfig", () => {
    it("uses the connected Meta Pixel when sales measurement is on, never both Pixels", () => {
        const c = resolveTrackingConfig(shop({ metaPixel: { enabled: true, pixelId: "1111111111" }, meta: { pixelId: "2222222222", signals: true } }), { editorPreview: false });
        expect(c).toMatchObject({ metaPixelId: "2222222222", metaPixelSource: "connected" });
    });

    it("falls back to the pasted Pixel ID (old Meta Pixel app) when not connected or sales measurement is off", () => {
        expect(resolveTrackingConfig(shop({ metaPixel: { enabled: true, pixelId: "1111111111" } }), { editorPreview: false }))
            .toMatchObject({ metaPixelId: "1111111111", metaPixelSource: "pasted" });
        expect(resolveTrackingConfig(shop({ metaPixel: { enabled: true, pixelId: "1111111111" }, meta: { pixelId: "2222222222", signals: false } }), { editorPreview: false }))
            .toMatchObject({ metaPixelId: "1111111111", metaPixelSource: "pasted" });
    });

    it("loads nothing invalid, nothing switched off, and nothing in the theme editor preview", () => {
        expect(resolveTrackingConfig(shop({ metaPixel: { enabled: true, pixelId: "abc" }, googleTagManager: { enabled: true, containerId: "bad" } }), { editorPreview: false }))
            .toMatchObject({ metaPixelId: undefined, gtmContainerId: undefined });
        expect(resolveTrackingConfig(shop({ metaPixel: { enabled: false, pixelId: "1111111111" } }), { editorPreview: false }).metaPixelId).toBeUndefined();
        expect(resolveTrackingConfig(shop({ meta: { pixelId: "2222222222" }, googleTagManager: { enabled: true, containerId: "GTM-ABC123" } }), { editorPreview: true }))
            .toEqual({ consentMode: "auto", consentRequired: false });
    });

    it("banner: Automatic only in the EU, EEA and UK; Always show; Don't show", () => {
        const m = (consent?: "auto" | "on" | "off") => shop({ meta: { pixelId: "2222222222", consent } });
        expect(resolveTrackingConfig(m("auto"), { editorPreview: false, country: "DE" }).consentRequired).toBe(true);
        expect(resolveTrackingConfig(m("auto"), { editorPreview: false, country: "gb" }).consentRequired).toBe(true);
        expect(resolveTrackingConfig(m("auto"), { editorPreview: false, country: "IN" }).consentRequired).toBe(false);
        expect(resolveTrackingConfig(m(undefined), { editorPreview: false, country: null }).consentRequired).toBe(false);
        expect(resolveTrackingConfig(m("on"), { editorPreview: false, country: "IN" }).consentRequired).toBe(true);
        expect(resolveTrackingConfig(m("off"), { editorPreview: false, country: "FR" }).consentRequired).toBe(false);
    });
});

describe("consent", () => {
    beforeEach(() => { clearCookies(); window.__fypeConsentRequired = undefined; });

    it("tracks freely where no banner is needed", () => {
        expect(canTrack()).toBe(true);
        expect(orderConsent()).toBe("not_required");
    });

    it("waits for Accept where the banner is needed, and remembers the choice", () => {
        window.__fypeConsentRequired = true;
        expect(canTrack()).toBe(false);
        expect(orderConsent()).toBe("denied");
        writeConsent("granted");
        expect(document.cookie).toContain(`${CONSENT_COOKIE}=granted`);
        expect(canTrack()).toBe(true);
        expect(orderConsent()).toBe("granted");
        writeConsent("denied");
        expect(canTrack()).toBe(false);
    });
});

describe("track", () => {
    const fbq = vi.fn();
    beforeEach(() => {
        clearCookies();
        window.__fypeConsentRequired = undefined;
        fbq.mockClear();
        window.fbq = fbq;
        window.dataLayer = [];
        setTrackingCurrency("aed");
    });

    it("sends events to the Pixel (with the event id) and to GTM, filling in the store currency", () => {
        track("Purchase", { value: 10, content_ids: ["V1"], contents: [{ id: "V1", quantity: 1, item_price: 10 }], order_id: "O1" }, { eventID: purchaseEventId("O1") });
        expect(fbq).toHaveBeenCalledWith("track", "Purchase", expect.objectContaining({ value: 10, currency: "AED" }), { eventID: "purchase-O1" });
        expect(window.dataLayer).toContainEqual(expect.objectContaining({ event: "purchase", event_id: "purchase-O1", ecommerce: expect.objectContaining({ transaction_id: "O1", currency: "AED" }) }));
    });

    it("PageView goes to the Pixel only", () => {
        track("PageView");
        expect(fbq).toHaveBeenCalledWith("track", "PageView");
        expect(window.dataLayer).toEqual([]);
    });

    it("records nothing before Accept where the banner is needed", () => {
        window.__fypeConsentRequired = true;
        track("AddToCart", { value: 5 });
        expect(fbq).not.toHaveBeenCalled();
        expect(window.dataLayer).toEqual([]);
    });

    it("AddToCart takes the line price from the cart the API returned", () => {
        trackAddToCart({ items: [{ productId: "P1", variantId: "V1", price: 120 }, { productId: "P2", price: 5 }] }, { productId: "P1", variantId: "V1", quantity: 2 });
        expect(fbq).toHaveBeenCalledWith("track", "AddToCart", expect.objectContaining({ content_ids: ["V1"], value: 240, contents: [{ id: "V1", quantity: 2, item_price: 120 }] }), undefined);
    });
});

describe("orderTrackingPayload", () => {
    beforeEach(() => { clearCookies(); sessionStorage.clear(); window.__fypeConsentRequired = undefined; });

    it("sends Meta's cookies, the page address and the first landing's campaign tags", () => {
        document.cookie = "_fbp=fb.1.1765400000000.42; Path=/";
        rememberLanding("https://yb.test.fypestore.com/?utm_source=facebook&utm_campaign=C1&fbclid=IwAR1", 1765400000000);
        rememberLanding("https://yb.test.fypestore.com/products/x"); // no tags: keeps the first landing
        const p = orderTrackingPayload();
        expect(p).toMatchObject({ fbp: "fb.1.1765400000000.42", fbc: "fb.1.1765400000000.IwAR1", utm: { source: "facebook", campaign: "C1" }, consent: "not_required" });
        expect(p.eventSourceUrl).toMatch(/^http/);
    });

    it("sends no Meta cookies when the shopper declined", () => {
        window.__fypeConsentRequired = true;
        writeConsent("denied");
        document.cookie = "_fbp=fb.1.1765400000000.42; Path=/";
        const p = orderTrackingPayload();
        expect(p.fbp).toBeUndefined();
        expect(p.consent).toBe("denied");
    });
});
