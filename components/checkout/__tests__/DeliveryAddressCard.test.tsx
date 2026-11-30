import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import DeliveryAddressCard from "../DeliveryAddressCard";
import { ADDRESS_REQUIRED_MESSAGE } from "../checkoutUtils";
import type { Address } from "@/redux/slices/userSlice";
import { StoreCurrencyProvider } from "@/components/shared/StoreCurrency";
import { StoreTimeZoneProvider } from "@/components/shared/StoreDate";

const ADDRESS = {
    _id: "a1",
    addressId: "addr1",
    firstName: "Test",
    lastName: "User",
    phoneNumber: "9999999999",
    addressLine1: "123 Main St",
    city: "Mumbai",
    state: "MH",
    country: "IN",
    postalCode: "400001",
    isDefault: true,
} as unknown as Address;

const renderCard = (props: Partial<React.ComponentProps<typeof DeliveryAddressCard>>) =>
    render(<DeliveryAddressCard addresses={[]} selected={null} onChange={vi.fn()} onAdd={vi.fn()} {...props} />);

describe("DeliveryAddressCard - missing address validation", () => {
    it("shows a compact add button and no error until the shopper tries to order", () => {
        renderCard({});

        expect(screen.getByRole("button", { name: "+ Add delivery address" })).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows the error when there is no address", () => {
        renderCard({ error: ADDRESS_REQUIRED_MESSAGE });

        expect(screen.getByRole("alert")).toHaveTextContent(ADDRESS_REQUIRED_MESSAGE);
    });

    it("hides the error as soon as an address is selected", () => {
        renderCard({ addresses: [ADDRESS], selected: ADDRESS, error: ADDRESS_REQUIRED_MESSAGE });

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByText(/123 Main St/)).toBeInTheDocument();
    });
});

describe("DeliveryAddressCard - not serviceable", () => {
    it("names the pincode for an address that has one", () => {
        renderCard({ addresses: [ADDRESS], selected: ADDRESS, notServiceable: true });
        expect(screen.getByText(/This pincode is not serviceable/)).toBeInTheDocument();
    });

    it("talks about the area for a UAE address, which has no pincode", () => {
        const uae = { ...ADDRESS, city: "Al Barsha", state: "Dubai", country: "AE", postalCode: "" } as unknown as Address;
        renderCard({ addresses: [uae], selected: uae, notServiceable: true });
        expect(screen.getByText(/We don't deliver to this area yet/)).toBeInTheDocument();
        expect(screen.queryByText(/pincode/i)).not.toBeInTheDocument();
    });
});

describe("DeliveryAddressCard - estimated delivery", () => {
    // 21:30 UTC on 2 Dec is 3 Dec in Dubai; the courier's estimate shows as the store's date.
    const renderIn = (timeZone: string | null, tatInfo: string) =>
        render(
            <StoreCurrencyProvider currency="AED">
                <StoreTimeZoneProvider timeZone={timeZone}>
                    <DeliveryAddressCard addresses={[ADDRESS]} selected={ADDRESS} onChange={vi.fn()} onAdd={vi.fn()} tatInfo={tatInfo} />
                </StoreTimeZoneProvider>
            </StoreCurrencyProvider>
        );

    it("shows the store's date instead of the raw timestamp", () => {
        renderIn("Asia/Dubai", "2026-12-02T21:30:00.000Z");
        expect(screen.getByText("Estimated delivery: 3 Dec 2026")).toBeInTheDocument();
    });

    it("keeps text it can't read as a date", () => {
        renderIn(null, "3-5 days");
        expect(screen.getByText("Estimated delivery: 3-5 days")).toBeInTheDocument();
    });
});
