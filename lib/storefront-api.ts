import { cache } from "react";
import { getApiBaseUrl } from "@/lib/api-base-url";
import type {
    Category,
    CollectionGroupDetail,
    CollectionSummary,
    CollectionTile,
    Page,
    PageDetail,
    PaginationMeta,
    ProductDetail,
    ProductSortBy,
    ProductVariant,
    ShopIdentity,
    StorefrontProduct,
    ThemeCustomization,
    VariantOptions,
} from "@/types/storefront";
import { timedFetch } from "@/lib/timed-fetch";
import { headers } from "next/headers";
import { SHOP_HEADER, readShopHeader } from "@/lib/shop-header";
import { getStorefrontTokenSecret } from "@/lib/storefront-token-secret";

export { getApiBaseUrl };

// Store-wide data (theme, nav, catalog) — same for every visitor of a store,
// so these are safe to call from Server Components and let Next's fetch cache handle freshness.
// That cache is shared by every visitor (R2 + Cache API, open-next.config.ts), keyed by URL:
// never call these for anything user-specific (cart, auth) — that stays client-side (Phase 2),
// and never add a per-user header to fetchJson.
// The revalidate windows below are how long an edit can take to show, plus one view (the
// expired copy is served once while it refreshes); nothing older than 10 minutes is ever
// shown (lib/cache/max-age-incremental-cache.ts).
//
// Revalidation windows (Phase 7 review, 2026-07-28): split by how often each
// data type actually changes, not one flat window for everything. These are
// reasoned defaults based on data volatility, not tuned against real traffic
// (no production usage data exists yet) — revisit once real merchant/visitor
// patterns are known. All still short enough that a merchant edit is visible
// within a few requests; the split just avoids over-fetching rarely-changing
// data (shop settings, nav links, categories) at the same rate as things that
// churn with normal store activity (new-in/best-sellers, PDP stock/price).
const REVALIDATE_SECONDS = 60; // default, used for anything not called out below
const PAGES_REVALIDATE = 300; // nav/footer CMS links — rarely change
const CATEGORY_REVALIDATE = 300; // category list/art — rarely changes
const PRODUCT_DETAIL_REVALIDATE = 30; // PDP — stock/price accuracy matters most right at the purchase decision

class RequestFailed extends Error {
    constructor(readonly status: number, url: string) {
        super(`Request failed (${status}): ${url}`);
    }
}

// One backend call per URL per request. The layout, the page and each one's
// generateMetadata all ask for the same store, theme and catalog data; on the
// deployed Worker nothing merged those calls (measured 2026-11-12: 19 API calls
// for one home page view, 8 with cache()). React's cache() lasts one server
// request only, so data is exactly as fresh as before and nothing is shared
// between requests or stores. The results are shared objects: don't mutate them.
async function fetchJsonUncached<T>(url: string, revalidateSeconds: number = REVALIDATE_SECONDS): Promise<T> {
    const res = await timedFetch(url, {
        headers: { "Content-Type": "application/json" },
        next: { revalidate: revalidateSeconds },
    });
    if (!res.ok) throw new RequestFailed(res.status, url);
    return res.json() as Promise<T>;
}

const fetchJson = cache(fetchJsonUncached) as typeof fetchJsonUncached;

// The middleware's lookup of this same request, when it could pass it on.
async function shopFromMiddleware(domain: string): Promise<ShopIdentity | null> {
    try {
        const token = (await headers()).get(SHOP_HEADER);
        if (!token) return null;
        const secret = await getStorefrontTokenSecret();
        return secret ? await readShopHeader(token, domain, secret) : null;
    } catch {
        return null;
    }
}

