"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/shared/StoreLink";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import {
    addAddress,
    clearCart,
    createOrder,
    deleteAddress,
    fetchAddresses,
    removeFromCart,
    updateAddress,
    updateCartItem,
    type Address,
    type CartItem,
} from "@/redux/slices/userSlice";
import { calculateShippingRate, getExpectedTAT } from "@/lib/shipping-api";
import { fetchStockForCartItems } from "@/lib/stock-api";
import { useRazorpayAdapter } from "@/hooks/useRazorpayAdapter";
import { useStripeAdapter } from "@/hooks/useStripeAdapter";
import type { PaymentMethodOption } from "@/types/checkoutGateway";
import AuthModal from "@/components/shared/AuthModal";
import AddAddressPanel from "./AddAddressPanel";
import CartItemsCard from "./CartItemsCard";
import CheckoutCta from "./CheckoutCta";
import CheckoutHeader from "./CheckoutHeader";
import DeliveryAddressCard from "./DeliveryAddressCard";
import PaymentMethodList from "./PaymentMethodList";
import PaymentSummaryCard from "./PaymentSummaryCard";
import CouponBox from "./CouponBox";
import { useCheckoutCoupons } from "@/hooks/useCheckoutCoupons";
import StripeExpressCheckout, { enabledWallets, stripeWalletMethods, walletOf, type StripeExpressConfig, type WalletAvailability } from "./StripeExpressCheckout";
import SelectAddressPanel from "./SelectAddressPanel";
import {
    ADDRESS_REQUIRED_MESSAGE,
    addressKey,
    CHECKOUT_UNAVAILABLE_MESSAGE,
    codAvailability,
    isAddressRateReason,
    ORDER_NOW_NOTE,
    type CheckoutViewState,
    type CodSetting,
    type PaymentMethodId,
} from "./checkoutUtils";
import { defaultAddressCountry, quotesByCity, type ShipmentProvider } from "@/lib/shipment-provider";
import { orderHref } from "@/lib/order-url";
import { orderTrackingPayload, purchaseEventId, track } from "@/lib/analytics/track";
import { countVisit } from "@/lib/visits";

interface CheckoutViewProps {
    storeId: string;
    shopName?: string;
    hasDeliveryApp: boolean;
    hasManualShipping: boolean;
    /** The store's resolved shipment provider (lib/shipment-provider.ts); COD needs one that collects cash. */
    shipmentProvider: ShipmentProvider;
    /** Registered, adapter-backed gateway keys active for this store (e.g.
     * ['razorpay'], ['stripe'], both, or []) - see useActiveGateways. */
    activeGateways: string[];
    stripePublishableKey?: string;
    /** Which Stripe methods the store allows (public settings); adds a Google Pay / Apple Pay row per enabled wallet. */
    stripeExpress?: StripeExpressConfig;
    /** The store's currency code; the wallet buttons need it before any payment exists. */
    currency?: string;
    /** The store's cash-on-delivery setting (public settings payment.cod). */
    cod?: CodSetting;
    /** Added to the total when paying cash on delivery (codChargeOf); 0 for none. */
    codCharge?: number;
}

const getCartHash = (items: { productId: string; variantId?: string; quantity: number }[]) =>
    [...items]
        .sort((a, b) => a.productId.localeCompare(b.productId))
        .map((i) => `${i.productId}:${i.variantId || ""}:${i.quantity}`)
        .join("|");

/** The Purchase the browser records for a placed order (same event id as the server's). */
function trackPurchase(order: { orderId: string; total: number; currency?: string | null; items?: Array<{ productId: string; variantId?: string; quantity: number; price: number }> }) {
    const contents = (order.items ?? []).map((i) => ({ id: i.variantId || i.productId, quantity: i.quantity, item_price: i.price }));
    track(
        "Purchase",
        {
            value: Number(order.total) || 0,
            ...(order.currency ? { currency: order.currency } : {}),
            content_ids: contents.map((c) => c.id),
            content_type: "product",
            contents,
            num_items: contents.reduce((n, c) => n + c.quantity, 0),
            order_id: order.orderId,
        },
        { eventID: purchaseEventId(order.orderId) }
    );
}

