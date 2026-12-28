import type { Metadata } from "next";
import { headers } from "next/headers";
import { loadTheme, resolveThemeSlug } from "@/lib/theme";
import { getApiBaseUrl, getShopByDomain, getTheme } from "@/lib/storefront-api";
import { NO_TAGS_HEADER } from "@/lib/storefront-gate";
import { enforceStorefrontPassword } from "@/lib/enforce-storefront-password";
import { isVerifiedEditorPreview } from "@/lib/editor-preview-server";
import { EDITOR_PREVIEW_MARKER_ID } from "@/lib/editor-preview";
import { getEditorAdminOrigins } from "@/lib/editor-admin-origins";
import Providers from "@/components/shared/Providers";
import PreviewInteractionLock from "@/components/shared/PreviewInteractionLock";
import { getRequestHost } from "@/lib/request-host";
import Tracking from "@/components/shared/Tracking";
import { resolveTrackingConfig } from "@/lib/analytics/tracking-config";

export async function generateMetadata(): Promise<Metadata> {
    const headersList = await headers();
    const domain = getRequestHost(headersList);
    const apiBaseUrl = await getApiBaseUrl();
    const shop = await getShopByDomain(apiBaseUrl, domain);

    if (!shop) {
        return {};
    }

    const storeTheme = await getTheme(apiBaseUrl, shop.shopId);
    const themeConfig = storeTheme?.themeConfig as { theme_settings?: { logo?: { favicon_url?: string } } } | undefined;
    const faviconUrl = themeConfig?.theme_settings?.logo?.favicon_url;

    return {
        verification: { google: shop.settings?.marketing?.googleSiteVerification },
        icons: faviconUrl
            ? {
                  icon: faviconUrl,
              }
            : undefined,
    };
}

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
    const headersList = await headers();
    const domain = getRequestHost(headersList);
    const headerThemeId = headersList.get("x-theme-id");

    const apiBaseUrl = await getApiBaseUrl();
    const shop = await getShopByDomain(apiBaseUrl, domain);
    await enforceStorefrontPassword(shop);
    // The live Theme document's templateId (not shop.themeId, which is that
    // document's own instance id, e.g. "THEME-xxx") is the real registry
    // slug — see ThemeCustomization.templateId. Without this, the outer
    // chrome (BottomNav for theme_one, Spark's plain wrapper) could resolve
    // a different theme than the page content inside it does.
    const storeTheme = shop ? await getTheme(apiBaseUrl, shop.shopId) : null;

    const themeSlug = resolveThemeSlug(storeTheme?.templateId ?? headerThemeId);
    const themeModule = await loadTheme(themeSlug);
    const ThemeLayout = themeModule.Layout;

    // The theme customizer's verified preview: editor-only UI on, and no
    // GTM/Meta Pixel - its URL carries the preview token, which those scripts
    // would collect, and a merchant's editing isn't store traffic.
    const editorPreview = shop ? await isVerifiedEditorPreview(shop.shopId) : false;
    // The client checks editor messages against these (lib/editor-preview.ts).
    const editorAdminOrigins = editorPreview ? await getEditorAdminOrigins() : [];
    // One Meta Pixel (connected, else the pasted one), GTM, and whether the cookie banner is needed (Cloudflare's
    // visitor country decides "Automatic").
    const tracking = resolveTrackingConfig(shop, { noTags: editorPreview || headersList.has(NO_TAGS_HEADER), country: headersList.get("cf-ipcountry") });

    return (
        <>
            <Tracking config={tracking} currency={shop?.settings?.currency} />
            {editorPreview && (
                <span id={EDITOR_PREVIEW_MARKER_ID} data-verified="1" data-admin-origins={editorAdminOrigins.join(" ")} hidden />
            )}
            <Providers storeId={shop?.shopId} currency={shop?.settings?.currency} timeZone={shop?.settings?.timezone}>
                <PreviewInteractionLock />
                <ThemeLayout shopName={shop?.shopName} storeId={shop?.shopId}>
                    {children}
                </ThemeLayout>
            </Providers>
        </>
    );
}
