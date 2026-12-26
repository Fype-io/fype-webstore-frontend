import type { Metadata } from "next";
import { headers } from "next/headers";
import { getApiBaseUrl, getOrderStatus, getShopByDomain, getTheme, getPagesByLocation } from "@/lib/storefront-api";
import { loadTheme, resolveThemeSlug } from "@/lib/theme";
import OrderStatusView, { OrderStatusProblem } from "@/components/shared/OrderStatusView";
import ShopNotFound from "@/components/shared/ShopNotFound";
import { getRequestHost } from "@/lib/request-host";

// Opened from the button of a WhatsApp message. The code in the address is the key, so it is kept out of search results
// (middleware.ts), never sent on to other sites, and not given to the tracking scripts (Tracking).
export const metadata: Metadata = { title: "Order status", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function OrderStatusPage({ params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const apiBaseUrl = await getApiBaseUrl();
    const shop = await getShopByDomain(apiBaseUrl, getRequestHost(await headers()));
    if (!shop) return <ShopNotFound />;

    const [theme, navPages, footerPages, order] = await Promise.all([
        getTheme(apiBaseUrl, shop.shopId),
        getPagesByLocation(apiBaseUrl, shop.shopId, "navigation"),
        getPagesByLocation(apiBaseUrl, shop.shopId, "footer"),
        getOrderStatus(apiBaseUrl, shop.shopId, code).catch(() => undefined),
    ]);
    if (!theme) return <ShopNotFound />;

    const { Header, Footer } = await loadTheme(resolveThemeSlug(theme.templateId));
    const navItems = [
        { label: "Home", href: "/" },
        { label: "Shop", href: "/products" },
        ...navPages.filter((p) => p.isActive && p.status === "visible" && p.pageType === "generic").map((p) => ({ label: p.title, href: `/${p.slug}` })),
    ];

    return (
        <div className="min-h-screen flex flex-col bg-white text-black font-sans">
            <Header
                variant="default"
                scrollingText={theme.enableScrollingText ? theme.scrollingText : undefined}
                scorllEnabled={theme.enableScrollingText}
                shopName={shop.shopName}
                navbar={theme.navbar}
                footer={theme.footer}
                navItems={navItems}
                storeId={shop.shopId}
                themeConfig={theme.themeConfig}
            />
            {order ? <OrderStatusView order={order} storeId={shop.shopId} shopName={shop.shopName} /> : <OrderStatusProblem unknown={order === null} />}
            <Footer footer={theme.footer} navbar={theme.navbar} footerText={theme.footerText} shopName={shop.shopName} footerPages={footerPages} themeConfig={theme.themeConfig} />
        </div>
    );
}
