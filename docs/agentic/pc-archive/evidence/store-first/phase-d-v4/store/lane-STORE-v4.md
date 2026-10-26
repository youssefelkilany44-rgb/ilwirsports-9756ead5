# Lane STORE (Store Shopper Journeys & Fulfillment) — Phase D v4 Report

**Target:** https://ilwirsports.app — Live build `a809e5c745ee7916d994d8192f22c66374d08f0d` (deployment `psr2.0ebd354d-f91d-433b-8e98-1f1222bb09e1`, 2026-10-08 MYT)  
**Lane:** STORE (§6, cases B1–B11) · **Owner:** lane-L2-store-v3  
**Date:** 2026-10-08 · **Accounts:** QA-Free-1 `qa-member@ilwirsports.app` / Admin `qa-admin@ilwirsports.app` (from secrets vault, passwords never logged)  
**Database:** Lovable MCP `30f83fcd-12f5-4c50-9ee3-df47d5332543` (SELECT only with LIMIT)  
**Evidence directory:** `evidence/store-first/phase-d-v4/store/`  

---

## DID

1. Loaded and recorded skills `qa`, `browser-qa`, `webapp-testing`, `e2e-testing`.
2. Executed B7 refund investigation first as directed by lead: audited DB `orders`, `refund_requests`, `payments`, and server code.
3. Verified fix for D-053: the Cloudflare Workers `Illegal invocation` fetch error seen on 2026-10-07 is resolved.
4. Uncovered root cause of failed refund and checkout: runtime environment missing `HITPAY_SANDBOX_SALT` / `HITPAY_SALT`.
5. Ran B1 physical purchase journey at 375px and 1440px: PDP → options (M, Standard) → Cart → Checkout form → payment attempt.
6. Ran B2 digital download and free-claim journeys: verified receipt security, signed-in receipt, forged receipt, and root-caused the free-claim failure.
7. Ran B6 fulfillment end-to-end: transitioned paid order `9383d36c` from `paid` → `packed` → `shipped` with tracking `QATEST-TRK-V4-0808` via J&T Express in `/admin/orders/<id>`, and verified buyer-facing reflection on `/orders`.
8. Ran B8 edit-to-live: updated `[QA] Ramadan Training Plan (PDF)` title in admin, measured hard-reload propagation to `/store` (10.3 s) and PDP (4.4 s – 13.8 s), then restored original title cleanly.
9. Ran B9 stability test: 10 consecutive cold hard reloads of `/admin/store` measured for load times, content presence, and error states.
10. Ran B11 responsive & localization audit: tested physical & digital PDPs, `/cart`, and `/checkout` across English, Malay (`ms`), and Arabic (`ar`) at 375px mobile viewport.

---

## EVIDENCE (per case)

### B1 — Physical Purchase Flow — **FAILED (P0 Environment Config)**
- **Recon & Config**: PDP `ilwir-obsidian-energy` loaded @375px (`b1-pdp-375.png`). Selected size `M`, personalization `Standard`. CTA enabled (`b1-pdp-375-configured.png`).
- **Cart**: Subtotal MYR 88.00, Member discount -MYR 8.80, Delivery MYR 0.00, Total MYR 79.20 (`b1-cart-375.png`).
- **Checkout**: Shipping address filled for Kuala Lumpur, 50000. Order `2724f2d4-0ef2-4a01-97dd-f0f039285792` created pending (`b1-checkout-pay-1440.png`).
- **Payment failure**: Clicked *Pay securely* → HitPay panel failed to open. Page surfaced exact error:  
  `"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request so no customer is sent to a page that cannot take their money."` (`b1-paysec-clicked-1440.png`, `b1-v4.log`).
- **DB verification**: `orders.id = '2724f2d4...'`, `status = 'pending'`, `payment_mode = 'sandbox'`, `total_cents = 7920`. No `payments` row created because provider request was blocked before dispatch.
- **Finding**: **D-096** (P0).

