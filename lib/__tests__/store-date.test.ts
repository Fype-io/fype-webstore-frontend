import { describe, expect, it } from "vitest";
import { DATE_TIME_OPTIONS, formatStoreDate, storeTimeZone, storeYear } from "../store-date";

// 21:30 UTC on 30 Nov: already 1 Dec in Dubai, still 30 Nov in New York.
const lateEvening = "2026-11-30T21:30:00.000Z";

describe("storeTimeZone", () => {
    it("keeps a known zone and falls back to Asia/Kolkata otherwise", () => {
        expect(storeTimeZone("Asia/Dubai")).toBe("Asia/Dubai");
        expect(storeTimeZone(undefined)).toBe("Asia/Kolkata");
        expect(storeTimeZone(null)).toBe("Asia/Kolkata");
        expect(storeTimeZone("Mars/Olympus")).toBe("Asia/Kolkata");
    });
});

describe("formatStoreDate", () => {
    it("shows the store's date, not the browser's or the server's", () => {
        expect(formatStoreDate(lateEvening, { timeZone: "Asia/Dubai", currency: "AED" })).toBe("1 Dec 2026");
        expect(formatStoreDate(lateEvening, { timeZone: "America/New_York", currency: "USD" })).toBe("Nov 30, 2026");
    });

    it("uses the store's locale (the one prices use) and Asia/Kolkata with no settings", () => {
        expect(formatStoreDate(lateEvening)).toBe("1 Dec 2026");
    });

    it("formats a date and time for tracking events", () => {
        const text = formatStoreDate(lateEvening, { timeZone: "Asia/Kolkata", currency: "INR", options: DATE_TIME_OPTIONS });
        expect(text).toMatch(/^1 Dec/);
        expect(text).toMatch(/03:00\s?am/i);
    });

    it("returns an empty string for a missing or invalid value", () => {
        expect(formatStoreDate(undefined)).toBe("");
        expect(formatStoreDate("")).toBe("");
        expect(formatStoreDate("not a date")).toBe("");
    });
});

describe("storeYear", () => {
    it("is the store's year at New Year", () => {
        const newYearInDubai = new Date("2026-12-31T21:00:00Z");
        expect(storeYear("Asia/Dubai", newYearInDubai)).toBe(2027);
        expect(storeYear("America/New_York", newYearInDubai)).toBe(2026);
    });
});
