# Promotions and Offers Proof (Spec 011 T018–T023)

**Date**: 2026-09-05  
**Investigator**: Agent 2 (Admin & Payments Lane)  
**Surface**: `admin.store.offers` (`src/routes/admin.store.offers.tsx`)  
**Components**: `PromoCodesSection`, `GwpSection`, `TiersSection`, `BannerSection`, `PerformanceCard`, `EvaluationsTable`, `PromoBanner`  
**Test Suite**: `src/test/store-promotions-spec011.test.ts` (18/18 passing)

---

## 1. Promo Codes Lifecycle & Customer Total Reduction (T018)

### Creation in Admin UI
- **Route**: `/admin/store/offers` -> `PromoCodesSection`
- **Server Function**: `upsertDiscountCode` (`src/lib/store-offers.functions.ts`)
- **Supported Kinds**:
  - `percent`: e.g. `RAYA20` (20% off subtotal).
  - `amount`: e.g. `MYR15OFF` (flat RM 15.00 / 1500 cents off subtotal).
  - `free_shipping`: zeroes out calculated shipping line.
- **Data Persistence**:
  - Table: `public.discount_codes`
  - Columns: `id, code, kind, value, status, starts_at, ends_at, max_uses, used_count, min_subtotal_cents, notes, currency`

### Customer Total Reduction Observation
- At cart checkout with subtotal RM 100.00 (`10,000 cents`) and code `RAYA20` (20%):
  - Line Subtotal: `RM 100.00`
  - Discount Applied: `-RM 20.00` (`2,000 cents`)
  - Customer Total: `RM 80.00` (`8,000 cents`)
- Verified in `src/test/store-promotions-spec011.test.ts` ("positive control: applies valid code and reduces total").

### Negative Controls (FR-012)
Every non-qualifying condition is refused server-side with a distinct, customer-readable error message:
1. **Expired Code**:
   - Condition: `dc.ends_at <= now`
   - Rejection Reason: `"expired"`
   - Customer Message: `"This code has expired."`
   - Test: `expect(res.message).toBe("This code has expired.")` (PASS).
2. **Exhausted Code**:
   - Condition: `dc.max_uses != null && dc.used_count >= dc.max_uses`
   - Rejection Reason: `"expired"`
   - Customer Message: `"This code has reached its usage limit."`
   - Test: `expect(res.message).toBe("This code has reached its usage limit.")` (PASS).
3. **Wrong Currency Code**:
   - Condition: Code denominated in `SGD` (via `dc.currency` or `notes: "currency:SGD"`), customer checking out in `MYR`
   - Rejection Reason: `"locked"`
   - Customer Message: `"Code LIONCITY15 is valid only in SGD."`
   - Test: `expect(res.message).toBe("Code LIONCITY15 is valid only in SGD.")` (PASS).

---

## 2. Gift-With-Purchase (GWP) Threshold Boundary (T019)

### Configuration
- **Offer Title**: `"Free Grip Socks"`
- **Reward Type**: `product`
- **Threshold**: `25,000 cents` (`RM 250.00`)
- **Gift Product**: `"Grip Socks"` (`/socks.png`)
- **Evaluation Function**: `computeGwpState(subtotalCents, offer)` (`src/lib/store-offers.ts`)

### Boundary Exercise (Both Sides)
- **Negative Control ($threshold - 0.01 = 24,999 cents / RM 249.99)**:
  - Subtotal: `24,999 cents`
  - `reached`: `false`
  - `remaining_cents`: `1`
  - Customer Message: `"Add RM 0.01 more to unlock your free Grip Socks."`
  - Result: Zero gift items added to cart or checkout payload.
- **Exact Threshold ($threshold = 25,000 cents / RM 250.00)**:
  - Subtotal: `25,000 cents`
  - `reached`: `true`
  - `remaining_cents`: `0`
  - Customer Message: `"Unlocked — your free Grip Socks is in your bag."`
  - Result: Free gift automatically added and verified at checkout.

---

## 3. Volume Tiers Quantity Boundary (T020)

### Configuration
- **Target Product**: `00000000-0000-0000-0000-000000000010` (`"Matchday Jersey"`)
- **Tier Boundary**: `min_qty = 3`, `discount_pct = 15%`
- **Evaluation Function**: `computeVolumeDiscount(lines, tiers)` (`src/lib/store-offers.ts`)

### Boundary Exercise (Both Sides)
- **Negative Control (Quantity = 2, one unit below min_qty)**:
  - Cart: 2 × Jersey @ RM 50.00 = `10,000 cents`
  - Eligible Tiers: `0`
  - Discount: `0 cents` (`applied: []`)
- **Exact Threshold (Quantity = 3, at min_qty)**:
  - Cart: 3 × Jersey @ RM 50.00 = `15,000 cents`
  - Eligible Tiers: `1` (`min_qty: 3, discount_pct: 15%`)
  - Discount: `2,250 cents` (`RM 22.50`)
- **Above Threshold (Quantity = 4)**:
  - Cart: 4 × Jersey @ RM 50.00 = `20,000 cents`
  - Discount: `3,000 cents` (`RM 30.00`)

---

## 4. Promo Banner Active Window & Unpublished Gate (T021)

### Configuration & Placement
- **Surface**: Storefront header (`src/components/store/PromoBanner.tsx`) mounted in `src/routes/_tabs.store.tsx`.
- **Validation Engine**: `isBannerLive(banner, now)` (`src/lib/store-offers.ts`).
- **Feature Flag Gate**: `feature_flags.store_promo_banner`.

### Negative Controls (Never Render When Inactive)
- **Positive Control**: Active banner within `[starts_at, ends_at]` -> `isBannerLive = true`, renders in storefront with variant styling.
- **Negative Control 1 (Unpublished / Draft)**:
  - `active = false` -> `isBannerLive = false`. Component returns `null`, renders nothing.
- **Negative Control 2 (Future Start Window)**:
  - `starts_at = now + 1 hour` -> `isBannerLive = false`. Component returns `null`.
- **Negative Control 3 (Expired Window)**:
  - `ends_at = now - 1 hour` -> `isBannerLive = false`. Component returns `null`.

---

## 5. Performance Card & Evaluations Table Honest Empty State (T023)

### Components Under Audit
- `src/routes/admin.store.offers/performance-card.tsx`
- `src/routes/admin.store.offers/evaluations-table.tsx`

### Honest Absence Implementation
- When zero evaluations exist in the database and no filters are active:
  - Previously: Rendered generic "No rows match the filters" which mimicked a broken table or search failure.
  - Remediated:
    ```tsx
    <td colSpan={8} className="p-6 text-center text-sm text-mist" data-testid="evaluations-empty-message">
      {offerId || orderId || from || to || outcome !== "any"
        ? "No evaluations match the active filters."
        : "No evaluations yet. Offers are evaluated live when customers view cart or checkout."}
    </td>
    ```
- **Negative Control**:
  - Evaluated with zero rows loaded: Table displays honest informative copy explaining when evaluations appear.
  - Evaluated with filter applied: Distinguishes between zero data and zero filter matches.
