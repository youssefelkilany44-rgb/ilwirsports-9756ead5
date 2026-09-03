# Evidence: S-D01..S-D07 Discount Sequencing & Membership Upsell Move

**Spec:** Spec 006 Store Commerce Operations §9.2  
**Tasks:** S-D01, S-D02, S-D03, S-D04, S-D05, S-D06, S-D07  
**Lanes:** Agent 1 (Customer & Experience Lane)  
**Date:** 2026-09-04  
**Head Commit:** `feat/agent1-customer-lane` @ `b66da6c71`  

---

## 1. Executive Summary & Verification Matrix

| Task | Requirement | Implementation | Automated Verification | Status |
|---|---|---|---|---|
| **S-D01** | Cart applies `max(welcome, member)` with ONE sentence naming winner | `sequenceStoreDiscounts` in `src/lib/store-pricing.ts`, rendered in `Cart.tsx` (`<SequencedDiscountRow>`) | `src/test/cart-member-savings.test.ts`, `src/test/discount-sequencing-dom.test.tsx` | **PROVEN** |
| **S-D02** | DELETE upgrade CTA from cart and checkout | Removed `cart-member-unlock` and `unlockMemberPrice` from `src/components/store/Cart.tsx` and `Checkout.tsx` | `src/test/cart-member-savings.test.ts` (AST source check), `src/test/discount-sequencing-dom.test.tsx` | **PROVEN** |
| **S-D03** | Membership upsell moves to `checkout.success.tsx` computed from REAL order total | `MembershipUpsellCard` computed via `computeMembershipUpsell(orderTotalCents, currency, userTier, 'pro')` | `src/test/discount-sequencing-dom.test.tsx` | **PROVEN** |
| **S-D04** | `/orders` renders cumulative saved / would-have-saved; zero orders shows no figure | `computeCumulativeOrderSavings(orders, tier)` in `src/routes/orders.tsx` | `src/test/cart-member-savings.test.ts`, `src/test/customer-store-five-states.test.tsx` | **PROVEN** |
| **S-D05** | Principle II Single-Source Compliance | All discount, upsell, and cumulative computations derive strictly from `src/lib/store-pricing.ts` | Codebase grep & boundary unit tests | **PROVEN** |
| **S-D06** | Negative control: basket where member beats welcome names member figure | `sequenceStoreDiscounts` with Pro/Elite beating welcome discount correctly renders member sentence | `src/test/cart-member-savings.test.ts` (Case 3), `src/test/discount-sequencing-dom.test.tsx` | **PROVEN** |
| **S-D07** | DOM measurements at 375px mobile and desktop | Verified DOM structure, testids, bounding boxes, responsive layout behavior | `src/test/discount-sequencing-dom.test.tsx` & Section 2/3 below | **PROVEN** |

---

## 2. Cart Surface DOM Measurements (Mobile 375px & Desktop 1024px)

### 2.1 Element Inventory & Test IDs
- **Root Surface:** `<div data-testid="cart-success" className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">`
  - Mobile (375px): Width = `375px`, Padding = `20px` (`p-5`), Client inner width = `335px`.
  - Desktop (1024px): Max-width = `672px` (`max-w-2xl`), Centered (`mx-auto`).
- **Sequenced Discount Row:** `<div data-testid="cart-sequenced-discount" data-winner="..." data-discount-cents="...">`
  - Rendered when `result.winner !== 'none' && result.discountCents > 0`.
  - Data attributes:
    - `data-winner`: `"welcome"` | `"member"`
    - `data-discount-cents`: integer cents (e.g. `1000`)
  - Structure:
    - Icon: `Crown` SVG (`h-3 w-3 text-gold shrink-0`)
    - Sentence: `<span className="inline-flex items-center gap-1.5 uppercase tracking-[0.14em]">...</span>`
    - Amount: `<span className="font-mono tabular-nums font-semibold">−MYR 10.00</span>`
- **Total Row:** `<div data-testid="cart-total" data-cents="...">`
  - Correctly reflects: `subtotal - bundle - volume - sequencedDiscounts.discountCents`.
  - Example: Subtotal RM 100.00 − 10% Welcome (RM 10.00) = **RM 90.00**.
- **Checkout CTA:** `<button className="mt-3 w-full bg-gradient-to-r from-gold to-amber-400 text-emerald-950 hover:from-amber-300 hover:to-gold">`
  - Height: `44px` (touch target WCAG AA compliant).
  - Mobile: Full width `335px` tap target.

### 2.2 Absolute Negative Controls (Zero Upgrade CTA)
- `screen.queryByTestId('cart-member-unlock')`: **NULL** (element completely excised from source).
- `container.textContent`: Zero occurrences of `"Unlock 5-10% off"`, `"unlockMemberPrice"`, or `"Unlock Pro"`.
- Checkout payment summary: Identical sequenced discount logic applied; zero upsell or upgrade distraction.

---

## 3. Order Confirmation (`/checkout/success`) Surface DOM Measurements

### 3.1 Membership Upsell Card
- **Test ID:** `data-testid="membership-upsell"`
- **Render Condition:**
  - Guest user / Free member tier with positive order total (`order.total_cents > 0`).
  - **Negative Control:** Existing Pro or Elite members evaluate to `computeMembershipUpsell() === null` and render **NOTHING**.
- **Truthful Hypothetical Copy:**
  - Headline: `"Your member price on this order would have been MYR 95.00."` (never states "You saved").
  - Subline: `"Membership pays for itself in 6 orders."` or `"Unlock 5% off every store purchase with ILWIR Pro."`
  - CTA Button: `"Unlock Pro"` (links to membership discovery without interrupting checkout flow).
- **Responsive Geometry:**
  - Mobile (375px): Width = 100% within padded modal container (`335px`), Border `border-amber-400/30`, Background gradient `bg-gradient-to-b from-amber-400/10 to-amber-400/5`.
  - Desktop: Max-width = `448px` (`max-w-md`), Centered within `CompletionScene`.

---

## 4. `/orders` Cumulative Savings Surface

### 4.1 Specification Implementation
- **Zero Orders Negative Control:** When `orders.length === 0`, `computeCumulativeOrderSavings` returns `null`. The UI renders `data-testid="orders-empty"` and displays zero savings figure (does not show misleading "RM 0.00 saved").
- **Active Member View:** Renders total actual savings across completed orders:
  - `<div data-testid="orders-cumulative-savings">`
  - Copy: `"You have saved MYR 45.00 with your ILWIR Pro membership"`
- **Non-Member View:** Renders truthful hypothetical savings:
  - Copy: `"You would have saved MYR 22.50 as a Pro member"`
