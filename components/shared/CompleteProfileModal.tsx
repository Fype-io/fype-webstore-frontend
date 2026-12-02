"use client";

// Shown, on every page, to a signed-in shopper whose account has no name. New shoppers
// no longer get here: their account is created only once AuthModal's signup step has
// their details. This is for accounts made before that, which are still nameless, on
// every visit until they add a name (closing the tab or reloading doesn't skip it). It
// asks for the same details as signup (SignupDetailsForm), and can't be closed: the
// shopper adds them or signs out. Shared across all themes, like AuthModal.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppDispatch } from "@/redux/hooks";
import { completeRegistration, logout, type User } from "@/redux/slices/userSlice";
import SignupDetailsForm, { type SignupDetails } from "./SignupDetailsForm";

interface CompleteProfileModalProps {
    storeId: string;
    user: User;
}

export default function CompleteProfileModal({ storeId, user }: CompleteProfileModalProps) {
    const dispatch = useAppDispatch();
    const router = useRouter();

    const hasEmail = Boolean(user.email?.trim());
    const hasPhone = Boolean(user.phone?.trim());

    const [saving, setSaving] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const [error, setError] = useState("");
    const busy = saving || signingOut;

    const handleSave = async (details: SignupDetails) => {
        setError("");
        setSaving(true);
        try {
            await dispatch(completeRegistration({ storeId, registrationData: details })).unwrap();
            // The account now has a name: Providers stops rendering this.
        } catch (err: unknown) {
            setError(typeof err === "string" ? err : "Couldn't save your details. Please try again.");
            setSaving(false);
        }
    };

    const handleSignOut = async () => {
        setSigningOut(true);
        await dispatch(logout({ storeId }));
        router.refresh();
    };

    const signedInAs = hasEmail && hasPhone ? `${user.email} · ${user.phone}` : hasEmail ? user.email : user.phone;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="complete-profile-title"
            className="fixed inset-0 z-[80] flex flex-col sm:flex-row items-end sm:items-center justify-center font-sans bg-black/40 sm:p-4"
        >
            <div className="bg-white w-full sm:max-w-[440px] rounded-t-[32px] sm:rounded-2xl shadow-2xl z-10 relative flex flex-col mt-auto sm:mt-0 max-h-[95vh] overflow-y-auto">
                <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mt-4 mb-2 sm:hidden shrink-0" />

                <div className="px-5 sm:px-8 pt-2 sm:pt-8 pb-4 shrink-0">
                    <h1 id="complete-profile-title" className="text-[20px] sm:text-[22px] font-bold text-gray-900 leading-tight tracking-tight">
                        Complete your profile
                    </h1>
                    <p className="text-[14px] text-gray-500 mt-1 font-medium">
                        {hasPhone
                            ? "Add your name to finish setting up your account."
                            : "Add your name and phone number to finish setting up your account."}
                    </p>
                </div>

                <div className="px-5 sm:px-8 pb-6 sm:pb-8 flex flex-col">
                    {signedInAs && <p className="text-[13px] text-gray-500 mb-4">Signed in as {signedInAs}</p>}

                    <SignupDetailsForm
                        email={hasEmail ? { mode: "hidden" } : { mode: "ask" }}
                        phone={hasPhone ? { mode: "hidden" } : { mode: "ask" }}
                        busy={busy}
                        error={error}
                        submitLabel="Save"
                        busyLabel="Saving..."
                        onSubmit={handleSave}
                    />

                    <button
                        type="button"
                        onClick={handleSignOut}
                        disabled={busy}
                        className="mt-4 self-center text-[13px] font-medium text-gray-500 hover:text-gray-800 hover:underline disabled:text-gray-300 disabled:no-underline"
                    >
                        {signingOut ? "Signing out..." : "Sign out"}
                    </button>
                </div>
            </div>
        </div>
    );
}
