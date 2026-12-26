import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import OrderStatusView, { OrderStatusProblem } from "../OrderStatusView";
import type { OrderStatusSummary } from "@/lib/storefront-api";

const push = vi.fn();
let signedIn = false;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/redux/hooks", () => ({ useAppSelector: (pick: (s: unknown) => unknown) => pick({ user: { isAuthenticated: signedIn } }) }));
vi.mock("@/components/shared/StoreLink", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/shared/AuthModal", () => ({ default: () => <div role="dialog">Sign in window</div> }));

const order = (over: Partial<OrderStatusSummary> = {}): OrderStatusSummary => ({
    orderNumber: "#1003", placedAt: "2026-12-20T10:00:00Z", status: "in_transit", estimatedDelivery: "2026-12-28T10:00:00Z",
    items: [{ name: "Mug", image: null, quantity: 2, options: { Color: "Blue", Size: "L" } }],
    shipments: [{ carrier: "DTDC", trackingNumber: "AWB1", status: "in_transit", updates: [{ status: "Picked up", at: "2026-12-21T10:00:00Z" }, { status: "Reached hub", at: "2026-12-22T10:00:00Z" }] }],
    ...over,
});
const show = (over?: Partial<OrderStatusSummary>) => render(<OrderStatusView order={order(over)} storeId="S1" shopName="Pat Store" />);

beforeEach(() => { signedIn = false; push.mockClear(); });

describe("OrderStatusView", () => {
    it("shows the status, the current step, the items and the newest tracking update first", () => {
        show();
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("In Transit");
        expect(screen.getByText(/#1003/)).toBeInTheDocument();
        expect(screen.getByText(/Expected by/)).toBeInTheDocument();
        expect(within(screen.getByRole("list", { name: "Order progress" })).getByText("In Transit").closest("li")).toHaveAttribute("aria-current", "step");
        expect(screen.getByText("Blue / L · Qty 2")).toBeInTheDocument();
        expect(screen.getByText("DTDC · AWB1")).toBeInTheDocument();
        const updates = screen.getByText("Reached hub").closest("ul")!;
        expect(within(updates).getAllByRole("listitem").map((li) => li.firstChild!.textContent)).toEqual(["Reached hub", "Picked up"]);
    });

    it.each([["cancelled", "Order Cancelled"], ["return_complete", "Order Returned"]])("%s: its own heading, no steps and no expected date", (status, heading) => {
        show({ status, shipments: [] });
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading);
        expect(screen.queryByRole("list", { name: "Order progress" })).toBeNull();
        expect(screen.queryByText(/Expected by/)).toBeNull();
        expect(screen.queryByText("Tracking")).toBeNull();
    });

    it("says when the courier will try again", () => {
        show({ status: "delivery_failed" });
        expect(screen.getByText(/will try again/)).toBeInTheDocument();
    });

    it("asks to sign in for the full order, and goes straight to the orders when signed in", () => {
        const { unmount } = show();
        fireEvent.click(screen.getByRole("button", { name: "Sign in to see the full order" }));
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        unmount();
        signedIn = true;
        show();
        fireEvent.click(screen.getByRole("button", { name: "See all your orders" }));
        expect(push).toHaveBeenCalledWith("/orders");
    });

    it("tells an unknown link from a backend that can't answer", () => {
        const { rerender } = render(<OrderStatusProblem unknown />);
        expect(screen.getByRole("heading")).toHaveTextContent("couldn't find this order");
        rerender(<OrderStatusProblem unknown={false} />);
        expect(screen.getByRole("heading")).toHaveTextContent("right now");
    });
});
