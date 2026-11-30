// Store dates. Every date the storefront shows (orders placed, tracking events,
// estimated delivery, the footer year) is in the store's timezone, the one the
// merchant set (public settings `timezone`), and in the store's locale (the same
// one prices use). The shopper's browser zone and the server's don't matter, so
// a server render and the browser always show the same date.
// Safe to use from server and client components.

import { currencyLocale } from "./currency";

export const DEFAULT_STORE_TIMEZONE = "Asia/Kolkata";

/** The store's timezone: the given one when the runtime knows it, else Asia/Kolkata (an older API sends none). */
export function storeTimeZone(timeZone?: string | null): string {
    if (!timeZone) return DEFAULT_STORE_TIMEZONE;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return timeZone;
    } catch {
        return DEFAULT_STORE_TIMEZONE;
    }
}

export const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
export const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };

/** `value` formatted in the store's timezone and locale; "" when it isn't a date. */
export function formatStoreDate(
    value: string | number | Date | null | undefined,
    opts: { timeZone?: string | null; currency?: string | null; options?: Intl.DateTimeFormatOptions } = {}
): string {
    if (value === null || value === undefined || value === "") return "";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(currencyLocale(opts.currency), {
        timeZone: storeTimeZone(opts.timeZone),
        ...(opts.options ?? DATE_OPTIONS),
    }).format(date);
}

/** The year it is now in the store (for the footer). */
export function storeYear(timeZone?: string | null, now: Date = new Date()): number {
    return Number(new Intl.DateTimeFormat("en-US", { timeZone: storeTimeZone(timeZone), year: "numeric" }).format(now));
}
