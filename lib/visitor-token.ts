import { signToken } from "@/lib/signed-token";

// To Commerce, this server's calls for every shop come from one shared address, so a limit per shopper needs the
// shopper's own. It is sent signed (crmApp's storefrontVisitor.utils.ts checks it with the same STOREFRONT_TOKEN_SECRET)
// and valid for a minute, so nobody else can claim an address.
export const VISITOR_HEADER = "x-storefront-visitor";
const VISITOR_TOKEN_TYPE = "storefront_visitor";
const VISITOR_TTL_SECONDS = 60;

/** The header with the shopper's address, or none when it isn't known (next dev). Cloudflare sets cf-connecting-ip itself. */
export async function visitorHeader(requestHeaders: Headers, secret: string): Promise<Record<string, string>> {
    const ip = requestHeaders.get("cf-connecting-ip");
    if (!ip) return {};
    const exp = Math.floor(Date.now() / 1000) + VISITOR_TTL_SECONDS;
    return { [VISITOR_HEADER]: await signToken({ typ: VISITOR_TOKEN_TYPE, ip, exp }, secret) };
}
