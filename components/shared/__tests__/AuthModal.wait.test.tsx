import { beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError, type AxiosResponse } from "axios";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";

const api = vi.hoisted(() => ({ getApi: vi.fn(), postApi: vi.fn() }));
vi.mock("@/lib/client-api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/client-api")>()),
    ...api,
}));
vi.mock("@/lib/tracking-api", () => ({ trackShipment: vi.fn() }));

import AuthModal from "../AuthModal";
import { makeStore } from "@/redux/store";

/** What the backend answers when it won't send a code (errors.ts: CustomError with data.retryAfter). */
const refusal = (retryAfter?: number) =>
    new AxiosError("refused", "ERR_BAD_RESPONSE", undefined, undefined, {
        status: 500,
        data: { success: false, code: "OTP_SEND_FAILED", message: "Too many attempts. Please try again later.", data: { retryAfter } },
    } as AxiosResponse);

const emailBox = () => screen.findByPlaceholderText("Enter your email address");
const sendButton = () => screen.getByRole("button", { name: /send otp/i }) as HTMLButtonElement;
async function askForCode(email = "one@example.com") {
    render(
        <Provider store={makeStore()}>
            <AuthModal isOpen onClose={() => {}} storeId="STORE-X" shopName="Shop" />
        </Provider>
    );
    fireEvent.change(await emailBox(), { target: { value: email } });
    fireEvent.click(sendButton());
}

describe("sign-in window: how long to wait for another code", () => {
    beforeEach(() => {
        api.getApi.mockReset().mockResolvedValue({ data: { success: true, data: { channels: ["email"] } } });
        api.postApi.mockReset();
    });

    it("shows the backend's own wait, in minutes", async () => {
        api.postApi.mockRejectedValue(refusal(2_500));
        await askForCode();
        expect(await screen.findByText("Please wait 42 minutes before requesting a new OTP")).toBeTruthy();
        expect(sendButton().disabled).toBe(true);
    });

    it("shows a short wait in seconds", async () => {
        api.postApi.mockRejectedValue(refusal(20));
        await askForCode();
        expect(await screen.findByText("Please wait 20s before requesting a new OTP")).toBeTruthy();
    });

    it("falls back to a minute when the backend doesn't say", async () => {
        api.postApi.mockRejectedValue(refusal());
        await askForCode();
        expect(await screen.findByText("Please wait 1 minute before requesting a new OTP")).toBeTruthy();
    });

    it("the wait is for that email only: another one can ask at once, the first still has to wait", async () => {
        api.postApi.mockRejectedValue(refusal(2_500));
        await askForCode("one@example.com");
        await screen.findByText(/Please wait 42 minutes/);
        fireEvent.change(await emailBox(), { target: { value: "two@example.com" } });
        expect(screen.queryByText(/Please wait/)).toBeNull();
        expect(sendButton().disabled).toBe(false);
        fireEvent.change(await emailBox(), { target: { value: "one@example.com" } });
        expect(screen.getByText(/Please wait 42 minutes/)).toBeTruthy();
    });

    it("after a code is sent, the resend link still counts 30 seconds", async () => {
        api.postApi.mockResolvedValue({ data: { success: true, data: { attemptsLeft: 3 } } });
        await askForCode();
        expect(await screen.findByText("Resend OTP in 30s")).toBeTruthy();
    });
});
