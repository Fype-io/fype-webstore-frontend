// Logs how long each API call a page waits on takes, so slow page starts can be traced (`wrangler tail`).
// Only the route's shape is logged: ids, slugs, codes and the query (which carries the visited domain) are left out.
const ROUTE_WORDS = new Set([
    "api", "v1", "commerce", "shops", "by-domain", "stores", "theme", "storefront", "pages", "public", "slug",
    "new-in", "best-seller", "products", "collections", "storefront-products", "collection-groups", "categories", "product",
]);

export function routeShape(url: string): string {
    const path = url.replace(/^[a-z]+:\/\/[^/]*/i, "").split(/[?#]/)[0];
    return path.split("/").map((part) => (!part || ROUTE_WORDS.has(part) ? part : ":id")).join("/");
}

export async function timedFetch(url: string, init?: RequestInit): Promise<Response> {
    const startedAt = Date.now();
    let status: number | "failed" = "failed";
    try {
        const res = await fetch(url, init);
        status = res.status;
        return res;
    } finally {
        console.log(`[timing] ${routeShape(url)} ${Date.now() - startedAt}ms ${status}`);
    }
}
