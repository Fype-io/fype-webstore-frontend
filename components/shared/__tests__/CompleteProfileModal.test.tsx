import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The "Complete your profile" popup: every page, for a signed-in shopper whose
// account has no name (production: an email-login customer who closed the old name
// step stayed nameless, and their order's courier booking had no name). Rendered
// through the real Providers (session restore from the profile) and, for the sign-in
// case, the real AuthModal. Only the network (client-api) and the router are mocked.

const postApi = vi.fn();
const getApi = vi.fn();
const clearGuestId = vi.fn();
const auth = { token: "tok" as string | null, signedOut: false };
const editorPreview = { on: false };
const refresh = vi.fn();

vi.mock("@/lib/client-api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/client-api")>()),
    getApi: (...a: unknown[]) => getApi(...a),
    postApi: (...a: unknown[]) => postApi(...a),
    getAuthToken: () => auth.token,
    isSignedOutSession: () => auth.signedOut,
    setAuthToken: vi.fn(),
    clearAuthToken: vi.fn(),
    markSignedOut: vi.fn(),
    clearSignedOutSession: vi.fn(),
    clearGuestId: () => clearGuestId(),
    getApiErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/tracking-api", () => ({ trackShipment: vi.fn() }));
vi.mock("@/lib/editor-preview", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/editor-preview")>()),
    isEditorPreview: () => editorPreview.on,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

import Providers from "../Providers";
import AuthModal from "../AuthModal";

const STORE = "STORE-X";
const customer = (over: Record<string, unknown> = {}) => ({
    customerId: "CUST-1", firstName: "", lastName: "", email: "shopper@example.com", phone: undefined,
    isEmailVerified: true, isPhoneVerified: false, ...over,
});

function mockApi(profile: Record<string, unknown> | null) {
    getApi.mockImplementation(async (url: string) => {
        if (url.endsWith("/profile")) {
            if (!profile) throw new Error("401");
            return { data: { success: true, data: { customer: profile } } };
        }
        if (url.includes("/platform")) return { data: { success: true, data: { channels: ["email"] } } };
        if (url.includes("wishlist")) return { data: { success: true, data: { wishlist: [] } } };
        return { data: { success: true, data: { cart: [], items: [] } } };
    });
}

const renderSite = (children: React.ReactNode = <p>Shop page</p>) =>
    render(<Providers storeId={STORE}>{children}</Providers>);

const dialog = () => screen.queryByRole("dialog", { name: "Complete your profile" });
const saveButton = () => screen.getByRole("button", { name: "Save" });

beforeEach(() => {
    postApi.mockReset();
    getApi.mockReset();
    clearGuestId.mockReset();
    refresh.mockReset();
    auth.token = "tok";
    auth.signedOut = false;
    editorPreview.on = false;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});

describe("when the popup shows", () => {
    it("shows for a signed-in shopper whose account has no name", async () => {
        mockApi(customer());
        renderSite();
        expect(await screen.findByRole("dialog", { name: "Complete your profile" })).toBeInTheDocument();
        expect(screen.getByText("Signed in as shopper@example.com")).toBeInTheDocument();
    });

    it("treats a name of only spaces as missing", async () => {
        mockApi(customer({ firstName: "   " }));
        renderSite();
        expect(await screen.findByRole("dialog", { name: "Complete your profile" })).toBeInTheDocument();
    });

    it("doesn't show when the account has a name", async () => {
        mockApi(customer({ firstName: "Ameer" }));
        renderSite();
        await waitFor(() => expect(getApi).toHaveBeenCalledWith(expect.stringMatching(/\/profile$/), expect.anything()));
        await screen.findByText("Shop page");
        expect(dialog()).not.toBeInTheDocument();
    });

    it("doesn't show for a signed-out shopper", async () => {
        auth.token = null;
        mockApi(null);
        renderSite();
        await screen.findByText("Shop page");
        expect(dialog()).not.toBeInTheDocument();
    });

    it("doesn't show in the theme editor preview", async () => {
        editorPreview.on = true;
        mockApi(customer());
        renderSite();
        await screen.findByText("Shop page");
        expect(dialog()).not.toBeInTheDocument();
    });
});

describe("the popup", () => {
    it("has no close button, and clicking outside doesn't close it", async () => {
        mockApi(customer());
        renderSite();
        const popup = await screen.findByRole("dialog", { name: "Complete your profile" });
        expect(screen.queryByRole("button", { name: /close/i })).not.toBeInTheDocument();
        fireEvent.click(popup);
        expect(dialog()).toBeInTheDocument();
    });

    it("for an email sign-in, requires the phone, then saves and goes away", async () => {
        mockApi(customer());
        postApi.mockResolvedValue({ data: { success: true, data: { customer: customer({ firstName: "Ameer", lastName: "Ali" }) } } });
        renderSite();
        await screen.findByRole("dialog", { name: "Complete your profile" });
        expect(screen.getByText("Add your name and phone number to finish setting up your account.")).toBeInTheDocument();
        expect(screen.queryByText(/\(optional\)/)).not.toBeInTheDocument();

        expect(saveButton()).toBeDisabled();
        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "  Ameer   Ali " } });
        expect(saveButton()).toBeDisabled(); // no phone yet
        fireEvent.change(screen.getByPlaceholderText("00000 00000"), { target: { value: "98765" } });
        expect(saveButton()).toBeDisabled(); // not a valid number
        fireEvent.change(screen.getByPlaceholderText("00000 00000"), { target: { value: "9876543210" } });
        await waitFor(() => expect(saveButton()).toBeEnabled());
        fireEvent.click(saveButton());

        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        const [url, body] = postApi.mock.calls.find(([u]) => String(u).endsWith("/complete-registration"))!;
        expect(url).toBe(`/customer/${STORE}/complete-registration`);
        expect(body).toEqual({ firstName: "Ameer", lastName: "Ali", email: "", phone: "+919876543210" });
    });

    it("for a phone sign-in, the email is optional but must be valid when typed", async () => {
        mockApi(customer({ email: undefined, phone: "+971501234567" }));
        postApi.mockResolvedValue({ data: { success: true, data: { customer: customer({ firstName: "Ameer" }) } } });
        renderSite();
        await screen.findByRole("dialog", { name: "Complete your profile" });
        expect(screen.getByText("Signed in as +971501234567")).toBeInTheDocument();
        expect(screen.queryByText(/Phone Number/)).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Ameer" } });
        fireEvent.change(screen.getByLabelText(/Email Address/), { target: { value: "not-an-email" } });
        expect(saveButton()).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/Email Address/), { target: { value: "ameer@example.com" } });
        fireEvent.click(saveButton());

        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        const [, body] = postApi.mock.calls.find(([u]) => String(u).endsWith("/complete-registration"))!;
        expect(body).toEqual({ firstName: "Ameer", lastName: "", email: "ameer@example.com" });
    });

    it("shows the backend's error and stays open", async () => {
        mockApi(customer({ email: undefined, phone: "+971501234567" }));
        postApi.mockResolvedValue({ data: { success: false, message: "Email already registered with another account" } });
        renderSite();
        await screen.findByRole("dialog", { name: "Complete your profile" });

        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Ameer Ali" } });
        fireEvent.change(screen.getByLabelText(/Email Address/), { target: { value: "taken@example.com" } });
        fireEvent.click(saveButton());

        expect(await screen.findByText("Email already registered with another account")).toBeInTheDocument();
        expect(dialog()).toBeInTheDocument();
        expect(saveButton()).toBeEnabled();
    });

    it("Sign out signs the shopper out and closes it", async () => {
        mockApi(customer());
        postApi.mockResolvedValue({ data: { success: true } });
        renderSite();
        await screen.findByRole("dialog", { name: "Complete your profile" });

        fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

        await waitFor(() => expect(dialog()).not.toBeInTheDocument());
        expect(postApi).toHaveBeenCalledWith(`/customer/${STORE}/logout`, {}, { withCredentials: true });
        expect(refresh).toHaveBeenCalled();
    });
});

