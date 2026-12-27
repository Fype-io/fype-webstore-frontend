"use client";

import { shippingTaxLabel, taxLineLabel } from "@/utils/taxCalculator";
import { useState } from "react";
import Link from "@/components/shared/StoreLink";
import type { Order } from "@/redux/slices/userSlice";
import OrderInvoices from "./OrderInvoices";
import OrderTracking from "./OrderTracking";
import { useStoreCurrency } from "@/components/shared/StoreCurrency";
import { formatPrice } from "@/lib/currency";
import { ORDER_NOW_NOTE } from "@/components/checkout/checkoutUtils";

interface OrderDetailProps {
    order: Order;
    storeId: string;
}

// What a shipment without a tracking number yet is doing, from its status (the order list shows the same status).
function shipmentStatusText(status?: string): string {
    const value = (status || "").toLowerCase();
    if (value === "delivered") return "Delivered";
    if (value === "shipped" || value === "out_for_delivery" || value === "in_transit") return "Shipped";
    if (value === "pending" || value === "processing" || value === "confirmed") return "Preparing your order";
    return "Not yet dispatched";
}

/** " (SUMMER20)": the coupons behind the discount, or behind the free shipping. */
function couponsOf(order: Order, shipping: boolean): string {
    const codes = (order.coupons ?? []).filter((c) => (c.type === "free_shipping") === shipping).map((c) => c.code);
    return codes.length ? ` (${codes.join(", ")})` : "";
}

