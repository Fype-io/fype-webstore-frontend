// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api-base-url", () => ({ getApiBaseUrl: vi.fn().mockResolvedValue("https://api.test/api/v1") }));
vi.mock("@/lib/storefront-token-secret", () => ({ getStorefrontTokenSecret: vi.fn() }));

import { POST } from "../api/storefront-unlock/route";
import { getStorefrontTokenSecret } from "@/lib/storefront-token-secret";
import { isValidUnlockCookie } from "@/lib/storefront-gate";
import { verifyToken } from "@/lib/signed-token";

const SECRET = "test-storefront-token-secret-0123456789abcdef";

const unlockRequest = (password = "letmein", headers: Record<string, string> = {}) =>
    new NextRequest("https://mystore.fypestore.com/api/storefront-unlock", {
        method: "POST",
        headers: { host: "mystore.fypestore.com", "content-type": "application/json", ...headers },
        body: JSON.stringify({ password }),
    });

describe("POST /api/storefront-unlock", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.mocked(getStorefrontTokenSecret).mockResolvedValue(SECRET);
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("sets a signed unlock cookie, not the bare shop id", async () => {
        fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true, data: { shopId: "STORE-1" } }), { status: 200 }));

        const res = await POST(unlockRequest());

        expect(res.status).toBe(200);
        const value = res.cookies.get("sf_storefront_unlocked")?.value;
        expect(value).toBeDefined();
        expect(value).not.toBe("STORE-1");
        expect(await isValidUnlockCookie(value, "STORE-1", SECRET)).toBe(true);
        expect(await isValidUnlockCookie(value, "STORE-2", SECRET)).toBe(false);
    });

    it("sets no cookie for a wrong password", async () => {
        fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: false, message: "Incorrect password" }), { status: 401 }));

        const res = await POST(unlockRequest());

        expect(res.status).toBe(401);
        expect(res.cookies.get("sf_storefront_unlocked")).toBeUndefined();
    });

    it("a wrong password says so (the backend's own INVALID_PASSWORD message)", async () => {
        fetchMock.mockResolvedValue(
            new Response(JSON.stringify({ success: false, code: "INVALID_PASSWORD", message: "Incorrect password" }), { status: 401 })
        );
        const res = await POST(unlockRequest());
        expect(await res.json()).toEqual({ success: false, message: "Incorrect password" });
    });

    it("sends Commerce the shopper's address, signed and valid for a minute", async () => {
        fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
        await POST(unlockRequest("x", { "cf-connecting-ip": "203.0.113.7", "x-storefront-visitor": "made-up" }));
        const token = fetchMock.mock.calls[0]![1].headers["x-storefront-visitor"];
        const claims = await verifyToken(token, SECRET);
        expect(claims).toMatchObject({ typ: "storefront_visitor", ip: "203.0.113.7" });
        expect(claims!.exp - Date.now() / 1000).toBeLessThanOrEqual(60);

        await POST(unlockRequest("x", { "x-storefront-visitor": "made-up" }));
        expect(fetchMock.mock.calls[1]![1].headers).not.toHaveProperty("x-storefront-visitor");
    });

    it("too many tries: a 429 that says how long to wait", async () => {
        const message = "Too many tries. Please try again in 15 minutes.";
        fetchMock.mockResolvedValue(
            new Response(JSON.stringify({ success: false, code: "RATE_LIMITED", message, data: { retryAfter: 890 } }), { status: 429 })
        );
        const res = await POST(unlockRequest());
        expect(res.status).toBe(429);
        expect(await res.json()).toEqual({ success: false, message });
        expect(res.cookies.get("sf_storefront_unlocked")).toBeUndefined();
    });

    it("a backend fault never shows its own text", async () => {
        fetchMock.mockResolvedValue(
            new Response(JSON.stringify({ success: false, message: "MongoServerError: connection closed" }), { status: 500 })
        );
        const res = await POST(unlockRequest());
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ success: false, message: "This store can't be opened right now. Please try again later." });
    });

    it("refuses without a secret, before checking the password", async () => {
        vi.mocked(getStorefrontTokenSecret).mockResolvedValue(null);

        const res = await POST(unlockRequest());

        expect(res.status).toBe(500);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(res.cookies.get("sf_storefront_unlocked")).toBeUndefined();
    });
});
