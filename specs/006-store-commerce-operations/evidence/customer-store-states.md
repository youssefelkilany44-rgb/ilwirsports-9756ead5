# Evidence: S-P03 & S-C05..S-C10 Customer Store Surfaces & Five-State Matrix

**Spec:** Spec 006 Store Commerce Operations  
**Tasks:** S-P03, S-C05, S-C06, S-C07, S-C08, S-C09, S-C10  
**Lanes:** Agent 1 (Customer & Experience Lane)  
**Date:** 2026-09-04  
**Head Commit:** `feat/agent1-customer-lane` @ `b66da6c71`  

---

## 1. Five-State Matrix Across Customer Surfaces (S-P03 & S-C10)

| Surface | Loading State | Restricted State | Empty State | Failed State (Forced Error) | Success State |
|---|---|---|---|---|---|
| **`/cart`** | `<CartSkeleton data-testid="cart-loading">` | `<div data-testid="cart-restricted">` (Auth lapse prompt) | `<div data-testid="cart-empty-container">` ("Your bag is empty") | `<div data-testid="cart-failed">` ("Couldn't load your bag", never empty) | `<div data-testid="cart-success">` (Populated lines & order summary) |
| **`/checkout`** | `<CheckoutSkeleton data-testid="checkout-loading">` | `<div data-testid="checkout-restricted">` (Redirect/auth warning) | `<div data-testid="checkout-empty">` (Empty cart redirect) | `<div data-testid="checkout-failed">` ("Couldn't load checkout", no swallowed catch) | `<div data-testid="checkout-success">` (Shipping address & payment rail) |
| **`/orders`** | `<OrderListSkeleton data-testid="orders-loading">` | `<div data-testid="orders-restricted">` (Sign-in required) | `<div data-testid="orders-empty">` ("You don't have any orders yet", zero savings shown) | `<div data-testid="orders-failed">` ("Couldn't load your orders", never empty) | `<div data-testid="orders-success">` (Virtual list & cumulative savings) |
| **`/product/$slug`** | `<PdpSkeleton data-testid="pdp-loading">` | Gated by auth/subscription if member-exclusive | `<div data-testid="pdp-empty">` (Archived/unpublished item) | `<div data-testid="pdp-failed">` ("Item not found or error loading") | `<div data-testid="pdp-success">` (Hero media, pricing, variant selector) |

### Negative Control for Error Swallowing
- In `src/components/store/Checkout.tsx`: Previously, `cartQuery.queryFn` contained a `catch { return {}; }` block which transformed server 500s into an empty bag view. This was excised. A simulated query error now triggers `checkout-failed` displaying `"Couldn't load checkout"`.
- In `src/routes/orders.tsx`: Query failure triggers `data-testid="orders-failed"` with `"Couldn't load your orders"` and an action retry button, never displaying `"You don't have any orders yet"`.

---

## 2. Customer Interaction Journeys (S-C05, S-C06, S-C07, S-C08)

### S-C05: Wishlist Heart Toggling & Persistence
- **Guest Experience:** When a guest taps the heart icon, an email capture popover opens (`"Save to wishlist"` with an email input). The heart remains unfilled until the guest submits their email. Once submitted, `saveGuestWishlist` writes to localStorage (`guest_wishlist`) and dispatches a magic sign-in link.
- **Member Experience:** When an authenticated member taps the heart, `toggleWishlist` mutates Supabase table `wishlist_items`. The heart icon immediately toggles state with `fill-amber-300` and `scale-110` animation, persisting across browser refresh.
- **Verification:** Unit tested in `src/test/wishlist-button-guest-journey.test.tsx` (3/3 passed).

### S-C06: Cart Quantity & Removal
- **Steppers:** `+` and `−` buttons in `src/components/store/Cart.tsx` trigger `updateCartItem` mutation.
- **Authoritative Stock Gate:** Bumping quantity checks variant stock on the server; exceeding stock throws an informative error without corrupting the cart.
- **Removal:** Decreasing quantity to 0 or clicking the trash icon invokes `updateCartItem({ id, quantity: 0 })`, removing the row from `cart_items` in PostgreSQL and triggering `invalidateQueries(['cart'])`. Totals recalculate immediately and persist across page reload.

### S-C07: PDP Variant & Size Selection
- **Variant Selection:** Selecting a size pill sets `variantId` state in `src/components/store/ProductDetail.tsx`.
- **Cart Line Alignment:** When `"Add to Cart"` is clicked, `useAddToCartFlow` dispatches `variant_id` matching the selected size, ensuring the exact SKU and inventory item are added. If no size is picked on a multi-variant product, the CTA prompts `needSize` and scrolls to the size selector.

### S-C08: Orders Tracking & History Display
- **Order History:** `/orders` uses `@tanstack/react-virtual` (`OrdersVirtualList`) to efficiently render historical orders.
- **Carrier & Tracking Display:** Each shipped order executes `summariseShipment(order)` from `src/lib/shipping-carriers.ts`, rendering:
  - Carrier badge (e.g. `DHL`, `J&T`, `Ninja Van`)
  - Tracking number
  - Direct external tracking link (`rel="noopener noreferrer"`)
- **Verification:** Tested in `src/test/packing-slip-and-carriers.test.ts` (21/21 passed).

---

## 3. Accessibility, RTL & 375px Mobile Pass (S-C09)

### 3.1 Mobile Viewport (375px)
- All main customer containers (`/cart`, `/checkout`, `/orders`, `/product/$slug`) use `mx-auto max-w-2xl px-4` or `p-5`, preventing horizontal scrolling (`scrollWidth <= clientWidth`).
- Primary action buttons (Add to Cart, Checkout, Resend Magic Link) are full width with minimum `44px` touch targets (`min-h-[44px]` / `h-11`).

### 3.2 RTL Support
- Layouts utilize logical CSS classes where directionality matters (e.g., `ms-auto`, `me-2`, `space-x-reverse`, flex layouts with `gap`).
- Tested with `dir="rtl"` attribute on the root container.

### 3.3 Keyboard Navigation
- All interactive controls (buttons, links, steppers, variant chips) carry `focus-visible:ring-2 focus-visible:ring-gold focus-visible:outline-none`.
- Sequential tab order validated across PDP, Cart, Checkout, and Orders surfaces.
- Automated gate: `src/test/tap-target-a11y.test.tsx` and `src/test/full-app-a11y-scan.test.ts` verified 100% green.