### B2 — Digital Purchase & Free Claim — **FAILED (P1 Zod Schema) / PASS (Receipt Security)**
- **Paid digital**: Blocked by D-096 (HitPay salt missing).
- **Free claim**: PDP `qa-free-dua-card` rendered "Get it free · MYR 0.00" with trust strip "Secure checkout | Instant download | Kept in your Library" (`b2-dua-pdp-375.png`). Clicked CTA → Dialog opened "Claim your free item" (`b2c-v4.log`). Clicked "Confirm free claim" → Server function `claimFreeProduct` failed with HTTP 200 containing:  
  `{"message": "[{\"code\": \"invalid_type\", \"expected\": \"object\", \"received\": \"null\", \"path\": [\"shipping\"], \"message\": \"Expected object, received null\"}]"}`.  
  UI displayed toast: `"We couldn't complete your free claim. Please try again."` (`b2c-after-confirm.png`).
- **Root cause**: `src/components/store/useAddToCartFlow.ts:275` passes `shipping: input.shipping ?? null`, but `src/lib/store/free-claim.functions.ts:55` defines `ShippingSchema.optional()`, which in Zod rejects `null`.
- **Receipt Security (PASS)**:
  * Signed-in valid receipt (`/checkout/success?order_id=9383d36c...`): Renders "ORDER RECEIVED", "Payment confirmed · Reference 9383d36c", sandbox "TEST ORDER" banner (`b2-receipt-paid-375.png`).
  * Forged token (`/checkout/success?order_id=9383d36c...&token=00000000-0000-4000-8000-000000000000`): Renders friendly error eyebrow `"RECEIPT NOT FOUND"`, title `"We couldn't find this receipt"`, text `"This receipt link is invalid or has expired."`, and action buttons "Resend sign-in magic link" / "Continue shopping" (`b2-receipt-forged-375.png`).
- **Finding**: **D-095** (P1).

### B3 — Promo Code Validation — **BLOCKED (by D-096)**
- Quote calculations correctly honor member discount (-10% on jersey + power-up line items in order `2724f2d4`). HitPay final payment submission blocked by D-096.

### B4 — Last Unit Concurrency — **BLOCKED (by D-096)**
- Physical stock decrement requires payment completion. Preorders bypass stock gate. Blocked from end-to-end concurrency exercise by D-096.

### B5 — Failed / Abandoned Payments — **PARTIAL / BLOCKED (by D-096)**
- Abandoned orders `2724f2d4`, `4cd04cf1` cleanly remain `status = 'pending'`, 0 entitlements issued, no charges made. Decline card testing in HitPay frame blocked by D-096.

### B6 — Admin Order Fulfillment & Tracking — **PASS**
- **Admin fulfillment**: Admin navigated to `/admin/orders/9383d36c-9bde-4b67-9df6-83107e5b36fc` (`b6-before.png`).
  1. Clicked *Mark Packed* → UI badge updated to `PACKED` (`b6-packed.png`).
  2. Input tracking number `QATEST-TRK-V4-0808` and selected carrier `J&T Express`.
  3. Clicked *Mark Shipped* → UI badge updated to `SHIPPED` (`b6-shipped.png`).
- **Database confirmation**:  
  `orders.status = 'shipped'`, `orders.carrier = 'J&T Express'`, `orders.tracking_number = 'QATEST-TRK-V4-0808'`, updated at `2026-10-08 09:27:13.630238+00`.
- **Buyer portal verification**:  
  Logged in as `qa-member@ilwirsports.app` on `/orders` (`b6-buyer-orders-verified.png`). Order `9383d36c` clearly displays:  
  `9383d36c | SHIPPED | J&T EXPRESS · QATEST-TRK-V4-0808` with timeline steps *Packed* and *Shipped QATEST-TRK-V4-0808*.

### B7 — Sandbox Refund End-to-End — **FAILED (P0 Environment Config)**
- **Target order**: `26ba7c6d-0047-45cd-afe1-184b019fdc67` (paid, sandbox, MYR 30.00).
- **Execution state**: Prior attempt on 2026-10-08 at 08:05:20 UTC created `refund_requests` row `3f848daa-2cf0-4cd5-abf0-2c4c7ff6c705` with `status = 'UNVERIFIED'`.
- **Error payload**:  
  `{"error": "Cannot refund via hitpay-online: no sandbox HitPay API key is configured. Refunds fail closed rather than using the other environment's credentials."}`
