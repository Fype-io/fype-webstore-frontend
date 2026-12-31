import type { IncrementalCache } from "./max-age-incremental-cache";

// The empty store behind the location cache (open-next.config.ts). The page code runs next to the API, where asking it
// takes about 20 ms; reading R2 took about 160 ms and writing it 440 ms (measured on staging, 31 Dec 2026). So an
// answer is kept only in the Cache API of the location that fetched it, and a miss goes straight to the API.
export const locationOnlyStore: IncrementalCache = {
    name: "location-only",
    get: async () => null,
    set: async () => {},
    delete: async () => {},
};
