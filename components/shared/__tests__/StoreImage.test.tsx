import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StoreImage from "@/components/shared/StoreImage";
import BannerImage from "@/components/themes/spark/sections/BannerImage";

const S3 = "https://fype-media-storage.s3.ap-south-1.amazonaws.com/media/S1/a.png";
const PHONE = S3.replace("a.png", "phone.png");

describe("StoreImage", () => {
    beforeEach(() => {
        vi.stubEnv("NEXT_PUBLIC_IMAGE_ZONE", "img.test");
        // jsdom loads no pictures and reports them complete and empty, which reads as failed.
        vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    });
    afterEach(() => {
        cleanup();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    const img = (node: Parameters<typeof render>[0]) => render(node).container.querySelector("img")!;

    it("offers resized widths and waits until scrolled near", () => {
        const el = img(<StoreImage src={S3} sizes="50vw" />);
        expect(el.getAttribute("loading")).toBe("lazy");
        expect(el.getAttribute("sizes")).toBe("50vw");
        expect(el.getAttribute("srcset")).toContain("width=480");
        expect(el.getAttribute("src")).toContain("width=960");
    });
    it("loads the main picture at once and first", () => {
        const el = img(<StoreImage src={S3} priority />);
        expect(el.getAttribute("loading")).toBe("eager");
        expect(el.getAttribute("fetchpriority")).toBe("high");
    });
    it("shows the uploaded picture when resizing fails", () => {
        const el = img(<StoreImage src={S3} />);
        fireEvent.error(el);
        expect(el.getAttribute("src")).toBe(S3);
        expect(el.hasAttribute("srcset")).toBe(false);
    });
    it("catches a picture that failed before the page was ready", () => {
        vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
        expect(img(<StoreImage src={S3} />).getAttribute("src")).toBe(S3);
    });
    it("keeps the dimensions of a picture shown at its own size", () => {
        const el = img(<StoreImage src={S3} keepSize />);
        expect(el.getAttribute("src")).not.toContain("width=");
        expect(el.hasAttribute("srcset")).toBe(false);
    });
    it("resizes both banner pictures, and drops both when one fails", () => {
        const { container } = render(<BannerImage src={S3} mobileSrc={PHONE} />);
        expect(container.querySelector("source")!.getAttribute("srcset")).toContain("width=960");
        fireEvent.error(container.querySelector("img")!);
        expect(container.querySelector("source")!.getAttribute("srcset")).toBe(PHONE);
        expect(container.querySelector("img")!.getAttribute("src")).toBe(S3);
    });
});
