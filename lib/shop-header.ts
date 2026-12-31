import { signToken, verifyToken } from "@/lib/signed-token";
import type { ShopIdentity } from "@/types/storefront";

// The store the middleware has just looked up, handed to the page so it isn't asked for twice. Signed: the middleware
// doesn't run on every address (see its matcher, e.g. anything ending in .png), and there a visitor's own copy of this
// header would reach the page, where "isPublished" decides the password page.
export const SHOP_HEADER = "x-sf-shop";
const TOKEN_TYPE = "storefront_shop";
const TTL_SECONDS = 60;
const MAX_HEADER_LENGTH = 8000;

/** The header's value, or null when the store is too big to pass on: the page then looks it up itself. */
export async function signShopHeader(domain: string, shop: ShopIdentity, secret: string): Promise<string | null> {
    const token = await signToken({ typ: TOKEN_TYPE, host: domain, shop, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }, secret);
    return token.length > MAX_HEADER_LENGTH ? null : token;
}

/** The store in a header this Worker signed, for this host, in the last minute; otherwise null. */
export async function readShopHeader(token: string, domain: string, secret: string): Promise<ShopIdentity | null> {
    const claims = await verifyToken(token, secret);
    if (!claims || claims.typ !== TOKEN_TYPE || claims.host !== domain) return null;
    return (claims.shop as ShopIdentity | undefined) ?? null;
}