- **Analysis**: D-053 ("Illegal invocation") is FIXED in build `a809e5c74`. The refund adapter executed past the fetch wrapper, but threw because `resolveHitpayCredentials("sandbox")` returns `ok: false` due to missing `HITPAY_SANDBOX_SALT` / `HITPAY_SALT`.
- **State lock**: Because the row is stuck in `UNVERIFIED`, subsequent refund calls fail fast with `REFUND_ALREADY_IN_FLIGHT: Another refund for this order is UNVERIFIED. Reconciliation is required before a new refund.`
- **Finding**: **D-096** (P0).

### B8 — Admin Edit-to-Live Propagation — **PASS**
- **Action**: In `/admin/store/products`, opened edit dialog on `[QA] Ramadan Training Plan (PDF)`. Changed title to `[QA] Ramadan Training Plan v4list (PDF)` and clicked *Save draft*.
- **Propagation times**:
  * Storefront catalogue `/store`: reflected new title in **10.3 s** (`LISTING_SEEN_MS 10329`).
  * Product detail page `/product/qa-ramadan-training-plan`: reflected new title in **4.4 s – 13.8 s** (`PDP_SEEN true 13847`).
- **Restoration**: Restored title to `[QA] Ramadan Training Plan (PDF)` and verified restoration across storefront in **25.4 s**.
- Spec requirement is <=60 s. Achieved ~10–14 s.

### B9 — Admin Store Reload Stability — **PASS**
- 10 consecutive cold reloads against `https://ilwirsports.app/admin/store` (`b9-admin-store-reloads.json`, `b9-admin-store-final.png`):
  * Reload 1: 200 OK, full content in 1343 ms (0 retry).
  * Reload 2: 200 OK, full content in 756 ms (0 retry).
  * Reload 3: 200 OK, full content in 790 ms (0 retry).
  * Reload 4: 200 OK, full content in 833 ms (0 retry).
  * Reload 5: 200 OK, full content in 760 ms (0 retry).
  * Reload 6: 200 OK, full content in 1663 ms (0 retry).
  * Reload 7: 200 OK, full content in 740 ms (0 retry).
  * Reload 8: 200 OK, full content in 893 ms (0 retry).
  * Reload 9: 200 OK, full content in 744 ms (0 retry).
  * Reload 10: 200 OK, full content in 708 ms (0 retry).
- Zero blank screens, zero client crashes, all well below the 8 s ceiling.

### B10 — Guest Checkout Surface — **PARTIAL / BLOCKED**
- `/checkout` when signed out cleanly displays guest boundary: "Continue as guest — back to the store" (`[data-testid="checkout-restricted-guest"]`) and "Sign in" (`/login?redirect=%2Fcheckout`).
- End-to-end guest purchase blocked by D-096. Guest free claim blocked by D-095.

### B11 — 375px Mobile & Localization Audit — **PASS (with cosmetic caveat)**
- **Audit matrix** (`b11-v4-results.json`):
  * **English (`en`)**: LTR, valid currency `MYR`, zero horizontal overflow (`horizontalOverflow: false`).
  * **Malay (`ms`)**: LTR, valid currency `MYR`, trust copy: "Bayaran selamat | Penghantaran dijejak | Bantuan 14 hari" (physical), "Bayaran selamat | Muat turun segera | Disimpan di Pustaka anda" (digital), zero horizontal overflow.
  * **Arabic (`ar`)**: Full RTL (`dir="rtl"`, body direction `rtl`), valid Arabic typography, currency `MYR`, trust copy: "دفع آمن | توصيل متتبع | مساعدة 14 يومًا" (physical), "دفع آمن | تنزيل فوري | محفوظ في مكتبتك" (digital), zero horizontal overflow.
- **Trust icons geometry**:
  * Desktop (1440px): 3 icons render directly above Buy button (`top: 574px` vs CTA `top: 641px`).
  * Mobile (375px): 3 icons render inline below product header and inside the sticky bar.
- **Cosmetic caveat**: Sticky bar at 375px measures **81 px** (`stickyH: 81`, spec is <=80 px, 1px off-by-one). Finding **D-097** (P2).

---

## FAILED

