import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Order } from "@/redux/slices/userSlice";

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

const getApi = vi.fn();
vi.mock("@/lib/client-api", () => ({ getApi: (...args: unknown[]) => getApi(...args) }));

import OrderDetail from "../OrderDetails";
import { shippingTaxLabel } from "@/utils/taxCalculator";

const order = (over: Partial<Order> = {}): Order =>
    ({
        orderId: "o-1", orderNumber: "#1003", status: "pending", paymentStatus: "unpaid", paymentMethod: "manual",
        createdAt: "2026-10-30T00:00:00Z", currency: "AED", items: [{ productId: "p", name: "Oud Perfume 100ml", price: 200, quantity: 1, subtotal: 200 }],
        subtotal: 200, tax: 12.75, shipping: 15, discount: 0, total: 227.75,
        ...over,
    }) as unknown as Order;

beforeEach(() => {
    getApi.mockReset().mockRejectedValue(new Error("no invoices here"));
});

describe("OrderDetails: tax rows", () => {
    it("shows the items' tax at its own rate and the tax on shipping as its own row", () => {
        render(<OrderDetail storeId="S-1" order={order({ tax_lines: [{ type: "VAT", rate: 6, amount: 12.75 }], item_tax_lines: [{ type: "VAT", rate: 6, amount: 12 }], shipping_tax: 0.75 })} />);
        expect(screen.getByText("VAT (6%)")).toBeInTheDocument();
        expect(screen.getByText(/12\.00$/)).toBeInTheDocument();
        expect(screen.getByText("VAT on shipping")).toBeInTheDocument();
        expect(screen.getByText(/0\.75$/)).toBeInTheDocument();
    });

    it("an older order without item_tax_lines keeps its combined row and adds no shipping row", () => {
        render(<OrderDetail storeId="S-1" order={order({ tax: 10.75, tax_lines: [{ type: "VAT", rate: 5, amount: 10.75 }] })} />);
        expect(screen.getByText("VAT (5%)")).toBeInTheDocument();
        expect(screen.queryByText("VAT on shipping")).not.toBeInTheDocument();
    });

    it("no tax on shipping: no shipping row", () => {
        render(<OrderDetail storeId="S-1" order={order({ tax: 10, tax_lines: [{ type: "VAT", rate: 5, amount: 10 }], item_tax_lines: [{ type: "VAT", rate: 5, amount: 10 }], shipping_tax: 0 })} />);
        expect(screen.queryByText("VAT on shipping")).not.toBeInTheDocument();
    });
});

describe("OrderDetails: invoices", () => {
    const list = { data: { data: { invoices: [{ invoiceId: "I1", kind: "invoice", title: "Tax invoice", number: "INV/26-27/00001" }, { invoiceId: "C1", kind: "credit_note", title: "Credit note", number: "CN/26-27/00001" }] } } };

    it("downloads the shopper's invoice and credit note", async () => {
        const saved: string[] = [];
        vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
        getApi.mockImplementation((url: string) => Promise.resolve(url.endsWith("/pdf") ? { data: new Blob(["pdf"]) } : list));
        render(<OrderDetail storeId="S-1" order={order()} />);
        fireEvent.click(await screen.findByRole("button", { name: /Download invoice/ }));
        await waitFor(() => expect(saved).toEqual(["Tax-invoice-INV-26-27-00001.pdf"]));
        expect(getApi).toHaveBeenLastCalledWith("/commerce/S-1/orders/o-1/invoices/I1/pdf", expect.objectContaining({ responseType: "blob" }));
        expect(screen.getByRole("button", { name: /Download credit note CN\/26-27\/00001/ })).toBeInTheDocument();
        click.mockRestore();
    });

    it("shows nothing when the order has none or the store can't answer", async () => {
        render(<OrderDetail storeId="S-1" order={order()} />);
        await waitFor(() => expect(getApi).toHaveBeenCalled());
        expect(screen.queryByRole("button", { name: /Download/ })).not.toBeInTheDocument();
    });

    it("says so when the download fails", async () => {
        getApi.mockResolvedValueOnce(list);
        render(<OrderDetail storeId="S-1" order={order()} />);
        fireEvent.click(await screen.findByRole("button", { name: /Download invoice/ }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Please try again");
    });
});

describe("shippingTaxLabel", () => {
    it("names India's split GST and any other tax by its own name", () => {
        expect(shippingTaxLabel([{ type: "CGST" }, { type: "SGST" }])).toBe("GST on shipping");
        expect(shippingTaxLabel([{ type: "IGST" }])).toBe("GST on shipping");
        expect(shippingTaxLabel([{ type: "VAT" }])).toBe("VAT on shipping");
        expect(shippingTaxLabel([])).toBe("Tax on shipping");
    });
});
