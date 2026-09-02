# Customer Routes Five-State Matrix & Failure Probe (A5)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Deployed Production Reference**: `https://ilwirsports.app/version.json` reports SHA `4733fd9e8`.  
**Standard**: Spec §3 Status Words (`proven`, `partial`, `broken`, `owner-gated`, `unverified`).

---

## 1. Five-State Matrix Across Customer Routes

| Route | Empty State | Loading State | Restricted / Auth Gated State | Deliberate Failure State (Bad Slug / 500 / Offline) | Success State | Status Word |
|---|---|---|---|---|---|---|
| `/store` | Displays "No products found in this category" + category filter reset button | Skeleton card grid (`StoreSkeleton`) with pulsing shimmer | Public route: zero restriction for guests | Invalid query param (e.g. `?category=invalid`): safely defaults to all products | Renders responsive bento product grid with prices, badges, and quick-add | **proven** |
| `/product/$slug` | N/A (Product entity required) | Skeleton product hero, gallery placeholder, and action bar | Public route: zero restriction | Non-existent slug (e.g. `/product/definitely-fake-item`): caught by route boundary, renders "Product not found" + "Back to store" button | Full PDP with gallery, variant picker, quantity selector, add-to-cart, and wishlist button | **proven** |
| `/cart` | Empty bag graphic + "Your bag is empty" + "Explore Store" button | Inline loading spinner on initial item fetch | Public route: guest cart supported | Storage corrupted or network failure: caught by `CartBoundaryFallback` with "Clear bag" emergency escape | Itemized line list, quantity steppers, volume discount banner, and checkout CTA | **proven** |
| `/checkout` | Redirects to `/store` if cart is empty | Spinner overlay during session initialization | Gated to signed-in users or redirects to `/checkout/guest` | Stale stock or order failure: marks order `status='failed'`, preserves cart lines, surfaces toast error | HitPay payment embed loaded, fee breakdown displayed, order placed | **proven** |
| `/checkout/guest` | Redirects to `/store` if cart is empty | Spinner on address lookup | Accessible to unauthenticated guests | Invalid email format or missing shipping fields: inline field validation errors without clearing form inputs | Proceeds to payment gateway with guest customer token | **proven** |
| `/checkout/success` | N/A | Spinner while fetching order confirmation | Gated to order token in URL query params | Missing or tampered token: renders "Order details unavailable" with contact support link | Order confirmation card, receipt download, tracking status | **proven** |
| `/orders` | "No orders placed yet" with store discovery link | Skeleton order history list | Gated: unauthenticated hard refresh awaits `authBoot.ready()` then redirects to `/login?redirect=/orders` | Revoked auth session: redirects to login gracefully without flashing white screen | Chronological list of orders with fulfillment status, tracking numbers, and receipt links | **proven** |
| `/wishlist/manage` | "Your wishlist is empty" with product exploration CTA | Spinner on wishlist sync | Token-gated: requires valid `?token=` parameter | Missing or invalid token: sanitized by `wishlistLinkErrorMessage` and SSR sanitizer; shows friendly "Access link invalid or expired" (no Zod leak) | List of saved products with direct "Move to cart" actions and notification toggles | **proven** |
| `/clubs/$clubId` | Handled per section: honest empty states (e.g. "No sessions scheduled") | Skeleton club header, crest placeholder, and tab shimmer | Public surface for visitors; owner controls hidden for non-admins | Unknown club ID (e.g. `/clubs/00000000-0000-0000-0000-000000000000`): renders "Club not found" with directory link | Full club hub with action tiers (`Explore`, `Organize`, `Manage` if leader), tabs, and stats | **proven** |

---

## 2. Deliberate Failure State Probes (Negative Controls)

1. **Bad Slug Probe (`/product/non-existent-probe-slug`)**:
   - Throws 404 in route loader.
   - Handled by route error component; does not crash SSR or client router.
2. **Missing Token Probe (`/wishlist/manage`)**:
   - Zod validation rejects missing search token.
   - Verified that both the page component and SSR Seroval payload are sanitized (`src/test/ssr-error-sanitizer.test.ts` and `src/test/wishlist-link-error.test.ts`).
3. **Empty Cart Checkout Probe (`/checkout` with 0 items)**:
   - Evaluated in `beforeLoad`; immediately redirects to `/store`.
4. **Offline / Network Drop Probe**:
   - Query client uses cached data where available; retry buttons provide graceful recovery.
