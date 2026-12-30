"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { isResizable, resizedSrcSet, resizedUrl } from "@/lib/images";

export interface StoreImageOptions {
    /** The width the picture is shown at, as a `sizes` value. */
    sizes?: string;
    widths?: readonly number[];
    /** For pictures shown at their own dimensions: lighter format, same size. */
    keepSize?: boolean;
    /** The main picture of the page: loaded at once, ahead of the others. */
    priority?: boolean;
    /** Visible without scrolling: loaded at once. Everything else waits until it is near. */
    eager?: boolean;
}

export function useStoreImage(src: string, { sizes = "100vw", widths, keepSize = false, priority = false, eager = false }: StoreImageOptions = {}) {
    const ref = useRef<HTMLImageElement>(null);
    // Cloudflare can refuse (monthly allowance used up, outage): the uploaded picture then
    // loads instead, so a picture is never broken.
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const failed = failedSrc === src;
    const resize = !failed && isResizable(src);

    // A picture in the server's HTML can fail before React is listening for the error.
    useEffect(() => {
        const img = ref.current;
        if (resize && img && img.complete && img.naturalWidth === 0) setFailedSrc(src);
    }, [resize, src]);

    const srcSet = resize && !keepSize ? resizedSrcSet(src, widths) : undefined;
    return {
        /** True once the resized picture failed; a <picture> must then drop its resized sources too. */
        failed,
        imgProps: {
            ref,
            // Attribute order matters: a browser must know `loading` and `srcset` before `src`.
            loading: priority || eager ? ("eager" as const) : ("lazy" as const),
            fetchPriority: priority ? ("high" as const) : undefined,
            sizes: srcSet ? sizes : undefined,
            srcSet,
            src: resize ? resizedUrl(src, keepSize ? undefined : widths ? widths[widths.length - 1] : 960) : src,
            onError: resize ? () => setFailedSrc(src) : undefined,
        },
    };
}

type StoreImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "sizes" | "srcSet" | "loading"> &
    StoreImageOptions & { src: string };

export default function StoreImage({ src, sizes, widths, keepSize, priority, eager, alt = "", ...rest }: StoreImageProps) {
    const { imgProps } = useStoreImage(src, { sizes, widths, keepSize, priority, eager });
    // eslint-disable-next-line @next/next/no-img-element -- resized by lib/images, not next/image
    return <img {...rest} alt={alt} {...imgProps} />;
}
