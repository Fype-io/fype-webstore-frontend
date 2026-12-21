import { describe, it, expect, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";

const linkProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock("next/link", () => ({
    default: (props: Record<string, unknown> & { children?: React.ReactNode; href: string }) => {
        linkProps.last = props;
        return <a href={props.href}>{props.children}</a>;
    },
}));

import StoreLink from "../StoreLink";
import { PRESET_PREVIEW_MARKER_ID } from "@/lib/editor-preview";

describe("StoreLink", () => {
    afterEach(() => {
        linkProps.last = null;
        document.body.innerHTML = "";
        window.history.replaceState(null, "", "/");
    });

    it("keeps Next's default prefetching for shoppers", () => {
        const { getByText } = render(<StoreLink href="/products/shirt">Shirt</StoreLink>);
        expect(getByText("Shirt")).toHaveAttribute("href", "/products/shirt");
        expect(linkProps.last?.prefetch).toBeUndefined();
    });

    it("passes a shopper page's own prefetch choice through", () => {
        render(<StoreLink href="/cart" prefetch={false}>Cart</StoreLink>);
        expect(linkProps.last?.prefetch).toBe(false);
    });

    it("never prefetches in the thumbnail or screenshot (?embedPreview=1)", () => {
        window.history.replaceState(null, "", "/?embedPreview=1");
        render(<StoreLink href="/products/shirt" prefetch>Shirt</StoreLink>);
        expect(linkProps.last?.prefetch).toBe(false);
    });

    it("never prefetches in the preset preview", () => {
        const marker = document.createElement("span");
        marker.id = PRESET_PREVIEW_MARKER_ID;
        document.body.appendChild(marker);
        render(<StoreLink href="/collections">Collections</StoreLink>);
        expect(linkProps.last?.prefetch).toBe(false);
    });
});
