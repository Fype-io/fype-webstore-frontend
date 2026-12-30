import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProductGallery from "../ProductGallery";

describe("product gallery first picture", () => {
    it("arrives visible in the server's page, not waiting to fade in", () => {
        const html = renderToString(<ProductGallery images={["https://example.com/a.jpg"]} productName="Oud" />);
        expect(html).toContain('src="https://example.com/a.jpg"');
        expect(html).not.toContain("opacity:0");
    });
});
