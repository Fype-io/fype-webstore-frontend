import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

// A store page at /<slug>: shown, a real 404 when the backend says there is none (hidden pages answer the same), and
// neither of those when the backend can't be asked.

vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue({ get: (key: string) => (key === "host" ? "shop.example.com" : null) }) }));
vi.mock("next/navigation", () => ({
    notFound: vi.fn(() => {
        throw new Error("NOT FOUND 404");
    }),
}));
vi.mock("@/lib/theme", () => ({
    resolveThemeSlug: () => "spark",
    loadTheme: vi.fn().mockResolvedValue({
        Header: ({ navItems }: { navItems: { href: string }[] }) => <header>{navItems.map((item) => item.href).join(" ")}</header>,
        Footer: () => <footer>shop footer</footer>,
        DynamicPage: ({ title, content }: { title: string; content: string }) => <main>{title}: {content}</main>,
    }),
}));
vi.mock("@/components/shared/ShopNotFound", () => ({ default: () => "shop not found" }));

import { getPageBySlug } from "@/lib/storefront-api";
import PageNotFound from "../(storefront)/[slug]/not-found";
import CmsPage, { generateMetadata } from "../(storefront)/[slug]/page";
import { PageShell } from "../(storefront)/[slug]/PageShell";

const fetchMock = vi.fn();
let pageAnswer: () => Promise<{ status: number; body?: unknown }>;
const visible = { title: "About", slug: "about", content: "Our story", status: "visible", isActive: true, pageType: "generic" };

beforeEach(() => {
    vi.stubEnv("API_BASE_URL", "https://api.test");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.test");
    fetchMock.mockReset().mockImplementation(async (url: string) => {
        const answer = url.includes("/pages/slug/")
            ? await pageAnswer()
            : {
                  status: 200,
                  body: url.includes("/by-domain")
                      ? { data: { shop: { shopId: "s1", shopName: "Shop" } } }
                      : url.includes("/theme/storefront")
                        ? { data: { theme: { templateId: "spark" } } }
                        : { data: { pages: [visible] } },
              };
        return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
    });
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

const props = { params: Promise.resolve({ slug: "about" }) };

/** Renders an async server component whose root is the (async) PageShell. */
async function html(element: ReactElement<{ children: React.ReactNode }>) {
    expect(element.type).toBe(PageShell);
    return renderToStaticMarkup(await PageShell(element.props));
}

describe("a store page", () => {
    it("shows a visible page inside the shop's header and footer", async () => {
        pageAnswer = async () => ({ status: 200, body: { data: { page: visible } } });
        const out = await html((await CmsPage(props)) as never);
        expect(out).toContain("About: Our story");
        expect(out).toContain("/about");
        expect(out).toContain("shop footer");
        expect((await generateMetadata(props)).title).toBe("About - Shop");
    });

    it("no such page, or a hidden one: a real 404, without its title", async () => {
        pageAnswer = async () => ({ status: 404 });
        await expect(CmsPage(props)).rejects.toThrow("NOT FOUND 404");
        expect((await generateMetadata(props)).title).toBe("Shop");
        const out = await html(PageNotFound() as never);
        expect(out).toContain("Page not found");
        expect(out).toContain("shop footer");
    });

    it.each([
        ["the backend answers with an error", async () => ({ status: 502 })],
        ["the backend can't be reached", async () => { throw new Error("network"); }],
    ])("%s: asks to try again, not a 404", async (_name, answer) => {
        pageAnswer = answer as typeof pageAnswer;
        const out = await html((await CmsPage(props)) as never);
        expect(out).toContain("This page couldn&#x27;t load. Please try again.");
        expect((await generateMetadata(props)).title).toBe("Shop");
        await expect(getPageBySlug("https://api.test", "s1", "about")).rejects.toThrow();
    });
});
