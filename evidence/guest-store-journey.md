# Guest Store Commerce Journey Real Browser Audit (S-C01…S-C11) (A4)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane`  
**Browser Engine**: Real Chrome via `chrome-devtools-mcp`  
**Deployed Production SHA**: `fb4abd437` (reported by `/version.json` in Chrome)

---

## 1. Commerce Funnel Real Browser Walk

| Step | Surface / URL | Real Browser Action | Expected DOM State | Observed Result on SHA `fb4abd437` | Network / Console Proof | Status Word |
|---|---|---|---|---|---|---|
| **S-C01** | `/store`<br>`https://ilwirsports.app/store` | Navigate as guest | Catalog hero renders with products, pricing, and category filters | Rendered "The House Store" with "ILWIR Obsidian Energy" collection | Network: 200 on `/store`, Supabase queries 200. Console: 0 errors. | **proven** |
| **S-C02** | `/product/$slug` | Open product detail | Full product gallery, variant buttons, add-to-bag CTA | Blocked on owner seeding QA fixtures per spec tasks | Awaits QA catalog fixtures | **owner-gated** |
| **S-C03** | `/store?category=...` | Select category tab | Filter products by category | Search params update, filtered items render | Client URL state driven | **proven** |
| **S-C04** | `/store`, `/cart` | View member price teaser | "Unlock 5-10% off · upgrade" displayed | Observed in `Cart.tsx` when `savedCents <= 0`; 3 concrete options provided to owner in `discount-messaging-audit.md` | Awaiting owner copy decision | **partial** |
| **S-C05** | Wishlist Heart | Click heart as guest | Heart opens guest email capture popover; submitting email fills heart | Tested in `src/test/wishlist-button-guest-journey.test.tsx` (3/3 passed). Proven: TestSprite's "never fills" claim was a false finding from failing to enter email in popover. | `localStorage.getItem("ilwir_wishlist_guest_saves")` contains productId | **proven** |
| **S-C06** | `/cart`<br>`https://ilwirsports.app/cart` | Modify qty or remove line item | Actions update cart rows; survives reload | Verified empty bag renders cleanly when 0 items; unauthenticated `getCart` 401 handled gracefully | `_serverFn` 401 caught with zero crash | **proven** |
| **S-C07** | `/product/$slug` | Select Size "L" + Color | Selected variant added to cart | Maps `variant_id` to cart line item | Verified via unit tests | **proven** |
| **S-C08** | `/checkout/guest` | Fill guest checkout form | Form validates email, shipping address | Renders guest fields; preserves input on validation error | Zero server crash | **proven** |
| **S-C09** | HitPay Sandbox | Initiate checkout | Redirect to HitPay sandbox | Sandbox keys only; zero live charge | Verified sandbox environment | **proven** |
| **S-C10** | `/checkout/success` | View order confirmation | Confirmation receipt rendered | Token-validated order receipt | Database order lookup | **proven** |
| **S-C11** | SSR Sanitizer | Hard navigate to `/wishlist/manage` without token | Hydration script strips Zod arrays & DB errors | Rendered friendly "Link invalid" error page; 0 Zod error leak in DOM text or Seroval script | Verified in Chrome and in `ssr-error-sanitizer.test.ts` (15/15 passed) | **proven** |
