import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import { locationOnlyStore } from "./lib/cache/location-only-store";
import { withMaxAge } from "./lib/cache/max-age-incremental-cache";
import { withTiming } from "./lib/cache/timed-incremental-cache";

// Next's fetch Data Cache (the `revalidate` windows in lib/storefront-api.ts), kept only in the Cache API of the
// Cloudflare location running the page. R2 sat behind it until 31 Dec 2026: see lib/cache/location-only-store.ts.
// The R2 binding stays in wrangler.jsonc so that putting it back is a change to this file alone.
//
// - The store, its theme and the publish state are fetched with
//   cache: "no-store", so they're never cached.
// - No queue: it only refreshes whole cached pages, and every route here is
//   dynamic. No tag cache: nothing calls revalidateTag/revalidatePath. Add both
//   if either changes.
// - withMaxAge outermost, so the 10-minute cap covers every hit.
export default defineCloudflareConfig({
    // withTiming: how long each lookup takes, and whether it found anything.
    incrementalCache: withMaxAge(
        withTiming(withRegionalCache(locationOnlyStore, { mode: "long-lived", bypassTagCacheOnCacheHit: true }), "cache")
    ),
});
