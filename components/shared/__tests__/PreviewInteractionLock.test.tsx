import { describe, it, expect, afterEach, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import PreviewInteractionLock from "../PreviewInteractionLock";
import { EDITOR_PREVIEW_MARKER_ID, PRESET_PREVIEW_MARKER_ID } from "@/lib/editor-preview";

const address = () => `${window.location.pathname}${window.location.search}`;

function addEditorMarker() {
    const marker = document.createElement("span");
    marker.id = EDITOR_PREVIEW_MARKER_ID;
    marker.dataset.verified = "1";
    document.body.appendChild(marker);
    vi.spyOn(window, "parent", "get").mockReturnValue({} as Window);
}

function addPresetMarker() {
    const marker = document.createElement("span");
    marker.id = PRESET_PREVIEW_MARKER_ID;
    document.body.appendChild(marker);
}

// A store page with an action button, a form and a field, wired through React like the themes are.
function Page({ onAction, onSubmit, onType }: { onAction: () => void; onSubmit: () => void; onType: () => void }) {
    return (
        <>
            <PreviewInteractionLock />
            <button onClick={onAction}>Add to cart</button>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    onSubmit();
                }}
            >
                <input aria-label="Email" onKeyDown={onType} />
                <button type="submit">Subscribe</button>
            </form>
        </>
    );
}

function renderPage() {
    const handlers = { onAction: vi.fn(), onSubmit: vi.fn(), onType: vi.fn() };
    const view = render(<Page {...handlers} />);
    return { ...view, ...handlers };
}

describe("PreviewInteractionLock", () => {
    afterEach(() => {
        document.body.innerHTML = "";
        window.history.replaceState(null, "", "/");
        vi.restoreAllMocks();
    });

    it("takes the preview token out of the address in a verified preview, then locks URL changes", () => {
        window.history.replaceState(null, "", "/products?previewToken=tok&editorPreview=1");
        addEditorMarker();

        const { unmount } = render(<PreviewInteractionLock />);

        expect(address()).toBe("/products?editorPreview=1");
        // The lock is on: a page change through history is ignored.
        window.history.pushState(null, "", "/elsewhere");
        expect(address()).toBe("/products?editorPreview=1");
        unmount();
        window.history.replaceState(null, "", "/");
    });

    it("takes a (rejected) token out of the address outside a verified preview too", () => {
        window.history.replaceState(null, "", "/?previewToken=bad");

        const { unmount } = render(<PreviewInteractionLock />);

        expect(address()).toBe("/");
        unmount();
    });

    it("leaves a normal store page alone", () => {
        const { getByText, getByLabelText, onAction, onSubmit, onType, unmount } = renderPage();

        fireEvent.click(getByText("Add to cart"));
        fireEvent.keyDown(getByLabelText("Email"), { key: "a" });
        fireEvent.submit(getByText("Subscribe").closest("form")!);

        expect(onAction).toHaveBeenCalledTimes(1);
        expect(onType).toHaveBeenCalledTimes(1);
        expect(onSubmit).toHaveBeenCalledTimes(1);
        unmount();
    });

    it.each([
        ["the thumbnail or screenshot (?embedPreview=1)", () => window.history.replaceState(null, "", "/?embedPreview=1")],
        ["the preset preview", addPresetMarker],
    ])("makes %s look-only: clicks, keys and submits do nothing", (_name, setUp) => {
        setUp();
        const { getByText, getByLabelText, onAction, onSubmit, onType, unmount } = renderPage();
        const button = getByText("Add to cart");
        const native = vi.fn();
        button.addEventListener("click", native);

        fireEvent.click(button);
        fireEvent.keyDown(button, { key: "Enter" });
        fireEvent.keyDown(getByLabelText("Email"), { key: "a" });
        fireEvent.submit(getByText("Subscribe").closest("form")!);

        expect(onAction).not.toHaveBeenCalled();
        expect(native).not.toHaveBeenCalled();
        expect(onType).not.toHaveBeenCalled();
        expect(onSubmit).not.toHaveBeenCalled();
        unmount();
    });

    it("stops being look-only once it unmounts", () => {
        window.history.replaceState(null, "", "/?embedPreview=1");
        renderPage().unmount();

        const after = vi.fn();
        const button = document.createElement("button");
        button.addEventListener("click", after);
        document.body.appendChild(button);
        fireEvent.click(button);

        expect(after).toHaveBeenCalledTimes(1);
    });

    it("keeps clicks working in the editor, so sections and blocks can be selected", () => {
        addEditorMarker();
        const { getByText, onAction, unmount } = renderPage();

        fireEvent.click(getByText("Add to cart"));

        // The click reaches the page (selection runs in click handlers) ; the cart write itself is held back by
        // lib/client-api.ts (see client-api-preview.test.ts).
        expect(onAction).toHaveBeenCalledTimes(1);
        unmount();
    });
});