describe("signing in", () => {
    const SIGNUP_TOKEN = "s".repeat(43);

    async function signInWithEmailCode(verifyResponse: Record<string, unknown>, completeResponse?: Record<string, unknown>) {
        auth.token = null;
        mockApi(null);
        postApi.mockImplementation(async (url: string) => {
            if (url.endsWith("/login/initiate")) return { data: { success: true, data: { attemptsLeft: 3 } } };
            if (url.endsWith("/login/verify")) return { data: { success: true, data: verifyResponse } };
            if (url.endsWith("/signup/complete")) return { data: completeResponse };
            return { data: { success: true } };
        });
        const onClose = vi.fn();
        renderSite(<AuthModal isOpen onClose={onClose} storeId={STORE} shopName="Shop" />);

        fireEvent.change(await screen.findByPlaceholderText("Enter your email address"), { target: { value: "shopper@example.com" } });
        fireEvent.click(screen.getByRole("button", { name: /send otp/i }));
        await screen.findByText(/Enter the 4-digit code/i);
        const boxes = screen.getAllByRole("textbox") as HTMLInputElement[];
        ["1", "2", "3", "4"].forEach((d, i) => fireEvent.change(boxes[i]!, { target: { value: d } }));
        return onClose;
    }

    it("an existing customer is signed straight in", async () => {
        const onClose = await signInWithEmailCode({
            customer: customer({ firstName: "Ameer" }), isNew: false, requiresRegistration: false, token: "jwt",
        });

        await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
        expect(screen.queryByRole("button", { name: "Complete Profile" })).not.toBeInTheDocument();
        expect(clearGuestId).toHaveBeenCalled();
        expect(dialog()).not.toBeInTheDocument();
    });

    it("a new customer finishes signing up in the login popup; the account is created only then", async () => {
        const onClose = await signInWithEmailCode(
            { requiresSignup: true, signupToken: SIGNUP_TOKEN, signedInWith: { channel: "email", email: "shopper@example.com" } },
            { success: true, data: { customer: customer({ firstName: "Ameer", lastName: "Ali", phone: "+971501234567" }), isNew: true, token: "jwt" } }
        );

        const create = await screen.findByRole("button", { name: "Complete Profile" });
        // The email they signed in with: filled in and locked (Fype-Generic-UI's profile step).
        const lockedEmail = screen.getByLabelText(/Email Address/) as HTMLInputElement;
        expect(lockedEmail.value).toBe("shopper@example.com");
        expect(lockedEmail).toBeDisabled();
        expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();
        // Not signed in yet: the guest cart stays, and no "Complete your profile" popup.
        expect(clearGuestId).not.toHaveBeenCalled();
        expect(dialog()).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Ameer Ali" } });
        expect(create).toBeDisabled(); // phone required
        fireEvent.change(screen.getByPlaceholderText("00000 00000"), { target: { value: "9876543210" } });
        await waitFor(() => expect(create).toBeEnabled());
        fireEvent.click(create);

        await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
        const [url, body] = postApi.mock.calls.find(([u]) => String(u).endsWith("/signup/complete"))!;
        expect(url).toBe(`/customer/${STORE}/signup/complete`);
        expect(body).toEqual({ signupToken: SIGNUP_TOKEN, firstName: "Ameer", lastName: "Ali", email: "", phone: "+919876543210" });
        expect(clearGuestId).toHaveBeenCalled();
        expect(dialog()).not.toBeInTheDocument();
    });

    it("shows the backend's refusal and keeps the form", async () => {
        const onClose = await signInWithEmailCode(
            { requiresSignup: true, signupToken: SIGNUP_TOKEN, signedInWith: { channel: "email", email: "shopper@example.com" } },
            { success: false, message: "This phone number is already linked to another account" }
        );

        const create = await screen.findByRole("button", { name: "Complete Profile" });
        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Ameer" } });
        fireEvent.change(screen.getByPlaceholderText("00000 00000"), { target: { value: "9876543210" } });
        await waitFor(() => expect(create).toBeEnabled());
        fireEvent.click(create);

        expect(await screen.findByText("This phone number is already linked to another account")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Complete Profile" })).toBeEnabled();
        expect(onClose).not.toHaveBeenCalled();
        expect(clearGuestId).not.toHaveBeenCalled();
    });

    it("can't be closed without a name and phone: no close button, clicking outside does nothing", async () => {
        const onClose = await signInWithEmailCode(
            { requiresSignup: true, signupToken: SIGNUP_TOKEN, signedInWith: { channel: "email", email: "shopper@example.com" } }
        );

        await screen.findByRole("button", { name: "Complete Profile" });
        expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId("auth-modal-backdrop"));
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Complete Profile" })).toBeInTheDocument();
    });

    it("Change goes back to entering the email, where it can be closed again; nothing is saved", async () => {
        const onClose = await signInWithEmailCode(
            { requiresSignup: true, signupToken: SIGNUP_TOKEN, signedInWith: { channel: "email", email: "shopper@example.com" } }
        );

        fireEvent.click(await screen.findByRole("button", { name: "Change" }));

        expect(await screen.findByPlaceholderText("Enter your email address")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Complete Profile" })).not.toBeInTheDocument();
        expect(postApi.mock.calls.some(([u]) => String(u).endsWith("/signup/complete"))).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(onClose).toHaveBeenCalled();
    });

    it("after a phone sign-in, the phone is locked and the email is optional", async () => {
        auth.token = null;
        mockApi(null);
        const baseGet = getApi.getMockImplementation()!;
        getApi.mockImplementation(async (url: string, ...rest: unknown[]) =>
            url.includes("/platform") || url.includes("/authentication/channel")
                ? { data: { success: true, data: { channels: ["email", "whatsapp"] } } }
                : baseGet(url, ...rest)
        );
        postApi.mockImplementation(async (url: string) => {
            if (url.endsWith("/login/initiate")) return { data: { success: true, data: { attemptsLeft: 3 } } };
            if (url.endsWith("/login/verify")) {
                return { data: { success: true, data: {
                    requiresSignup: true, signupToken: SIGNUP_TOKEN, signedInWith: { channel: "whatsapp", phone: "+919876543210" },
                } } };
            }
            if (url.endsWith("/signup/complete")) {
                return { data: { success: true, data: { customer: customer({ firstName: "Ravi", phone: "+919876543210", email: undefined }), isNew: true, token: "jwt" } } };
            }
            return { data: { success: true } };
        });
        const onClose = vi.fn();
        renderSite(<AuthModal isOpen onClose={onClose} storeId={STORE} shopName="Shop" />);

        fireEvent.click(await screen.findByRole("button", { name: /Phone Number/ }));
        fireEvent.change(screen.getByPlaceholderText("00000 00000"), { target: { value: "9876543210" } });
        const send = screen.getByRole("button", { name: /send otp/i });
        await waitFor(() => expect(send).toBeEnabled());
        fireEvent.click(send);
        await screen.findByText(/Enter the 4-digit code/i);
        const boxes = screen.getAllByRole("textbox") as HTMLInputElement[];
        ["1", "2", "3", "4"].forEach((d, i) => fireEvent.change(boxes[i]!, { target: { value: d } }));

        const complete = await screen.findByRole("button", { name: "Complete Profile" });
        expect(screen.getByText(/\(optional\)/)).toBeInTheDocument();
        expect((screen.getByLabelText(/Email Address/) as HTMLInputElement).disabled).toBe(false);
        expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument(); // on the locked phone

        fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Ravi" } });
        expect(complete).toBeEnabled(); // no email needed
        fireEvent.click(complete);

        await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
        const [, body] = postApi.mock.calls.find(([u]) => String(u).endsWith("/signup/complete"))!;
        expect(body).toEqual({ signupToken: SIGNUP_TOKEN, firstName: "Ravi", lastName: "", email: "" });
    });
});