export default function OrderDetail({ order, storeId }: OrderDetailProps) {
    const { currency } = useStoreCurrency();
    // The order's own currency (saved since checkout became server-priced), else the store's.
    const money = (amount: number) => formatPrice(amount, order.currency || currency, 2);
    // The items' tax by type; the tax on shipping is its own row below. An older API has one combined list and no shipping tax.
    const taxRows = (order.item_tax_lines ?? order.tax_lines ?? []).filter((line) => line.amount > 0);
    const [trackingInfo, setTrackingInfo] = useState<{ number: string; isOrderNumber: boolean; carrier?: string; orderStatus?: string } | null>(null);

    const allShipments =
        order.shipments && order.shipments.length > 0
            ? order.shipments
            : [{ status: order.status, awbNumber: order.trackingNumber || undefined, provider: order.shipmentProvider, carrier: order.shipmentProvider, items: order.items }];

    return (
        <div className="space-y-6 max-w-5xl mx-auto">
            <div className="flex items-center gap-4 mb-4">
                <Link href="/orders" className="p-2 hover:bg-gray-100 rounded-full transition-colors" aria-label="Back to orders">
                    <span className="material-symbols-outlined text-gray-900">chevron_left</span>
                </Link>
                <h2 className="text-3xl font-bold tracking-tight text-gray-900">Order {order.orderNumber}</h2>
            </div>

            {/* Placed with "Order now" (no gateway, no COD): not paid, and not cash on delivery. */}
            {order.paymentMethod === "manual" && order.paymentStatus === "unpaid" && (
                <div role="status" className="p-4 bg-gray-50 border border-gray-100 rounded-2xl text-sm text-gray-700">
                    {ORDER_NOW_NOTE}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-8">
                    <div className="bg-white border border-gray-100 rounded-3xl shadow-sm overflow-hidden">
                        <div className="px-8 py-6 border-b border-gray-50">
                            <h3 className="text-sm font-semibold tracking-tight text-gray-900">
                                Order Items <span className="text-gray-400 text-xs font-medium lowercase tracking-normal ml-2">({allShipments.length} {allShipments.length === 1 ? "shipment" : "shipments"})</span>
                            </h3>
                        </div>

                        <div className="p-8 space-y-12">
                            {allShipments.map((shipment, sIdx) => (
                                <div key={sIdx} className="space-y-6">
                                    {shipment.awbNumber && (
                                        <div className="flex items-center gap-4">
                                            <div className="h-px flex-grow bg-gray-100" />
                                            <span className="text-xs font-mono font-medium text-gray-500 bg-white px-4 py-1.5 rounded-full border border-gray-100 shadow-sm">
                                                Tracking #{shipment.awbNumber}
                                            </span>
                                            <div className="h-px flex-grow bg-gray-100" />
                                        </div>
                                    )}

                                    <div className="space-y-8">
                                        {(shipment.items || []).map((item, iIdx) => (
                                            <div key={iIdx} className="flex items-center justify-between">
                                                <div className="flex items-center gap-6">
                                                    <div className="w-20 h-20 bg-gray-50 rounded-2xl border border-gray-100 overflow-hidden shrink-0">
                                                        {item.image ? (
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center">
                                                                <span className="material-symbols-outlined text-gray-200">package_2</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <h4 className="text-sm font-semibold tracking-tight text-gray-900">{item.name}</h4>
                                                        <p className="text-xs text-gray-500 font-medium mt-2">Quantity: {item.quantity}</p>
                                                    </div>
                                                </div>
                                                <span className="text-sm font-semibold text-gray-900">{money(item.price)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}

                            <div className="pt-10 border-t border-gray-100 space-y-5">
                                <div className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                    <span>Subtotal</span>
                                    <span>{money(order.subtotal ?? order.total - (order.tax || 0) - (order.shipping || 0))}</span>
                                </div>
                                {order.tax > 0 && taxRows.length > 0
                                    ? taxRows.map((line) => (
                                        <div key={line.type} className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                            <span>{taxLineLabel(line)}</span>
                                            <span>{money(line.amount)}</span>
                                        </div>
                                    ))
                                    : order.tax > 0 && (
                                        <div className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                            <span>Tax</span>
                                            <span>{money(order.tax)}</span>
                                        </div>
                                    )}
                                {(order.shipping_tax ?? 0) > 0 && (
                                    <div className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                        <span>{shippingTaxLabel(taxRows)}</span>
                                        <span>{money(order.shipping_tax ?? 0)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                    <span>Shipping{couponsOf(order, true)}</span>
                                    {order.shipping > 0 ? <span>{money(order.shipping)}</span> : <span className="text-green-600 font-semibold">Free</span>}
                                </div>
                                {order.discount > 0 && (
                                    <div className="flex justify-between text-sm font-medium tracking-tight text-gray-600">
                                        <span>Discount{couponsOf(order, false)}</span>
                                        <span className="text-red-500">-{money(order.discount)}</span>
                                    </div>
                                )}
                                <div className="pt-8 mt-2 border-t border-gray-100 flex justify-between items-center text-gray-900">
                                    <span className="text-base font-medium tracking-tight">Total Amount</span>
                                    <span className="text-2xl font-bold tracking-tight">{money(order.total)}</span>
                                </div>
                                <OrderInvoices storeId={storeId} orderId={order.orderId} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="space-y-8">
                    <div className="bg-white border border-gray-100 rounded-3xl shadow-sm overflow-hidden">
                        <div className="px-8 py-6 border-b border-gray-50">
                            <h3 className="text-sm font-semibold tracking-tight text-gray-900">Track Shipment</h3>
                        </div>
                        <div className="p-8 space-y-6">
                            {allShipments.map((shipment, idx) => (
                                <div key={idx} className="p-6 bg-gray-50/50 rounded-2xl border border-gray-100 space-y-5">
                                    <div className="flex items-center gap-4">
                                        <div className="p-2.5 bg-white rounded-xl border border-gray-100 shadow-sm">
                                            <span className="material-symbols-outlined text-gray-900">local_shipping</span>
                                        </div>
                                        <div>
                                            <p className="text-sm font-mono font-medium text-gray-700 block">{shipment.awbNumber ? `Tracking #${shipment.awbNumber}` : shipmentStatusText(shipment.status)}</p>
                                            <p className="text-xs font-medium text-gray-500 mt-1 uppercase tracking-wider">
                                                {shipment.items?.length || order.items.length} {(shipment.items?.length || order.items.length) === 1 ? "Item" : "Items"}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setTrackingInfo({ number: shipment.awbNumber || order.orderNumber, isOrderNumber: !shipment.awbNumber, carrier: shipment.provider || shipment.carrier, orderStatus: shipment.status || order.status })}
                                        className="w-full py-4 bg-black text-white text-xs font-medium tracking-wide rounded-xl hover:bg-gray-800 transition-all"
                                    >
                                        Track shipment
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {trackingInfo && (
                <OrderTracking storeId={storeId} trackingNumber={trackingInfo.number} isOrderNumber={trackingInfo.isOrderNumber} provider={trackingInfo.carrier} orderStatus={trackingInfo.orderStatus} onClose={() => setTrackingInfo(null)} />
            )}
        </div>
    );
}
