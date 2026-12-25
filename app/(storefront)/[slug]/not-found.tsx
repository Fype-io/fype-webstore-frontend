import { PageShell } from "./PageShell";

/** No such page in this store, or the merchant has hidden it: answered as 404, inside the shop's own header and footer. */
export default function PageNotFound() {
    return (
        <PageShell>
            <div className="flex justify-center items-center min-h-screen text-black/60">Page not found</div>
        </PageShell>
    );
}
