import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPageBySlug } from "@/lib/storefront-api";
import { loadTheme, resolveThemeSlug } from "@/lib/theme";
import ShopNotFound from "@/components/shared/ShopNotFound";
import { getSharedShopData, PageShell } from "./PageShell";

interface CmsPageProps {
    params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CmsPageProps): Promise<Metadata> {
    const { slug } = await params;
    const data = await getSharedShopData();
    const storeName = data?.theme?.navbar?.title || data?.theme?.footer?.title || data?.shop?.shopName || "Store";
    if (!data) return { title: storeName };

    const page = await getPageBySlug(data.apiBaseUrl, data.shop.shopId, slug).catch(() => null);
    return { title: page ? `${page.title} - ${storeName}` : storeName };
}

export default async function CmsPage({ params }: CmsPageProps) {
    const { slug } = await params;
    const data = await getSharedShopData();

    if (!data || !data.theme) return <ShopNotFound />;

    // Only a real "no such page" is a 404: when the backend can't be asked, search engines must not drop the page.
    const page = await getPageBySlug(data.apiBaseUrl, data.shop.shopId, slug).catch(() => "unavailable" as const);
    if (page === null) notFound();

    const { DynamicPage } = await loadTheme(resolveThemeSlug(data.theme.templateId));

    return (
        <PageShell>
            {page === "unavailable" ? (
                <div className="flex justify-center items-center min-h-screen text-black/60">This page couldn&apos;t load. Please try again.</div>
            ) : (
                <DynamicPage title={page.title} content={page.content} />
            )}
        </PageShell>
    );
}
