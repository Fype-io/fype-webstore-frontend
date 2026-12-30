"use client";

import type { ImgHTMLAttributes } from "react";
import { useStoreImage } from "@/components/shared/StoreImage";
import { isResizable, resizedSrcSet, resizedUrl } from "@/lib/images";
import { MOBILE_IMAGE_MEDIA, toSrcSetUrl } from "../mobileImage";

type BannerImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
    src: string;
    mobileSrc?: string;
    pictureClassName?: string;
    priority?: boolean;
    keepSize?: boolean;
};

// A full-width picture with an optional phone picture: <picture> so each device downloads only
// its own. Without a phone picture a wide image covers a tall phone banner by its height, so
// phones ask for more than the screen's width.
export default function BannerImage({ src, mobileSrc, pictureClassName, priority, keepSize, alt = "", ...rest }: BannerImageProps) {
    const { failed, imgProps } = useStoreImage(src, { sizes: "(max-width: 767px) 200vw, 100vw", priority, keepSize });
    const resizeMobile = !failed && !!mobileSrc && isResizable(mobileSrc);
    const mobileSet = !mobileSrc
        ? undefined
        : !resizeMobile
          ? toSrcSetUrl(mobileSrc)
          : keepSize
            ? resizedUrl(mobileSrc)
            : resizedSrcSet(mobileSrc);

    return (
        <picture className={pictureClassName} key={failed ? "uploaded" : "resized"}>
            {mobileSet && <source media={MOBILE_IMAGE_MEDIA} sizes={resizeMobile && !keepSize ? "100vw" : undefined} srcSet={mobileSet} />}
            {/* eslint-disable-next-line @next/next/no-img-element -- resized by lib/images */}
            <img {...rest} alt={alt} {...imgProps} />
        </picture>
    );
}
