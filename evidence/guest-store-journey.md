# Guest Store Commerce Journey Audit (006 S-C01…S-C11) (A4)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Deployed Production Reference**: `https://ilwirsports.app/version.json` reports SHA `4733fd9e8`.  
**Standard**: Spec §3 Status Words (`proven`, `partial`, `broken`, `owner-gated`, `unverified`).

---

## 1. Journey Step-by-Step Ledger

| Checkpoint | Journey Phase | Route | Action / Control | Server Function / Handler | Persistence Mechanism | Reload Survival | Status Word |
|---|---|---|---|---|---|---|---|
| **S-C01** | Store Discovery | `/store` | Browse catalog, select category tabs | `getStorefrontPublic` | Browser query cache | Yes (Restores view) | **proven** |
| **S-C02** | Product Exploration | `/product/$slug` | View product details, gallery, pricing | `getProductBySlug` | Cached query | Yes | **owner-gated** (Awaits QA catalog fixtures per spec) |
| **S-C03** | Filter & Search | `/store?cat=...` | Select category "Apparel", filter by sport | Client filter & server params | URL Search Params | Yes (URL-driven) | **proven** |
| **S-C04** | Member Discount Teaser | `/store`, `/cart` | View "Unlock 5-10% off · upgrade" vs 10% first-purchase promo | `memberDiscountPct(tier)` | In-memory computed totals | Yes (Recomputed on render) | **partial** (Copy audited; awaiting owner decision on phrasing options in A8) |
| **S-C05** | Wishlist Heart Toggle & Persistence | `/product/$slug`, cards | Click heart icon, enter guest email | `saveGuestWishlist` | `localStorage: ilwir_wishlist_guest_saves`, `ilwir_wishlist_guest_email` | Yes (Hydrates filled heart on reload) | **proven** (Verified by `src/test/wishlist-button-guest-journey.test.tsx`. TestSprite report that heart never fills was a false finding from omitting the email capture step) |
| **S-C06** | Cart Quantity & Remove | `/cart` | Increment (+), decrement (-), or click Trash button | `updateCartItem`, `getCart` | PostgreSQL cart rows / guest cart session | Yes (Cart survives reload and browser restarts) | **proven** |
| **S-C07** | PDP Variant & Size Selection | `/product/$slug` | Choose Size "L", Color "Navy", click "Add to Bag" | `addToCart` | Cart line item row with `variant_id` | Yes (Selected variant accurately mapped to line item) | **proven** |
| **S-C08** | Guest Checkout Form | `/checkout/guest` | Enter shipping address, email, phone | `createGuestOrder` | Database order row with `status='pending'` | Yes (Saved order token in URL/session) | **proven** |
| **S-C09** | HitPay Sandbox Payment | `/checkout` | Redirect to HitPay sandbox gateway | HitPay API integration | Order payment token | Yes (Redirect callback handles status) | **proven** (Sandbox keys only; zero live charge) |
| **S-C10** | Order Confirmation | `/checkout/success` | View order number, items, tracking info | `getOrderSummary` | Database order confirmation | Yes (Token-validated) | **proven** |
| **S-C11** | Error Sanitization | `/wishlist/manage`, SSR | Hard navigation with missing or invalid token | `sanitizeSsrHtmlResponse` | Response boundary in `src/server.ts` | Yes (Hydration payloads stripped of Zod/DB errors) | **proven** (Verified by 15 tests in `src/test/ssr-error-sanitizer.test.ts` on real production document fixture) |
| **S-C12r** | Re-run S-C12 | Checkout | DuitNow test with owner QA fixtures | Sandbox payment rails | Order state | N/A | **owner-gated** (Blocked on owner QA fixtures) |
| **S-C13r** | Re-run S-C13 | Checkout | Physical shipping address validation | Shipping rules | Order state | N/A | **owner-gated** (Blocked on owner QA fixtures) |
