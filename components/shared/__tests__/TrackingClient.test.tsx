import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import TrackingClient from "../TrackingClient";

// Meta step 3: the cookie banner.

const clearCookies = () => {
    for (const c of document.cookie.split(";")) document.cookie = `${c.split("=")[0].trim()}=; Max-Age=0; Path=/`;
};

describe("cookie banner", () => {
    const fbq = vi.fn();
    beforeEach(() => { clearCookies(); fbq.mockClear(); window.fbq = fbq; window.dataLayer = []; window.__fypeConsentRequired = true; });

    it("is not shown where no banner is needed, or when the store has no tags", () => {
        const { rerender } = render(<TrackingClient hasTags consentRequired={false} currency="INR" />);
        expect(screen.queryByText(/We use cookies/)).not.toBeInTheDocument();
        rerender(<TrackingClient hasTags={false} consentRequired currency="INR" />);
        expect(screen.queryByText(/We use cookies/)).not.toBeInTheDocument();
    });

    it("Accept grants consent to the Pixel and GTM, records the page and goes away", async () => {
        render(<TrackingClient hasTags consentRequired currency="INR" />);
        expect(await screen.findByText("We use cookies to measure our ads and improve your shopping.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Accept" }));
        expect(fbq).toHaveBeenCalledWith("consent", "grant");
        expect(fbq).toHaveBeenCalledWith("track", "PageView");
        expect(window.dataLayer).toContainEqual(["consent", "update", expect.objectContaining({ ad_storage: "granted" })]);
        expect(document.cookie).toContain("fype_consent=granted");
        expect(screen.queryByText(/We use cookies/)).not.toBeInTheDocument();
    });

    it("Decline records nothing and is remembered", async () => {
        render(<TrackingClient hasTags consentRequired currency="INR" />);
        await userEvent.click(await screen.findByRole("button", { name: "Decline" }));
        expect(fbq).not.toHaveBeenCalled();
        expect(document.cookie).toContain("fype_consent=denied");
    });

    it("is not shown again once the shopper chose", () => {
        document.cookie = "fype_consent=denied; Path=/";
        render(<TrackingClient hasTags consentRequired currency="INR" />);
        expect(screen.queryByText(/We use cookies/)).not.toBeInTheDocument();
    });
});
