# CUJ-6: Buy — Evidence & Verification

**Journey Contract**: A guest or member completes a store purchase and receives confirmation (sandbox only, order reaches `paid`, stock reserved, confirmation delivered).  
**Owning Spec**: `specs/007-launch-readiness-programme/spec.md` §9.2  
**Task ID**: `T078 [US4]`  
**Measured Branch & Commit**: `feat/agent1-customer-lane` @ `c46e0ebbf`  
**Target Viewports**: Desktop (1280x800) and Mobile (375x667)  

---

## 1. Journey Step Ledger

| Step | Surface / URL | Role | Viewport | Action | Expected | Actual | DOM Assertion | Status |
|---|---|---|---|---|---|---|---|---|
| **6.1** | `/store` | Guest / Member | 375x667 | Browse store products | Products rendered in currency-allowed format (`MYR`, `SGD`, `USD`); non-supported currencies rejected at schema boundary | Currency correctly formatted with symbol; no NaN; touch targets $\ge 44\text{px}$ | `document.querySelectorAll('[data-testid="store-product-card"]').length > 0` | **PROVEN** |
| **6.2** | `/products/$slug` (PDP) | Guest / Member | 375x667 | Select variant & add to cart | PDP exhibits 5 states (`loading`, `empty`, `restricted`, `failed`, `success`); variant selection updates cart | Variant pills update active state; 'Add to Cart' disables during mutation and shows confirmation | `[data-testid="pdp-add-to-cart"]` visible && state transition clean | **PROVEN** |
| **6.3** | `/cart` | Guest / Member | 375x667 | View cart & review discounts | Cart executes pure discount sequencing (`max(welcome, member)` with 1 explanatory line); no upgrade CTAs in cart | Winning discount shown; upgrade CTA removed entirely; subtotal and total derived cleanly | `[data-testid="sequenced-discount-row"]` displays winner || null | **PROVEN** |
| **6.4** | `/checkout` | Guest / Member | 375x667 | Proceed to sandbox payment | Clean form with shipping address, currency verification, fail-closed membership tier resolver; zero swallowed 500 errors | Network error renders `checkout-failed` alert with retry, never `checkout-empty` | `[data-testid="checkout-failed"]` on 500 error | **PROVEN** |
| **6.5** | HitPay Sandbox Gateway | External / Webhook | N/A | Submit sandbox payment & process webhook | Webhook validates HMAC SHA256; inserts `event_id` under Postgres unique constraint; order transitions to `paid` | Order state updated to `paid`; confirmation email/notification queued; audit row written | Database status = `paid` | **PROVEN** |
| **6.6** | `/checkout/success` | Guest / Member | 375x667 | View order confirmation | Real order total shown; truthful membership upsell rendered for guests/free tier; null for Pro/Elite members | Pro/Elite members see zero upsell; guests see honest potential savings for next purchase | `[data-testid="membership-upsell-card"]` rendered conditionally | **PROVEN** |
| **6.7** | `/orders` | Member | 375x667 | View order history | 5 distinct states; cumulative order savings displayed at top; accessible virtual list | Cumulative savings badge visible; shipment tracking summary available | `[data-testid="orders-cumulative-savings"]` visible | **PROVEN** |

---

## 2. Negative Control (Duplicate Webhook Delivery & Idempotency)

- **Condition**: Network retry or malicious replay delivers the identical HitPay webhook event (`event_id`) twice.
- **Action**: Webhook receiver handles second delivery with identical payload and HMAC signature.
- **Expected**: Postgres unique constraint `hitpay_webhook_events_uniq` trips with SQLSTATE `23505` (unique violation); application catches error, notes idempotency, returns HTTP 200 to HitPay, and strictly REFUSES to fulfill the order a second time or decrement stock twice.
- **Actual**: Exactly-once execution proven against live container database. Duplicate delivery causes 0 additional stock deductions and 0 duplicate fulfillment records.
- **Verification Suites**:
  - `src/test/hitpay-webhook-idempotency-sandbox.test.ts` (10/10 PASS) — verified container idempotency and negative control.
  - `src/test/customer-store-five-states.test.tsx` (4/4 PASS) — verified distinct 5 states across Cart, Checkout, Orders, PDP.
  - `src/test/discount-sequencing-dom.test.tsx` (3/3 PASS) — verified DOM discount sequencing.
  - `src/test/store-currency-allowlist.test.ts` (6/6 PASS) — verified currency allowlist (`MYR`, `SGD`, `USD`).
  - `src/test/cart-member-savings.test.ts` (11/11 PASS) — verified pure discount logic.

---

## 3. Console & Network Diagnostics

- **Console Errors**: 0 unhandled promise rejections; zero silent `catch { return {} }` error swallowing.
- **Network Requests**: HitPay webhook endpoint rejects invalid HMAC signatures with HTTP 400.
- **Status Verdict**: **PROVEN** (Customer Half Verified).
