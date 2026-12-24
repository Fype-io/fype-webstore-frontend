import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import axios, { type AxiosAdapter } from "axios";
import api, { getApi, postApi } from "../client-api";
import { EDITOR_PREVIEW_MARKER_ID, PRESET_PREVIEW_MARKER_ID } from "../editor-preview";

// Stands in for the network: a request that reaches it has left the browser.
const network = vi.fn<AxiosAdapter>(async (config) => ({ data: { ok: true }, status: 200, statusText: "OK", headers: {}, config }));

function addMarker(id: string, verified = false) {
    const marker = document.createElement("span");
    marker.id = id;
    if (verified) marker.dataset.verified = "1";
    document.body.appendChild(marker);
}

describe("client-api in theme previews", () => {
    const realAdapter = api.defaults.adapter;

    beforeEach(() => {
        api.defaults.adapter = network;
    });

    afterEach(() => {
        api.defaults.adapter = realAdapter;
        network.mockClear();
        document.body.innerHTML = "";
        window.history.replaceState(null, "", "/");
        vi.restoreAllMocks();
    });

    it("sends requests from a normal store page", async () => {
        await getApi("/commerce/S1/product/P1");
        await postApi("/commerce/S1/cart", { productId: "P1" });
        expect(network).toHaveBeenCalledTimes(2);
    });

    it("sends nothing from the thumbnail or screenshot (?embedPreview=1)", async () => {
        window.history.replaceState(null, "", "/?embedPreview=1");
        const read = getApi("/commerce/S1/storefront/collections?page=2");
        await expect(read).rejects.toSatisfy(axios.isCancel);
        await expect(postApi("/commerce/S1/cart", {})).rejects.toSatisfy(axios.isCancel);
        expect(network).not.toHaveBeenCalled();
    });

    it("sends nothing from the preset preview", async () => {
        addMarker(PRESET_PREVIEW_MARKER_ID);
        await expect(getApi("/commerce/S1/product/P1")).rejects.toSatisfy(axios.isCancel);
        expect(network).not.toHaveBeenCalled();
    });

    it("in the editor, sends reads (a section loading the collection picked in a draft) but no writes", async () => {
        addMarker(EDITOR_PREVIEW_MARKER_ID, true);
        vi.spyOn(window, "parent", "get").mockReturnValue({} as Window);

        await getApi("/commerce/S1/products/collections/C1/storefront-products?limit=4");
        expect(network).toHaveBeenCalledTimes(1);

        await expect(postApi("/commerce/S1/cart", { productId: "P1" })).rejects.toSatisfy(axios.isCancel);
        await expect(api.delete("/commerce/S1/wishlist/P1")).rejects.toSatisfy(axios.isCancel);
        await expect(api.put("/customer/S1/profile", {})).rejects.toSatisfy(axios.isCancel);
        expect(network).toHaveBeenCalledTimes(1);
    });
});