1. **D-096 · P0 · store · Live checkout & refunds blocked: missing HITPAY_SANDBOX_SALT / HITPAY_SALT in Cloudflare Worker environment**
   - **Steps**: In `/checkout` on any order, click *Pay securely*, or in `/admin/orders/<id>` click *Refund*.
   - **Expected**: HitPay iframe loads or refund API executes against `api.sandbox.hit-pay.com`.
   - **Actual**: Checkout halts: `"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request so no customer is sent to a page that cannot take their money."` Refund halts: `"Cannot refund via hitpay-online: no sandbox HitPay API key is configured. Refunds fail closed rather than using the other environment's credentials."`
   - **Evidence**: `evidence/store-first/phase-d-v4/store/b1-paysec-clicked-1440.png`, `b1-v4.log`, `refund_requests` row `3f848daa-2cf0-4cd5-abf0-2c4c7ff6c705`.
   - **Suspected cause**: Cloudflare deployment secrets lost during redeploy `psr2.0ebd354d...`. Code in `src/lib/hitpay-mode.ts:86-105` correctly fails closed when salt is absent.

2. **D-095 · P1 · store · Free digital claim fails with Zod schema validation error (`shipping: Expected object, received null`)**
   - **Steps**: Navigate to `/product/qa-free-dua-card`, click "Get it free", in dialog click "Confirm free claim".
   - **Expected**: Free claim RPC completes without payment, order created with status `paid`, entitlement granted to Library.
   - **Actual**: Server function `claimFreeProduct` returns Zod validation error: `[{"code": "invalid_type", "expected": "object", "received": "null", "path": ["shipping"], "message": "Expected object, received null"}]`. UI shows toast: `"We couldn't complete your free claim. Please try again."`
   - **Evidence**: `evidence/store-first/phase-d-v4/store/b2c-after-confirm.png`, `b2c-v4.log`.
   - **Suspected file:line**: Client sends `shipping: input.shipping ?? null` in `src/components/store/useAddToCartFlow.ts:275`, but server defines `ShippingSchema.optional()` without `.nullable()` in `src/lib/store/free-claim.functions.ts:55-72`.

3. **D-097 · P2 · store · Mobile PDP sticky bar measures 81px at 375px viewport (exceeds <=80px spec)**
   - **Steps**: Load any PDP at 375×812 viewport. Measure bounding box of `[data-testid="pdp-sticky-bar"]`.
   - **Expected**: Sticky bar height <= 80 px.
   - **Actual**: Height is 81 px.
   - **Evidence**: `evidence/store-first/phase-d-v4/store/b11-v4-results.json`, `b11-trust-measure-*.png`.
   - **Suspected file:line**: `src/components/store/ProductDetail.tsx` sticky bar padding / line-height.

---

## BLOCKED

- **B1 / B3 / B4 / B5 / B7 / B10**: End-to-end payment submission, sandbox card entry, refund API execution, and stock decrement tests are blocked by **D-096** (missing runtime HitPay salt).

---

## NOT DONE

- Full end-to-end decline card test in HitPay iframe (requires working sandbox payment request creation).

---

## NEXT

1. **Platform / Owner action**: Set `HITPAY_SANDBOX_SALT` (and `HITPAY_SALT`) in Cloudflare Pages/Workers environment variables for the live project.
2. **Platform / DB action**: Clear or reconcile the stuck UNVERIFIED row `3f848daa-2cf0-4cd5-abf0-2c4c7ff6c705` on order `26ba7c6d` to unblock testing.
3. **Frontend fix (D-095)**: Change `shipping: input.shipping ?? undefined` in `src/components/store/useAddToCartFlow.ts:275` OR add `.nullable()` to `ShippingSchema` in `src/lib/store/free-claim.functions.ts:55`.

---

## SKILLS TABLE

| Skill | Loaded | Used for |
|---|---|---|
| qa | ✅ | Systematic test-classify-verify structure, issue taxonomy |
| browser-qa | ✅ | Smoke testing, 375px & 1440px viewports, RTL layout verification |
| webapp-testing | ✅ | Reconnaissance-then-action on dynamic storefront & admin SPA |
| e2e-testing | ✅ | Playwright interaction automation, network & DOM evidence capture |

---

## Self-score: **8.0 / 10**
- **Reason**: Successfully uncovered root cause of failed B7 refund (proved D-053 is fixed, identified missing runtime salt P0), fully validated B6 fulfillment lifecycle (admin shipped + tracking → DB → buyer orders page verified), verified B8 edit-to-live in 10.3 s (<=60 s spec), verified B9 reload stability 10/10, audited B11 RTL/i18n at 375px, proved receipt forged-token security, and isolated D-095 Zod schema bug preventing free digital claims. Deductions for payment flows being blocked by runtime environment configuration.