export default function CheckoutView({
    storeId,
    shopName,
    hasDeliveryApp,
    hasManualShipping,
    shipmentProvider,
    activeGateways,
    stripePublishableKey,
    stripeExpress,
    currency,
    cod,
    codCharge = 0,
}: CheckoutViewProps) {
    const dispatch = useAppDispatch();
    const router = useRouter();
    const { user, isAuthenticated, cart, addresses } = useAppSelector((state) => state.user);

    // The store's traffic reports: checkout reached, with something to buy.
    const hasItems = Boolean(cart?.items?.length);
    useEffect(() => {
        if (hasItems) countVisit(storeId, "checkout");
    }, [storeId, hasItems]);

    // Meta Pixel / GTM: checkout started, once per visit to this page, when the cart is known.
    const checkoutTracked = useRef(false);
    useEffect(() => {
        if (checkoutTracked.current || !cart?.items?.length) return;
        checkoutTracked.current = true;
        const contents = cart.items.map((i) => ({ id: i.variantId || i.productId, quantity: i.quantity, item_price: i.price }));
        track("InitiateCheckout", {
            content_ids: contents.map((c) => c.id),
            content_type: "product",
            contents,
            num_items: contents.reduce((n, c) => n + c.quantity, 0),
            value: Number(cart.subtotal) || 0,
            ...(currency ? { currency } : {}),
        });
    }, [cart, currency]);

    const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
    const [view, setView] = useState<CheckoutViewState>("checkout");
    const [selectedAddress, setSelectedAddress] = useState<Address | null>(null);
    const [editingAddress, setEditingAddress] = useState<Address | null>(null);
    const [addressToDelete, setAddressToDelete] = useState<string | null>(null);
    const [savingAddress, setSavingAddress] = useState(false);
    const [isOrderSummaryOpen, setIsOrderSummaryOpen] = useState(true);
    const [pickedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethodId | null>(null);
    const [tatInfo, setTatInfo] = useState<{ deliveryDate?: string } | null>(null);
    const [shipmentState, setShipmentState] = useState<{ serviceable: boolean; deliveryCharge: number | null; shippingTax?: number; reason?: string }>({
        serviceable: true,
        deliveryCharge: null,
    });
    const [isCalculatingShipping, setIsCalculatingShipping] = useState(false);
    const [processingOrder, setProcessingOrder] = useState(false);
    const [orderError, setOrderError] = useState<string | null>(null);
    const [cartItemError, setCartItemError] = useState<string | null>(null);
    // Shown on the address card only while no address is selected (DeliveryAddressCard).
    const [addressError, setAddressError] = useState<string | null>(null);
    const addressSectionRef = useRef<HTMLDivElement>(null);
    const [walletAvailability, setWalletAvailability] = useState<WalletAvailability>({});
    // A wallet picked before Stripe reported this device can't use it counts as unpicked.
    const pickedWallet = walletOf(pickedPaymentMethod);
    const selectedPaymentMethod = pickedWallet && walletAvailability[pickedWallet] === false ? null : pickedPaymentMethod;
    const selectedWallet = walletOf(selectedPaymentMethod);
    const [prevAddresses, setPrevAddresses] = useState(addresses);
    const lastCallRef = useRef<{ cartHash: string | null; pincode: string | null }>({ cartHash: null, pincode: null });

    // Coupons: while any is applied, the server's totals replace the ones worked out below.
    const couponBasis = cart?.items.length
        ? JSON.stringify([getCartHash(cart.items), cart.subtotal, selectedAddress && [selectedAddress.postalCode, selectedAddress.city, selectedAddress.state, selectedAddress.country]])
        : null;
    const coupons = useCheckoutCoupons(storeId, isAuthenticated ? couponBasis : null, selectedAddress as unknown as Record<string, unknown> | null);
    const quote = coupons.quote;
    const couponCodes = coupons.codes;
    // The coupons cover everything: the order is placed without a payment.
    const freeOrder = !!quote && quote.shippingKnown && quote.total <= 0;

    const shippingCost = quote?.shippingKnown ? quote.shipping : hasDeliveryApp || hasManualShipping ? (shipmentState.deliveryCharge ?? cart?.shipping ?? 0) : (cart?.shipping ?? 0);
    // COD needs a logistics app that collects the cash, then follows the store's
    // setting (on/off, minimum order value); a store that never saved it keeps the
    // old rule: COD only when no online gateway is active.
    const hasPaymentGateway = activeGateways.length > 0;
    // The cart's tax is on the items (plus any shipping tax it already knows of). A shipping charge rated at checkout
    // brings its own tax from the server, so the total shown is the amount that will be charged.
    const cartShippingTax = cart?.shippingTax || 0;
    // Only a charge that differs from the cart's own shipping brings new tax; the same charge is already in the cart's tax and tax lines.
    const shippingRatedHere = (hasDeliveryApp || hasManualShipping) && shipmentState.deliveryCharge !== null && shipmentState.deliveryCharge !== (cart?.shipping ?? 0);
    const shippingTax = quote ? quote.shippingTax : shippingRatedHere ? shipmentState.shippingTax || 0 : cartShippingTax;
    // An API that returns itemTaxLines has the shipping tax out of the per-type lines, so it is always shown as its own row;
    // an older one has it inside them, and only a charge rated here is shown separately.
    const summaryTaxLines = quote ? quote.taxLines : cart?.itemTaxLines ?? cart?.taxLines;
    const showShippingTaxRow = !!quote || cart?.itemTaxLines !== undefined || shippingRatedHere;
    const taxTotal = quote ? quote.tax : (cart?.tax || 0) - cartShippingTax + shippingTax;
    const orderTotal = quote ? quote.total : (cart?.subtotal || 0) + taxTotal + shippingCost - (cart?.discount || 0);
    const showCod = codAvailability(cod, hasPaymentGateway, orderTotal, shipmentProvider).offered;
    // COD is the only way to pay: chosen automatically, no method picker needed.
    const codOnly = showCod && !hasPaymentGateway;
    // Nothing else to pay with (no gateway, no COD): "Order now" places the order
    // unpaid and the store arranges payment. Never shown alongside either.
    const orderNow = !hasPaymentGateway && !showCod;
    const notServiceable = (hasDeliveryApp || hasManualShipping) && !shipmentState.serviceable;
    // Only an address problem is shown on the address card; anything else (a product with
    // no package, the store's shipping not set up, ...) isn't fixed by another address.
    const addressNotServiceable = notServiceable && isAddressRateReason(shipmentState.reason);
    const checkoutError = orderError ?? (notServiceable && !addressNotServiceable ? CHECKOUT_UNAVAILABLE_MESSAGE : null);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- re-sync the selection when the available methods change
        if (codOnly) setSelectedPaymentMethod("cod");
        else if (!showCod) setSelectedPaymentMethod((m) => (m === "cod" ? null : m));
    }, [codOnly, showCod]);

    // One adapter instance per active gateway - each hook internally no-ops
    // until its own SDK is actually needed (useRazorpayAdapter polls for the
    // globally-injected checkout.js only if mounted; useStripeAdapter only
    // calls loadStripe() when given a publishableKey). Neither's readiness
    // depends on the other.
    const razorpayAdapter = useRazorpayAdapter({ storeId, storeName: shopName });
    const stripeAdapter = useStripeAdapter({ storeId, publishableKey: activeGateways.includes("stripe") ? stripePublishableKey : undefined });

    const adaptersByGateway: Record<string, ReturnType<typeof useRazorpayAdapter>> = {
        razorpay: razorpayAdapter,
        stripe: stripeAdapter,
    };
    const activeAdapters = activeGateways.map((key) => adaptersByGateway[key]).filter((a): a is NonNullable<typeof a> => !!a);
    // Each wallet the store enabled is its own row after Stripe's card, listed even
    // when this device can't use it (greyed out), since the store chose to offer it.
    const walletMethods = stripeWalletMethods(stripeExpress, walletAvailability);
    const gatewayMethods: PaymentMethodOption[] = activeAdapters
        .filter((a) => a.isReady)
        .flatMap((a) => (a.key === "stripe" ? [...a.availableMethods, ...walletMethods] : a.availableMethods));
    // COD isn't owned by any gateway adapter - kept as a standalone entry,
    // same as before multi-gateway support, shown only when no gateway is active.
    const codMethod: PaymentMethodOption = {
        id: "cod",
        gatewayKey: "manual",
        title: "Cash on delivery",
        subtitle: "Pay with cash",
        ...(codCharge > 0 ? { amount: orderTotal + codCharge } : {}),
    };
    const availableMethods: PaymentMethodOption[] = showCod ? [...gatewayMethods, codMethod] : gatewayMethods;
    const isPaymentLoading = activeAdapters.some((a) => a.isLoading);
    const methodToGateway = new Map(availableMethods.map((m) => [m.id, m.gatewayKey]));

    useEffect(() => {
        if (isAuthenticated && storeId) dispatch(fetchAddresses({ storeId }));
    }, [dispatch, isAuthenticated, storeId]);

    if (addresses !== prevAddresses) {
        setPrevAddresses(addresses);
        if (addresses.length === 0) {
            setSelectedAddress(null);
        } else if (!selectedAddress || !addresses.some((a) => addressKey(a) === addressKey(selectedAddress))) {
            const preferred = addresses.find((a) => a.isDefault) || addresses[0];
            setSelectedAddress(preferred);
        }
    }

    const fetchManualShippingRate = async () => {
        if (!cart?.items.length) return;
        const cartHash = getCartHash(cart.items);
        if (lastCallRef.current.cartHash === cartHash && lastCallRef.current.pincode === "manual") return;
        lastCallRef.current = { cartHash, pincode: "manual" };
        setIsCalculatingShipping(true);
        try {
            const rate = await calculateShippingRate(storeId, "", cart.items, "manual");
            if (rate) setShipmentState({ serviceable: rate.serviceable, deliveryCharge: rate.deliveryCharge, shippingTax: rate.shippingTax, reason: rate.reason });
        } finally {
            setIsCalculatingShipping(false);
        }
    };

    // Jeebly (UAE): quoted by the address's city, no pincode and no TAT lookup;
    // the backend estimates delivery from the pickup date.
    const fetchCityShippingRate = async () => {
        if (!selectedAddress || !cart?.items.length) return;
        const { city, state, country } = selectedAddress;
        const key = `city:${city}|${state}|${country}`;
        const cartHash = getCartHash(cart.items);
        if (lastCallRef.current.cartHash === cartHash && lastCallRef.current.pincode === key) return;
        lastCallRef.current = { cartHash, pincode: key };
        setIsCalculatingShipping(true);
        try {
            const rate = await calculateShippingRate(storeId, "", cart.items, shipmentProvider, { city, state, country });
            if (rate) setShipmentState({ serviceable: rate.serviceable, deliveryCharge: rate.deliveryCharge, shippingTax: rate.shippingTax, reason: rate.reason });
            else setShipmentState({ serviceable: false, deliveryCharge: null, reason: "rate_api_failed" });
        } finally {
            setIsCalculatingShipping(false);
        }
    };

    const fetchShippingAndTAT = async () => {
        if (!selectedAddress || !cart?.items.length) return;
        if (quotesByCity(shipmentProvider)) return fetchCityShippingRate();
        const pincode = selectedAddress.postalCode;
        const cartHash = getCartHash(cart.items);
        if (lastCallRef.current.cartHash === cartHash && lastCallRef.current.pincode === pincode) return;

        if (!/^[1-9][0-9]{5}$/.test(String(pincode).trim())) {
            setShipmentState({ serviceable: false, deliveryCharge: null, reason: "invalid_pincode" });
            return;
        }
        lastCallRef.current = { cartHash, pincode };
        setIsCalculatingShipping(true);
        try {
            const [tatRes, rateRes] = await Promise.all([getExpectedTAT(storeId, pincode), calculateShippingRate(storeId, pincode, cart.items)]);
            if (tatRes.success) setTatInfo(tatRes);
            if (rateRes) setShipmentState({ serviceable: rateRes.serviceable, deliveryCharge: rateRes.deliveryCharge, shippingTax: rateRes.shippingTax, reason: rateRes.reason });
            else setShipmentState({ serviceable: false, deliveryCharge: null, reason: "rate_api_failed" });
        } finally {
            setIsCalculatingShipping(false);
        }
    };

    useEffect(() => {
        if (hasDeliveryApp && selectedAddress && cart?.items.length) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            fetchShippingAndTAT();
        } else if (hasManualShipping && cart?.items.length) {
            fetchManualShippingRate();
        }
        // City, state and country too: UAE addresses (Jeebly) have no postal code to change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hasDeliveryApp, hasManualShipping, selectedAddress?.postalCode, selectedAddress?.city, selectedAddress?.state, selectedAddress?.country, cart?.items]);

    const handleCreateOrder = async (paymentMethod: string, gateway?: string, gatewayRef?: Record<string, unknown>) => {
        if (!cart || !selectedAddress) return;
        setOrderError(null);
        setProcessingOrder(true);
        try {
            const order = await dispatch(
                createOrder({
                    storeId,
                    orderData: {
                        items: cart.items,
                        shippingAddress: selectedAddress,
                        billingAddress: selectedAddress,
                        paymentMethod,
                        customerNotes: "",
                        subtotal: cart.subtotal,
                        tax: taxTotal,
                        shipping: shippingCost,
                        // The backend prices the order itself; COD adds the store's COD charge there too.
                        total: orderTotal + (paymentMethod === "cod" ? codCharge : 0),
                        estimatedDelivery: tatInfo?.deliveryDate || null,
                        ...(gateway && gatewayRef ? { gateway, gatewayRef } : {}),
                        ...(couponCodes.length ? { couponCodes } : {}),
                        tracking: orderTrackingPayload(),
                    },
                })
            ).unwrap();
            countVisit(storeId, "purchase");
            // Meta Pixel / GTM Purchase, with the event id the server's own Purchase uses (counted once). Only here,
            // never on the order page, which a shopper may open again.
            trackPurchase(order);
            await dispatch(clearCart({ storeId }));
            router.push(orderHref(order));
        } catch (error) {
            setOrderError(typeof error === "string" ? error : "Couldn't place your order. Please try again.");
            if (couponCodes.length) coupons.recheck();
        } finally {
            setProcessingOrder(false);
        }
    };

    // An error message when a cart item is out of stock, otherwise null.
    const checkCartStock = async (): Promise<string | null> => {
        if (!cart) return null;
        try {
            const freshStock = await fetchStockForCartItems(storeId, cart.items);
            const hasIssue = cart.items.some((item) => {
                const key = item.variantId ? `${item.productId}:${item.variantId}` : item.productId;
                const available = freshStock[key];
                if (available === null || available === undefined) return false;
                return item.quantity > available;
            });
            if (hasIssue) return "Some items have insufficient stock. Please update your cart.";
        } catch {
            // Backend is source of truth if the pre-check fails
        }
        return null;
    };

    // A missing address is a validation error shown on the address card, not a
    // silently disabled button: the shopper is told what's missing and taken to it.
    const requireAddress = (): boolean => {
        if (selectedAddress) return true;
        setAddressError(ADDRESS_REQUIRED_MESSAGE);
        addressSectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
        return false;
    };

    const handlePlaceOrder = async (method: PaymentMethodId | null = selectedPaymentMethod) => {
        if (!cart?.items.length) return;
        if (!requireAddress()) return;
        setOrderError(null);

        const stockError = await checkCartStock();
        if (stockError) {
            setOrderError(stockError);
            return;
        }

        if (freeOrder) {
            await handleCreateOrder("free");
            return;
        }
        if (orderNow) {
            await handleCreateOrder("manual");
            return;
        }
        if (codOnly || method === "cod") {
            // "cod", not "manual": the backend books the courier with the COD
            // amount only for paymentMethod "cod".
            await handleCreateOrder("cod");
            return;
        }

        if (!user || !method) return;
        const totalAmount = orderTotal;
        if (totalAmount <= 0) return;

        // A wallet pays from Stripe's own button, which replaces this one when it's chosen.
        if (walletOf(method)) {
            setOrderError("Use the payment button below to pay.");
            return;
        }

        const gatewayKey = methodToGateway.get(method);
        const adapter = gatewayKey ? adaptersByGateway[gatewayKey] : undefined;
        if (!gatewayKey || !adapter) {
            setOrderError("This payment method is not available right now.");
            return;
        }

        try {
            if (!selectedAddress) {
                setOrderError("Choose a shipping address before paying.");
                return;
            }
            const { gatewayRef } = await adapter.open({
                amount: Math.round(totalAmount * 100),
                shippingAddress: selectedAddress as unknown as Record<string, unknown>,
                billingAddress: selectedAddress as unknown as Record<string, unknown>,
                userDetails: { name: `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Customer", email: user.email || "", phone: user.phone || "" },
                methodId: method,
                ...(couponCodes.length ? { couponCodes } : {}),
            });
            await handleCreateOrder(gatewayKey, gatewayKey, gatewayRef);
        } catch (error) {
            setOrderError(error instanceof Error ? error.message : "Payment failed. Please try again.");
            if (couponCodes.length) coupons.recheck();
        }
    };

    // The cart API finds a line by productId + variantId (crmApp cart.controller.ts),
    // not by the line's own _id - same as the cart drawer sends. Sending _id made
    // every +/- a 404 and every delete a no-op, with nothing shown to the shopper.
    const handleUpdateQuantity = async (item: CartItem, quantity: number) => {
        setCartItemError(null);
        try {
            await dispatch(updateCartItem({ storeId, itemId: item.productId, variantId: item.variantId, quantity })).unwrap();
        } catch (error) {
            setCartItemError(typeof error === "string" ? error : "Couldn't update your cart. Please try again.");
        }
    };

    const handleRemove = async (item: CartItem) => {
        setCartItemError(null);
        const wasLastItem = cart?.items.length === 1;
        try {
            await dispatch(removeFromCart({ storeId, itemId: item.productId, variantId: item.variantId })).unwrap();
        } catch (error) {
            setCartItemError(typeof error === "string" ? error : "Couldn't remove the item. Please try again.");
            return;
        }
        // Removing the last item would otherwise leave the user staring at
        // checkout's own "cart is empty" state - go back to wherever they
        // came from instead. Only once it's really gone.
        if (wasLastItem) {
            router.back();
        }
    };

    const handleSaveAddress = async (payload: Omit<Address, "_id" | "addressId">) => {
        setSavingAddress(true);
        try {
            if (editingAddress) {
                const updated = await dispatch(
                    updateAddress({ storeId, addressId: editingAddress.addressId, address: payload })
                ).unwrap();
                setSelectedAddress(updated);
            } else {
                const created = await dispatch(addAddress({ storeId, address: payload })).unwrap();
                setSelectedAddress(created);
            }
            setAddressError(null);
            setEditingAddress(null);
            setView("checkout");
        } finally {
            setSavingAddress(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!addressToDelete) return;
        await dispatch(deleteAddress({ storeId, addressId: addressToDelete }));
        if (selectedAddress && addressKey(selectedAddress) === addressToDelete) {
            const remaining = addresses.filter((a) => addressKey(a) !== addressToDelete);
            setSelectedAddress(remaining[0] || null);
        }
        setAddressToDelete(null);
    };

    const renderPanel = (panel: ReactNode, isModal: boolean) => {
        if (isModal) {
            return (
                <div className="hidden md:flex fixed inset-0 z-[100] items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-[500px] flex flex-col max-h-[90vh] shadow-2xl overflow-hidden relative">
                        {panel}
                    </div>
                </div>
            );
        }
        return (
            <div className="md:hidden min-h-[100dvh] h-[100dvh] bg-gray-100 flex justify-center font-sans">
                <div className="w-full max-w-md bg-white flex flex-col relative mx-auto">{panel}</div>
            </div>
        );
    };

    if (!isAuthenticated) {
        return (
            <div className="min-h-[100dvh] bg-gray-100 flex items-center justify-center font-sans px-4">
                <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 p-8 text-center shadow-sm">
                    <h1 className="text-xl font-bold text-gray-900 mb-2">Sign in to checkout</h1>
                    <p className="text-sm text-gray-500 mb-6">Please sign in to review your order and complete your purchase.</p>
                    <button
                        type="button"
                        onClick={() => setIsAuthModalOpen(true)}
                        className="w-full py-3 bg-black text-white rounded-xl font-semibold hover:bg-gray-900 transition-all"
                    >
                        Sign In
                    </button>
                    <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} storeId={storeId} shopName={shopName} />
                </div>
            </div>
        );
    }

    if (!cart || cart.items.length === 0) {
        return (
            <div className="min-h-[100dvh] bg-gray-100 flex flex-col font-sans">
                <div className="w-full max-w-md mx-auto bg-white min-h-[100dvh] md:min-h-0 md:mt-8 md:rounded-2xl md:border md:border-gray-200 overflow-hidden">
                    <CheckoutHeader title="Checkout" />
                    <div className="p-8 text-center">
                        <p className="text-xl text-gray-600 mb-4">Your cart is empty</p>
                        <Link href="/products" className="inline-block px-6 py-3 bg-black text-white rounded-xl font-semibold hover:bg-gray-800">
                            Continue Shopping
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    const total = orderTotal;
    // Cash on delivery chosen (or the only way to pay): the summary shows the store's COD charge.
    const codFee = !freeOrder && (codOnly || selectedPaymentMethod === "cod") ? codCharge : 0;
    const shippingDisplay = quote?.shippingKnown ? quote.shipping : hasDeliveryApp || hasManualShipping ? shipmentState.deliveryCharge : shippingCost;
    // The wallet rows need Stripe.js, the store currency and a positive total to learn
    // whether this device can use them; paying also needs a signed-in shopper and an address.
    const canCheckWallets =
        activeGateways.includes("stripe") && enabledWallets(stripeExpress).length > 0 && !!stripeAdapter.stripe && !!currency && !orderNow && total > 0;
    const walletPayable = canCheckWallets && !!selectedWallet && !!user && !!selectedAddress && !notServiceable;
    const walletButton =
        walletPayable && stripeExpress && currency && selectedWallet && selectedAddress ? (
            <StripeExpressCheckout
                key={selectedWallet}
                stripe={stripeAdapter.stripe}
                storeId={storeId}
                currency={currency}
                totalMinor={Math.round(total * 100)}
                config={stripeExpress}
                wallet={selectedWallet}
                shippingAddress={selectedAddress as unknown as Record<string, unknown>}
                billingAddress={selectedAddress as unknown as Record<string, unknown>}
                couponCodes={couponCodes}
                disabled={isCalculatingShipping || processingOrder || coupons.checking}
                beforePay={checkCartStock}
                onPaid={(gatewayRef) => handleCreateOrder("stripe", "stripe", gatewayRef)}
                onError={setOrderError}
            />
        ) : null;
    // No address doesn't disable the buttons: clicking them shows ADDRESS_REQUIRED_MESSAGE instead.
    const ctaDisabled = notServiceable || isCalculatingShipping || coupons.checking || processingOrder || isPaymentLoading;
    const desktopPlaceDisabled = ctaDisabled || (!codOnly && !orderNow && !freeOrder && !selectedPaymentMethod);

    const checkoutMain = (
        <div className={`${view !== "checkout" ? "hidden md:flex" : "flex"} min-h-[100dvh] h-[100dvh] md:h-auto bg-gray-100 justify-center font-sans md:py-8 md:px-4`}>
            <div className="w-full max-w-md md:max-w-4xl lg:max-w-5xl flex md:gap-6 lg:gap-8 relative overflow-hidden md:overflow-visible mx-auto">
                <div className="w-full bg-white md:rounded-2xl h-full md:h-auto md:min-h-[600px] relative flex flex-col shadow-2xl md:shadow-sm md:border border-gray-200 overflow-hidden md:flex-1">
                    <CheckoutHeader title="Checkout" />

                    <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 sm:py-6 flex flex-col gap-5 sm:gap-8 pb-4 sm:pb-6">
                        <div className="md:hidden">
                            <CartItemsCard
                                items={cart.items}
                                collapsible
                                isOpen={isOrderSummaryOpen}
                                onToggle={() => setIsOrderSummaryOpen((open) => !open)}
                                onUpdateQuantity={handleUpdateQuantity}
                                onRemove={handleRemove}
                                error={cartItemError}
                            />
                        </div>
                        <CartItemsCard
                            items={cart.items}
                            className="hidden md:flex"
                            onUpdateQuantity={handleUpdateQuantity}
                            onRemove={handleRemove}
                            error={cartItemError}
                        />

                        <div ref={addressSectionRef}>
                            <DeliveryAddressCard
                                addresses={addresses}
                                selected={selectedAddress}
                                onChange={() => setView("select-address")}
                                onAdd={() => {
                                    setEditingAddress(null);
                                    setView("add-address");
                                }}
                                notServiceable={addressNotServiceable}
                                tatInfo={tatInfo?.deliveryDate}
                                error={addressError}
                            />
                        </div>

                        <CouponBox
                            codes={couponCodes}
                            quote={quote}
                            typed={coupons.typed}
                            checking={coupons.checking}
                            error={coupons.error}
                            disabled={processingOrder}
                            onType={coupons.setTyped}
                            onApply={coupons.apply}
                            onRemove={coupons.remove}
                        />

                        {freeOrder ? (
                            <section className="bg-white rounded-2xl border border-gray-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-4 sm:p-5 flex flex-col gap-2 md:mt-5">
                                <h2 className="text-[16px] sm:text-lg font-bold text-gray-800 tracking-tight">Payment</h2>
                                <p className="text-gray-500 text-[13px] sm:text-sm font-medium">Your coupon covers this order. There is nothing to pay.</p>
                            </section>
                        ) : orderNow ? (
                            <section className="bg-white rounded-2xl border border-gray-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-4 sm:p-5 flex flex-col gap-2 md:mt-5">
                                <h2 className="text-[16px] sm:text-lg font-bold text-gray-800 tracking-tight">Payment</h2>
                                <p className="text-gray-500 text-[13px] sm:text-sm font-medium">{ORDER_NOW_NOTE}</p>
                            </section>
                        ) : (
                            <>
                                {canCheckWallets && stripeExpress && currency && (
                                    <StripeExpressCheckout
                                        hidden
                                        stripe={stripeAdapter.stripe}
                                        storeId={storeId}
                                        currency={currency}
                                        totalMinor={Math.round(total * 100)}
                                        config={stripeExpress}
                                        onAvailabilityChange={setWalletAvailability}
                                        shippingAddress={(selectedAddress ?? {}) as unknown as Record<string, unknown>}
                                        beforePay={async () => "Use the payment button to pay."}
                                        onPaid={async () => undefined}
                                        onError={() => undefined}
                                    />
                                )}
                                <PaymentMethodList
                                    total={total}
                                    methods={availableMethods}
                                    selected={codOnly ? (selectedPaymentMethod ?? "cod") : selectedPaymentMethod}
                                    onSelect={setSelectedPaymentMethod}
                                    variant="desktop"
                                />
                            </>
                        )}

                        {checkoutError && <div role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{checkoutError}</div>}
                    </div>

                    <CheckoutCta
                        label={freeOrder ? "Place order" : orderNow ? "Order now" : "Proceed to pay"}
                        disabled={ctaDisabled}
                        loading={processingOrder || isPaymentLoading}
                        onClick={() => {
                            if (!requireAddress()) return;
                            if (freeOrder || orderNow) {
                                handlePlaceOrder(null);
                                return;
                            }
                            if (codOnly) {
                                setSelectedPaymentMethod("cod");
                                setView("payment-methods");
                                return;
                            }
                            setView("payment-methods");
                        }}
                    />
                </div>

                <div className="hidden md:block w-[320px] lg:w-[400px] shrink-0">
                    <div className="sticky top-8 flex flex-col gap-4">
                        <PaymentSummaryCard
                            subtotal={cart.subtotal}
                            tax={taxTotal}
                            taxLabel={cart.taxLabel}
                            taxLines={summaryTaxLines}
                            shippingTax={showShippingTaxRow ? shippingTax : 0}
                            discount={quote ? quote.discount : cart.discount}
                            shipping={shippingDisplay}
                            shippingCalculating={isCalculatingShipping}
                            codCharge={codFee}
                            total={total + codFee}
                        />
                        {walletButton ? (
                            // A chosen wallet pays from Stripe's own button, in place of "Place order".
                            <div className="w-full bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">{walletButton}</div>
                        ) : (
                            <CheckoutCta
                                boxed
                                label={orderNow && !freeOrder ? "Order now" : "Place order"}
                                disabled={desktopPlaceDisabled}
                                loading={processingOrder || isPaymentLoading}
                                onClick={() => {
                                    if (!requireAddress()) return;
                                    handlePlaceOrder(codOnly ? selectedPaymentMethod ?? "cod" : selectedPaymentMethod);
                                }}
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    const addressPanel = (
        <AddAddressPanel
            initial={editingAddress}
            saving={savingAddress}
            onBack={() => setView(editingAddress ? "select-address" : "checkout")}
            onSave={handleSaveAddress}
            {...(defaultAddressCountry(shipmentProvider) ? { defaultCountry: defaultAddressCountry(shipmentProvider) } : {})}
        />
    );

    const selectPanel = (
        <SelectAddressPanel
            addresses={addresses}
            selectedId={selectedAddress ? addressKey(selectedAddress) : null}
            onSelect={(address) => {
                setSelectedAddress(address);
                setAddressError(null);
                setView("checkout");
            }}
            onEdit={(address) => {
                setEditingAddress(address);
                setView("add-address");
            }}
            onDelete={(address) => setAddressToDelete(address.addressId)}
            onAdd={() => {
                setEditingAddress(null);
                setView("add-address");
            }}
            onBack={() => setView("checkout")}
            addressToDelete={addressToDelete}
            onConfirmDelete={handleConfirmDelete}
            onCancelDelete={() => setAddressToDelete(null)}
        />
    );

    const paymentPanel = (
        <>
            <CheckoutHeader title="Payment methods" onBack={() => setView("checkout")} />
            <PaymentMethodList
                total={total}
                methods={availableMethods}
                selected={selectedPaymentMethod}
                onSelect={async (method) => {
                    setSelectedPaymentMethod(method);
                    // A wallet pays from its own button (shown below the list), not on tap.
                    if (walletOf(method)) return;
                    await handlePlaceOrder(method);
                }}
                variant="mobile"
                footer={walletButton}
            />
            {orderError && <div className="px-4 pb-4"><div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{orderError}</div></div>}
        </>
    );

    return (
        <>
            {checkoutMain}
            {view === "add-address" && renderPanel(addressPanel, false)}
            {view === "select-address" && renderPanel(selectPanel, false)}
            {view === "payment-methods" && renderPanel(paymentPanel, false)}
            {view === "add-address" && renderPanel(addressPanel, true)}
            {view === "select-address" && renderPanel(selectPanel, true)}
        </>
    );
}
