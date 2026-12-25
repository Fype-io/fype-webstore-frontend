// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countVisit } from "../visits";

const send = vi.fn();
beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example/api/v1");
    send.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", send);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
});

describe("countVisit", () => {
    it("says which store and which step, with no cookies and nothing about the shopper", () => {
        countVisit("STORE-1", "add_to_cart");
        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith("https://api.example/api/v1/commerce/STORE-1/visits/add_to_cart", {
            method: "POST", keepalive: true, credentials: "omit", mode: "no-cors",
        });
        expect(localStorage.length + sessionStorage.length + document.cookie.length).toBe(0);
    });

    it("counts nothing in a theme preview", () => {
        window.history.replaceState(null, "", "/?embedPreview=1");
        countVisit("STORE-1", "pageview");
        expect(send).not.toHaveBeenCalled();
    });

    it("never disturbs the page when the call fails", async () => {
        send.mockRejectedValue(new TypeError("offline"));
        expect(() => countVisit("STORE-1", "pageview")).not.toThrow();
        await Promise.resolve();
    });
});