async function getShopByDomainUncached(apiBaseUrl: string, domain: string): Promise<ShopIdentity | null> {
    const passedOn = await shopFromMiddleware(domain);
    if (passedOn) return passedOn;
    try {
        // Publish state is a live access control bit — do not serve a 5-minute
        // cached "store is live" after the merchant switches to development.
        const res = await timedFetch(
            `${apiBaseUrl}/commerce/shops/by-domain?domain=${encodeURIComponent(domain)}`,
            { headers: { "Content-Type": "application/json" }, cache: "no-store" }
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { data?: { shop?: ShopIdentity } };
        return json.data?.shop ?? null;
    } catch {
        return null;
    }
}

// Still uncached between requests (cache: "no-store"); cache() only merges the
// repeat calls within one request.
export const getShopByDomain = cache(getShopByDomainUncached);

async function getThemeUncached(apiBaseUrl: string, storeId: string): Promise<ThemeCustomization | null> {
    try {
        // Theme edits must be visible immediately in the storefront/editor
        // preview. Using the shared ISR helper here could serve the previous
        // theme for up to 60 seconds after a successful save.
        const res = await timedFetch(
            `${apiBaseUrl}/commerce/stores/${storeId}/theme/storefront`,
            { headers: { "Content-Type": "application/json" }, cache: "no-store" }
        );
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const json = (await res.json()) as { data: { theme: ThemeCustomization } };
        return json.data.theme;
    } catch {
        return null;
    }
}

export const getTheme = cache(getThemeUncached);

export async function getPagesByLocation(
    apiBaseUrl: string,
    storeId: string,
    location: "navigation" | "footer"
): Promise<Page[]> {
    try {
        const json = await fetchJson<{ data: { pages: Page[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/pages/public?location=${location}`,
            PAGES_REVALIDATE
        );
        return json.data.pages ?? [];
    } catch {
        return [];
    }
}

export async function getAllPages(apiBaseUrl: string, storeId: string): Promise<Page[]> {
    try {
        const json = await fetchJson<{ data: { pages: Page[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/pages/public`,
            PAGES_REVALIDATE
        );
        return json.data.pages ?? [];
    } catch {
        return [];
    }
}

export async function getNewInCollection(
    apiBaseUrl: string,
    storeId: string,
    limit = 4
): Promise<StorefrontProduct[]> {
    try {
        const json = await fetchJson<{ data: { data: StorefrontProduct[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/new-in?limit=${limit}`
        );
        return json.data.data ?? [];
    } catch {
        return [];
    }
}

export async function getBestSellers(
    apiBaseUrl: string,
    storeId: string,
    limit = 4
): Promise<StorefrontProduct[]> {
    try {
        const json = await fetchJson<{ data: { data: StorefrontProduct[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/best-seller?limit=${limit}`
        );
        return json.data.data ?? [];
    } catch {
        return [];
    }
}

// Real products for Spark's Featured Collection section — resolved
// server-side (manual list or automated rule match) by
// CollectionController.fetchCollectionStorefrontProducts, already shaped as
// StorefrontProduct (same shape as getNewInCollection/getBestSellers).
export async function getCollectionProducts(
    apiBaseUrl: string,
    storeId: string,
    collectionId: string,
    limit = 4
): Promise<StorefrontProduct[]> {
    if (!collectionId) return [];
    try {
        const json = await fetchJson<{ data: { products: StorefrontProduct[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/products/collections/${collectionId}/storefront-products?limit=${limit}`
        );
        return json.data.products ?? [];
    } catch {
        return [];
    }
}

// Like getCollectionProducts, plus how many products a shopper could see in
// the collection in all, so Featured Collection knows whether to offer "View all".
export async function getCollectionProductsWithTotal(
    apiBaseUrl: string,
    storeId: string,
    collectionId: string,
    limit = 4
): Promise<{ products: StorefrontProduct[]; total: number }> {
    if (!collectionId) return { products: [], total: 0 };
    try {
        const json = await fetchJson<{ data: { products: StorefrontProduct[]; total?: number } }>(
            `${apiBaseUrl}/commerce/${storeId}/products/collections/${collectionId}/storefront-products?limit=${limit}`
        );
        const products = json.data.products ?? [];
        return { products, total: json.data.total ?? products.length };
    } catch {
        return { products: [], total: 0 };
    }
}

// One collection by its real _id — used to resolve Spark's Collection List
// section (a merchant-picked set of collection_ids) into real tile data
// (name + thumbnailUrl). Public endpoint, same as every other storefront
// read here.
export async function getCollectionById(apiBaseUrl: string, storeId: string, collectionId: string): Promise<CollectionSummary | null> {
    try {
        const json = await fetchJson<{ data: { collection: CollectionSummary } }>(`${apiBaseUrl}/commerce/${storeId}/products/collections/${collectionId}`);
        return json.data.collection ?? null;
    } catch {
        return null;
    }
}

export async function getCollectionsByIds(apiBaseUrl: string, storeId: string, collectionIds: string[]): Promise<CollectionSummary[]> {
    if (collectionIds.length === 0) return [];
    const results = await Promise.all(collectionIds.map((id) => getCollectionById(apiBaseUrl, storeId, id)));
    // Preserves the merchant's chosen order and drops any collection that's
    // since been deleted (getCollectionById returns null for a 404).
    return results.filter((c): c is CollectionSummary => c !== null);
}

// By slug — the real, SEO-friendly identifier used in /collections/[slug]
// (same convention as PDP's /products/[productId], just with Collection's
// own human-readable field: fetchCollectionBySlug on the backend).
export async function getCollectionBySlug(apiBaseUrl: string, storeId: string, slug: string): Promise<CollectionSummary | null> {
    try {
        const json = await fetchJson<{ data: { collection: CollectionSummary } }>(`${apiBaseUrl}/commerce/${storeId}/products/collections/slug/${slug}`);
        return json.data.collection ?? null;
    } catch {
        return null;
    }
}

// A published collection group (name, description and its collections in the
// merchant's order) by id or slug. Null when it doesn't exist, is a draft, or
// was deleted, so callers can 404 or simply render nothing.
export async function getCollectionGroup(apiBaseUrl: string, storeId: string, idOrSlug: string): Promise<CollectionGroupDetail | null> {
    try {
        const json = await fetchJson<{ data: CollectionGroupDetail }>(
            `${apiBaseUrl}/commerce/${storeId}/storefront/collection-groups/${encodeURIComponent(idOrSlug)}`
        );
        return json.data?.group ? json.data : null;
    } catch {
        return null;
    }
}

export interface CollectionTilesResult {
    tiles: CollectionTile[];
    hasNextPage: boolean;
}

// The storefront Collections page, one chunk at a time: published collection
// groups first, then collections no group generated. A failed request is an
// empty page, never an error page.
export async function getCollectionTiles(
    apiBaseUrl: string,
    storeId: string,
    params: { page?: number; limit?: number } = {}
): Promise<CollectionTilesResult> {
    const query = new URLSearchParams({ page: String(params.page ?? 1), limit: String(params.limit ?? 12) });
    try {
        const json = await fetchJson<{ data: { items: CollectionTile[]; pagination?: { hasNextPage?: boolean } } }>(
            `${apiBaseUrl}/commerce/${storeId}/storefront/collections?${query.toString()}`,
            CATEGORY_REVALIDATE
        );
        return { tiles: json.data.items ?? [], hasNextPage: json.data.pagination?.hasNextPage === true };
    } catch {
        return { tiles: [], hasNextPage: false };
    }
}

export interface CollectionListParams {
    search?: string;
    page?: number;
    limit?: number;
}

export interface CollectionListResult {
    collections: CollectionSummary[];
    pagination: PaginationMeta | null;
}

// All active collections for a store, paginated — storefront-facing
// equivalent of getAllProducts. Normalizes fetchCollections's admin-shaped
// pagination ({total, page, limit, totalPages, hasNextPage, hasPrevPage})
// into PaginationMeta. Explicitly passes status=active — the backend
// endpoint does NOT filter by status unless asked (unlike isActive, which
// defaults true), so a draft collection would otherwise leak into the
// public listing.
export async function getAllCollections(
    apiBaseUrl: string,
    storeId: string,
    params: CollectionListParams = {}
): Promise<CollectionListResult> {
    const query = new URLSearchParams();
    query.set("status", "active");
    if (params.search) query.set("search", params.search);
    query.set("page", String(params.page ?? 1));
    query.set("limit", String(params.limit ?? 100));

    try {
        const json = await fetchJson<{
            data: {
                collections: CollectionSummary[];
                pagination?: { total: number; page: number; limit: number; totalPages: number; hasNextPage: boolean; hasPrevPage: boolean };
            };
        }>(`${apiBaseUrl}/commerce/${storeId}/products/collections?${query.toString()}`, CATEGORY_REVALIDATE);

        const raw = json.data.pagination;
        const pagination: PaginationMeta | null = raw
            ? {
                  currentPage: raw.page,
                  totalPages: raw.totalPages,
                  totalItems: raw.total,
                  itemsPerPage: raw.limit,
                  hasNextPage: raw.hasNextPage,
                  hasPrevPage: raw.hasPrevPage,
              }
            : null;
        return { collections: json.data.collections ?? [], pagination };
    } catch {
        return { collections: [], pagination: null };
    }
}

export async function getCategories(
    apiBaseUrl: string,
    storeId: string,
    withProducts = false
): Promise<Category[]> {
    try {
        const json = await fetchJson<{ data: { data: Category[] } }>(
            `${apiBaseUrl}/commerce/${storeId}/categories?withProducts=${withProducts}`,
            CATEGORY_REVALIDATE
        );
        return json.data.data ?? [];
    } catch {
        return [];
    }
}

export interface ProductListParams {
    category?: string;
    minPrice?: number;
    maxPrice?: number;
    sortBy?: ProductSortBy;
    search?: string;
    page?: number;
    limit?: number;
}

export interface ProductListResult {
    products: StorefrontProduct[];
    pagination: PaginationMeta | null;
}

export async function getAllProducts(
    apiBaseUrl: string,
    storeId: string,
    params: ProductListParams
): Promise<ProductListResult> {
    const query = new URLSearchParams();
    if (params.category) query.set("category", params.category);
    if (params.minPrice !== undefined) query.set("minPrice", String(params.minPrice));
    if (params.maxPrice !== undefined) query.set("maxPrice", String(params.maxPrice));
    if (params.sortBy) query.set("sortBy", params.sortBy);
    if (params.search) query.set("search", params.search);
    query.set("page", String(params.page ?? 1));
    query.set("limit", String(params.limit ?? 12));

    try {
        const json = await fetchJson<{ data: { products: StorefrontProduct[]; pagination?: PaginationMeta } }>(
            `${apiBaseUrl}/commerce/${storeId}/storefront/products?${query.toString()}`
        );
        return { products: json.data.products ?? [], pagination: json.data.pagination ?? null };
    } catch {
        return { products: [], pagination: null };
    }
}

export interface ProductDetailsResult {
    product: (ProductDetail & { variants?: ProductVariant[]; variantOptions?: VariantOptions }) | null;
    variants: ProductVariant[];
    variantOptions: VariantOptions | null;
    relatedProducts: StorefrontProduct[];
}

export async function getProductDetails(
    apiBaseUrl: string,
    storeId: string,
    productId: string
): Promise<ProductDetailsResult> {
    try {
        const json = await fetchJson<{
            data: {
                data: {
                    product: ProductDetail & { variants?: ProductVariant[]; variantOptions?: VariantOptions };
                    relatedProducts?: StorefrontProduct[];
                };
            };
        }>(`${apiBaseUrl}/commerce/${storeId}/product/${encodeURIComponent(productId)}`, PRODUCT_DETAIL_REVALIDATE);

        const { product, relatedProducts } = json.data.data;
        return {
            product,
            variants: product?.variants ?? [],
            variantOptions: product?.variantOptions ?? null,
            relatedProducts: relatedProducts ?? [],
        };
    } catch {
        return { product: null, variants: [], variantOptions: null, relatedProducts: [] };
    }
}

/** The page, or null when the store has no such page or it is hidden. Throws when the backend can't be asked. */
export async function getPageBySlug(apiBaseUrl: string, storeId: string, slug: string): Promise<PageDetail | null> {
    try {
        const json = await fetchJson<{ data: { page: PageDetail } }>(
            `${apiBaseUrl}/commerce/${storeId}/pages/slug/${slug}`,
            PAGES_REVALIDATE
        );
        return json.data.page;
    } catch (error) {
        if (error instanceof RequestFailed && error.status === 404) return null;
        throw error;
    }
}

/** What the backend shows anyone holding the link of a WhatsApp message: no name, address, price or payment. */
export interface OrderStatusSummary {
    orderNumber: string;
    placedAt: string;
    status: string;
    estimatedDelivery: string | null;
    items: { name: string; image: string | null; quantity: number; options: Record<string, string> }[];
    shipments: { carrier: string | null; trackingNumber: string; status: string; updates: { status: string; at: string | null }[] }[];
}

/** Null when the link is unknown to this store. Throws when the backend can't answer, so that isn't shown as "not found". */
export async function getOrderStatus(apiBaseUrl: string, storeId: string, code: string): Promise<OrderStatusSummary | null> {
    const url = `${apiBaseUrl}/commerce/${encodeURIComponent(storeId)}/order-status/${encodeURIComponent(code)}`;
    const res = await fetch(url, { headers: { "Content-Type": "application/json" }, cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok) throw new RequestFailed(res.status, "order-status");
    return ((await res.json()) as { data: { order: OrderStatusSummary } }).data.order;
}
