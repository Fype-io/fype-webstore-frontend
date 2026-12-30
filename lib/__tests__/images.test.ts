import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isResizable, resizedSrcSet, resizedUrl } from "@/lib/images";

const S3 = "https://fype-media-storage.s3.ap-south-1.amazonaws.com/products/S1/a.jpg";

describe("store picture resizing", () => {
    beforeEach(() => vi.stubEnv("NEXT_PUBLIC_IMAGE_ZONE", "img.test"));
    afterEach(() => vi.unstubAllEnvs());

    it("asks for a width that never enlarges the picture", () => {
        expect(resizedUrl(S3, 480)).toBe(`https://img.test/cdn-cgi/image/width=480,fit=scale-down,format=auto,quality=80/${S3}`);
    });
    it("keeps the dimensions when no width is given", () => {
        expect(resizedUrl(S3)).toBe(`https://img.test/cdn-cgi/image/format=auto,quality=80/${S3}`);
    });
    it("lists the four widths", () => {
        expect(resizedSrcSet(S3).split(", ").map((c) => c.split(" ")[1])).toEqual(["240w", "480w", "960w", "1600w"]);
    });
    it("leaves SVG, GIF, local and outside pictures alone", () => {
        for (const url of [S3.replace(".jpg", ".svg"), S3.replace(".jpg", ".GIF"), "/placeholder-product.png", "https://example.com/a.jpg", "data:image/svg+xml,x"]) {
            expect(isResizable(url)).toBe(false);
            expect(resizedUrl(url, 480)).toBe(url);
        }
    });
    it("encodes a space so a srcset is not cut short", () => {
        expect(resizedUrl(S3.replace("a.jpg", "my a.jpg"), 240).includes(" ")).toBe(false);
    });
    it("can be switched off", () => {
        vi.stubEnv("NEXT_PUBLIC_IMAGE_ZONE", "off");
        expect(resizedUrl(S3, 480)).toBe(S3);
    });
});
