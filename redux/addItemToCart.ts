import type { AppDispatch, RootState } from "./store";
import { countVisit } from "@/lib/visits";
import { addToCart, addToGuestCart, fetchCart, fetchGuestCart } from "./slices/userSlice";

// Adds to the right cart: the account's for a signed-in shopper, the visitor's for everyone else.
//
// Who the shopper is isn't known until the page has checked (AuthBootstrap in Providers). An item added before that would
// go to the visitor's cart and vanish when the account's cart loads, so this waits for the check. A visitor with no saved
// sign-in never waits: the check needs no request for them.

const CHECK_EVERY_MS = 50;
const GIVE_UP_AFTER_MS = 10_000;

export interface CartItemToAdd {
    storeId: string;
    productId: string;
    variantId?: string;
    quantity: number;
}

async function signInChecked(getState: () => RootState): Promise<void> {
    const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
    while (!getState().user.authChecked) {
        if (Date.now() >= giveUpAt) throw new Error("The sign-in check didn't finish");
        await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
    }
}

/** Throws when the item wasn't added. */
export const addItemToCart = (item: CartItemToAdd) => async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    const { storeId } = item;
    await signInChecked(getState);
    if (getState().user.isAuthenticated) {
        await dispatch(addToCart(item)).unwrap();
        void dispatch(fetchCart({ storeId }));
    } else {
        await dispatch(addToGuestCart(item)).unwrap();
        void dispatch(fetchGuestCart({ storeId }));
    }
    countVisit(storeId, "add_to_cart");
};
