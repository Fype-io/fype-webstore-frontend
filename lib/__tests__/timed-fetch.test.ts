import { afterEach, describe, expect, it, vi } from "vitest";
import { routeShape, timedFetch } from "@/lib/timed-fetch";

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("routeShape", () => {
    it("keeps the route's words and hides ids, slugs and the query", () => {
        expect(routeShape("https://api.example.com/api/v1/commerce/shops/by-domain?domain=shop.example.com")).toBe(
            "/api/v1/commerce/shops/by-domain"
        );
        expect(routeShape("https://api.example.com/api/v1/commerce/STORE-abc/pages/slug/about-us")).toBe(
            "/api/v1/commerce/:id/pages/slug/:id"
        );
        expect(routeShape("https://api.example.com/api/v1/commerce/STORE-abc/order-status/s3cretC0de")).toBe(
            "/api/v1/commerce/:id/:id/:id"
        );
    });
});

describe("timedFetch", () => {
    it("returns the response as it is and logs the route, time and status", async () => {
        const response = new Response("{}", { status: 201 });
        const fetchMock = vi.fn().mockResolvedValue(response);
        vi.stubGlobal("fetch", fetchMock);
        const log = vi.spyOn(console, "log").mockImplementation(() => {});

        const init = { cache: "no-store" as const };
        await expect(timedFetch("https://a.test/api/v1/commerce/STORE-1/new-in?limit=4", init)).resolves.toBe(response);

        expect(fetchMock).toHaveBeenCalledWith("https://a.test/api/v1/commerce/STORE-1/new-in?limit=4", init);
        expect(log.mock.calls[0][0]).toMatch(/^\[timing\] \/api\/v1\/commerce\/:id\/new-in \d+ms 201$/);
    });

    it("logs a failed call and passes the error on", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
        const log = vi.spyOn(console, "log").mockImplementation(() => {});

        await expect(timedFetch("https://a.test/api/v1/commerce/shops/by-domain")).rejects.toThrow("down");

        expect(log.mock.calls[0][0]).toMatch(/failed$/);
    });
});
