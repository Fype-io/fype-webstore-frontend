// Store-uploaded pictures are served at a size that suits the screen, made and kept by
// Cloudflare (/cdn-cgi/image/), instead of at the uploaded size.

/** Only pictures in Fype's own storage: the Cloudflare zone accepts no other source. */
const FYPE_STORAGE = /^https:\/\/fype-media-storage\.s3\.ap-south-1\.amazonaws\.com\//;
/** Vector and animated pictures are left as they are. */
const AS_UPLOADED = /\.(svg|gif)($|\?)/i;

/**
 * Few on purpose: every width of every picture counts against Cloudflare's monthly allowance.
 */
export const IMAGE_WIDTHS = [240, 480, 960, 1600] as const;

// On in production builds without any build setting; NEXT_PUBLIC_IMAGE_ZONE names another
// zone, or "off" serves the uploaded pictures.
function imageZone(): string {
    const zone = process.env.NEXT_PUBLIC_IMAGE_ZONE ?? (process.env.NODE_ENV === "production" ? "fype.io" : "");
    return zone === "off" ? "" : zone;
}

export const isResizable = (url: string) => !!imageZone() && FYPE_STORAGE.test(url) && !AS_UPLOADED.test(url);

/** Without a width the picture keeps its dimensions and only gets a lighter format. */
export function resizedUrl(url: string, width?: number): string {
    if (!isResizable(url)) return url;
    const size = width ? `width=${width},fit=scale-down,` : "";
    // A srcset is split on whitespace, so a raw space in the address would cut it short.
    return `https://${imageZone()}/cdn-cgi/image/${size}format=auto,quality=80/${url.replace(/\s/g, encodeURIComponent)}`;
}

export const resizedSrcSet = (url: string, widths: readonly number[] = IMAGE_WIDTHS) =>
    widths.map((width) => `${resizedUrl(url, width)} ${width}w`).join(", ");
