"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { getPreviewMode } from "@/lib/editor-preview";

/**
 * The storefront's only next/link (an eslint rule keeps it that way). In a theme preview a link never prefetches:
 * each prefetch is a request to this Worker and a store lookup on the backend, for a page nobody opens there.
 * Shoppers keep Next's default prefetching.
 */
export default function StoreLink({ prefetch, ...props }: ComponentProps<typeof Link>) {
    // Read while rendering: prefetching starts in Link's own effects, so a later state update would be too late.
    // The marker elements are server-rendered, so this is already right on the first client render.
    const inPreview = getPreviewMode() !== null;
    return <Link {...props} prefetch={inPreview ? false : prefetch} />;
}
