"use client";

// The details a shopper gives to finish signing up: a name, a phone (required) and an
// optional email. Used by AuthModal's signup step (new shoppers - the account is created
// only when this is sent; layout from Fype-Generic-UI's SignInPage "profile" step) and by
// CompleteProfileModal (accounts made before that, still nameless). The contact they
// signed in with was already checked by the sign-in code; the other one is just collected.

import { useId, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { PhoneInput } from "@/components/checkout/ui/PhoneInput";
import { splitName } from "@/components/checkout/checkoutUtils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** PhoneInput reports just the country code ("+971") while the number is empty. */
const isPhoneEmpty = (value: string) => /^\+?\d{0,3}$/.test(value.replace(/\s/g, ""));

const noop = () => {};

export interface SignupDetails {
    firstName: string;
    lastName: string;
    /** "" when not asked or left empty: the backend keeps what the account has. */
    email: string;
    /** Only when asked: "+<country code><number>", no spaces. */
    phone?: string;
}

/**
 * How each contact field shows:
 * - "locked": the one they signed in with - filled in, read-only, with "Change" (when onChangeSignIn is given)
 * - "ask": an empty field - email optional, phone required
 * - "hidden": not shown (the account already has it)
 */
export type ContactField = { mode: "locked"; value: string } | { mode: "ask" } | { mode: "hidden" };

interface SignupDetailsFormProps {
    email: ContactField;
    phone: ContactField;
    /** "Change" on a locked field: back to entering the email or phone to sign in with. */
    onChangeSignIn?: () => void;
    busy: boolean;
    error?: string;
    submitLabel: string;
    busyLabel: string;
    onSubmit: (details: SignupDetails) => void;
}

export default function SignupDetailsForm({
    email: emailField,
    phone: phoneField,
    onChangeSignIn,
    busy,
    error,
    submitLabel,
    busyLabel,
    onSubmit,
}: SignupDetailsFormProps) {
    const id = useId();
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [isPhoneValid, setIsPhoneValid] = useState(false);

    const askEmail = emailField.mode === "ask";
    const askPhone = phoneField.mode === "ask";
    const emailEntered = askEmail && email.trim() !== "";
    const emailOk = !emailEntered || EMAIL_RE.test(email.trim());
    const phoneOk = !askPhone || (!isPhoneEmpty(phone) && isPhoneValid);
    const canSubmit = Boolean(name.trim()) && emailOk && phoneOk && !busy;

    const submit = () => {
        if (!canSubmit) return;
        onSubmit({
            ...splitName(name),
            email: emailEntered ? email.trim() : "",
            ...(askPhone ? { phone: phone.replace(/\s/g, "") } : {}),
        });
    };

    const labelClass = "block text-[13px] font-semibold text-gray-700";
    const inputClass =
        "w-full border rounded-[12px] px-4 h-[44px] text-[15px] sm:text-[14px] text-gray-900 outline-none focus:border-gray-900 transition-all shadow-sm";

    const fieldLabel = (htmlFor: string | undefined, text: string, extra: ReactNode, locked: boolean) => (
        <div className="flex items-center justify-between mb-1.5 sm:mb-2">
            <label htmlFor={htmlFor} className={labelClass}>
                {text} {extra}
            </label>
            {locked && onChangeSignIn && (
                <button
                    type="button"
                    onClick={onChangeSignIn}
                    disabled={busy}
                    className="text-[12px] font-bold text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
                >
                    Change
                </button>
            )}
        </div>
    );

    return (
        <div className="flex flex-col">
            <div className="flex flex-col gap-3 sm:gap-4 mb-5 sm:mb-6">
                <div>
                    <label htmlFor={`${id}-name`} className={`${labelClass} mb-1.5 sm:mb-2`}>
                        Full Name
                    </label>
                    <input
                        id={`${id}-name`}
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") submit();
                        }}
                        placeholder="Enter your full name"
                        autoComplete="name"
                        autoFocus
                        disabled={busy}
                        className={`${inputClass} bg-white border-gray-200`}
                    />
                </div>

                {emailField.mode !== "hidden" && (
                    <div>
                        {fieldLabel(
                            `${id}-email`,
                            "Email Address",
                            askEmail && <span className="font-normal text-gray-400">(optional)</span>,
                            emailField.mode === "locked"
                        )}
                        {emailField.mode === "locked" ? (
                            <input
                                id={`${id}-email`}
                                type="email"
                                value={emailField.value}
                                readOnly
                                disabled
                                className={`${inputClass} border-gray-200 bg-gray-50 text-gray-500 cursor-not-allowed`}
                            />
                        ) : (
                            <input
                                id={`${id}-email`}
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Enter your email address"
                                autoComplete="email"
                                disabled={busy}
                                className={`${inputClass} ${emailOk ? "bg-white border-gray-200" : "border-red-300 bg-red-50/10"}`}
                            />
                        )}
                    </div>
                )}

                {phoneField.mode !== "hidden" && (
                    <div>
                        {fieldLabel(undefined, "Phone Number", null, phoneField.mode === "locked")}
                        {phoneField.mode === "locked" ? (
                            <div className="opacity-70 pointer-events-none grayscale" aria-disabled="true">
                                <PhoneInput value={phoneField.value} onChange={noop} />
                            </div>
                        ) : (
                            <div className={busy ? "opacity-70 pointer-events-none" : ""}>
                                <PhoneInput value={phone} onChange={setPhone} onValidityChange={setIsPhoneValid} />
                            </div>
                        )}
                    </div>
                )}
            </div>

            {error && (
                <p className="text-[13px] text-red-600 font-medium mb-3 flex items-start gap-1.5">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                </p>
            )}

            <button
                type="button"
                onClick={submit}
                disabled={!canSubmit}
                className={`w-full h-[44px] rounded-[12px] flex items-center justify-center gap-2 font-bold text-[15px] transition-all duration-200 ${
                    canSubmit
                        ? "bg-[#191919] hover:bg-black text-white shadow-[0_12px_36px_rgba(0,0,0,0.2)] active:scale-[0.98]"
                        : "bg-gray-100 text-gray-400 cursor-not-allowed border border-gray-200"
                }`}
            >
                {busy ? busyLabel : submitLabel}
            </button>
        </div>
    );
}
