"use client";

import { useEffect } from "react";
import { track } from "./track";

/** ViewContent when a product page shows a product, and again when the shopper picks another variant. */
export function useViewContent(contentId: string | null | undefined, value: number): void {
    useEffect(() => {
        if (!contentId) return;
        track("ViewContent", { content_ids: [contentId], content_type: "product", contents: [{ id: contentId, quantity: 1, item_price: value }], value });
        // value follows the variant; re-sending on a price-only change would count a view twice
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contentId]);
}
