import { Suspense } from "react";
import Script from "next/script";
import type { TrackingConfig } from "@/lib/analytics/tracking-config";
import { CONSENT_COOKIE } from "@/lib/analytics/consent";
import TrackingClient from "./TrackingClient";

/**
 * The store's tags (Meta Pixel, Google Tag Manager) and the cookie banner, for both the storefront and checkout
 * layouts (Meta step 3). Only values validated by resolveTrackingConfig are put into the scripts.
 *
 * When the banner is required and the shopper hasn't accepted: the Pixel starts with consent revoked and GTM
 * starts with ad and analytics storage denied, and nothing is recorded until they accept.
 */
export default function Tracking({ config, currency }: { config: TrackingConfig; currency?: string | null }) {
    const { metaPixelId, gtmContainerId, consentRequired } = config;
    // Read in the browser, before any tag loads (the choice lives in a cookie the server page cache can't vary on).
    const granted = `document.cookie.indexOf('${CONSENT_COOKIE}=granted')!==-1`;
    return (
        <>
            <Script id="storefront-consent" strategy="afterInteractive">
                {`window.__fypeConsentRequired=${consentRequired ? "true" : "false"};`}
            </Script>
            {gtmContainerId && (
                <Script id="storefront-gtm" strategy="afterInteractive">
                    {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
                    if(window.__fypeConsentRequired&&!(${granted})){gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});}
                    (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                    new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                    j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;
                    j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
                    f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmContainerId}');`}
                </Script>
            )}
            {metaPixelId && (
                <Script id="storefront-meta-pixel" strategy="afterInteractive">
                    {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
                    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
                    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}
                    (window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
                    var ok=!window.__fypeConsentRequired||(${granted});
                    if(!ok){fbq('consent','revoke');}
                    fbq('init','${metaPixelId}');
                    if(ok){fbq('track','PageView');}`}
                </Script>
            )}
            <Suspense fallback={null}>
                <TrackingClient hasTags={Boolean(metaPixelId || gtmContainerId)} consentRequired={consentRequired} currency={currency ?? null} />
            </Suspense>
        </>
    );
}
