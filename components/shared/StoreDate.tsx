"use client";

import { createContext, useContext, useMemo } from "react";
import { DATE_OPTIONS, DATE_TIME_OPTIONS, formatStoreDate, storeTimeZone, storeYear } from "@/lib/store-date";
import { useStoreCurrency } from "./StoreCurrency";

// The store's timezone for client components. Set once in Providers from the
// shop's public settings (next to the currency, whose locale dates share);
// server components use lib/store-date.ts with the shop's settings instead.

const StoreTimeZoneContext = createContext<string | null>(null);

export function StoreTimeZoneProvider({ timeZone, children }: { timeZone?: string | null; children: React.ReactNode }) {
    return <StoreTimeZoneContext.Provider value={timeZone ?? null}>{children}</StoreTimeZoneContext.Provider>;
}

export function useStoreDate() {
    const timeZone = storeTimeZone(useContext(StoreTimeZoneContext));
    const { currency } = useStoreCurrency();
    return useMemo(() => ({
        timeZone,
        /** "3 Dec 2026" in the store's timezone (or the given options). */
        formatDate: (value: string | number | Date | null | undefined, options: Intl.DateTimeFormatOptions = DATE_OPTIONS) =>
            formatStoreDate(value, { timeZone, currency, options }),
        /** "3 Dec, 2:39 pm" in the store's timezone. */
        formatDateTime: (value: string | number | Date | null | undefined) =>
            formatStoreDate(value, { timeZone, currency, options: DATE_TIME_OPTIONS }),
        year: () => storeYear(timeZone),
    }), [timeZone, currency]);
}

/** The current year in the store (footer copyright lines). */
export function StoreYear() {
    const { year } = useStoreDate();
    return <>{year()}</>;
}
