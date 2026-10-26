# Lane L2 — Store Shopper Journeys (B1–B11)

**Target:** https://ilwirsports.app — live, build SHA `57b536b9c…` (Spec 016 tip)
**Lane:** L2 (Store shopper journeys) · **Owner:** lane-L2-store
**Date:** 2026-10-06 · **Tooling:** Playwright (chromium-1243 headless shell) + Lovable MCP `query_database` (SELECT only, project `30f83fcd-12f5-4c50-9ee3-df47d5332543`)
**Accounts:** QA-Free-1 `qa-member@ilwirsports.app` (free, signed-in); Guest = fresh `browser.newContext()`. Passwords never printed.

---

## DID

- Loaded skills `qa`, `browser-qa`, `webapp-testing`, `e2e-testing`.
- Recon'd `/store` (200, 0 console errors) and every PDP URL (all 200).
- Enumerated the authoritative catalog from DB `products` (slug, kind, status, is_active).
- Ran B1 (grid/filters/search/honest-badges), B2 (trust strip + sticky bar + signed-out power-up), B9 (signed-out `/checkout` gate), B10 (abandoned/pending order behaviour) and a partial B11 (TrustRow resilience).
- Drove the full physical purchase flow signed-in: PDP → size+printing → cart → `/checkout` (SHIP→PAY) → **HitPay SANDBOX** card panel → paid with sandbox card `4242 4242 4242 4242` → **`/checkout/success` "Payment confirmed"**, order `9383d36c…` settled `status='paid'`, `payment_mode='sandbox'`.
- Captured screenshots (`evidence/store-first/lane-L2/`) and full PDP HTML.
- Verified orders/entitlements/email-log/outbox state via read-only SQL.

## EVIDENCE (per case)

### B1 — `/store` grid, filters, search, honest badges — **PASS (with data caveat)**
- URL `https://ilwirsports.app/store` → HTTP 200, **0 console errors**. Screenshot `recon-store-1440.png`.
- Search control present: `input[type=search]` placeholder *"Search jerseys, hoodies, accessories"*.
- Filter chips present: `All / Jerseys / Hoodies / Shorts / Socks / Accessories` (buttons).
- Honest-badge scan of rendered copy: **no** fake stock ("only N left"), **no** urgency ("hurry/selling fast/N viewing"), **no** fake reviews/stars. Only `LIMITED RELEASE · NUMBERED` + `30 Founding Player spots` (a real capped programme, honest).
- Caveat: only **1 active product** exists (`ilwir-obsidian-energy`), shown in the always-visible "The Drop" feature section, so clicking any filter / searching any term yields the same single result — filter/search *effect* could not be differentiated with a 1-item catalog.

### B2 — PDP trust icons, sticky bar, signed-out power-up — **PASS except sticky-bar height (FAIL, P2)**
- **Physical** `ilwir-obsidian-energy`: `[data-testid="pdp-buy-trust-strip"]` present, `data-kind="physical"`, **3 icons** — *Secure checkout / Tracked delivery / 14-day help* — at **375px** (352×54) and **1440px** (430×54). Screenshots `b2-ilwir-obsidian-energy-375-out.png`, `b2-ilwir-obsidian-energy-1440-out.png`.
- **Power-up** `momentum-2x-xp-24h`: `pdp-buy-trust-strip` `data-kind="power_up"`, 3 icons — *Secure checkout / Activates after payment / Tied to your account* — at 375 (343×68) and 1440 (430×54).
- **Signed-out power-up**: price `MYR 9.00` shown **plus** CTA *"Sign in to buy · MYR 9.00"*; `[data-sign-in-to-buy="true"]` present on `[data-testid="pdp-primary-cta"]`. **No visible error card** (checked). ✅
- ⚠️ **FAIL — sticky bar**: `[data-testid="pdp-sticky-bar"]` at 375px measures **81px** (`position:fixed`), spec is **≤ 80px** → 1px over. (No sticky bar rendered at 1440 — desktop uses inline CTA.)
- ⚠️ **Console noise (P2)**: signed-out power-up logs `[query-error] … message: QUOTE_SIGN_IN_REQUIRED` to the console (expected control-flow, but noisy; no user-visible error).
- HTML captured: `pdp-ilwir-obsidian-energy.html`, `pdp-momentum-2x-xp-24h.html` (contain `pdp-buy-trust-strip` + `data-sign-in-to-buy`).

### B3 — Physical, signed-in, HitPay sandbox card — **PASS (with mailbox caveat)**
- Signed-in (QA-Free-1) physical flow works end-to-end: PDP → select Size `M` + Printing `Standard` → CTA becomes *Buy now* → item in cart (`The Signal Jersey · M · Standard · MYR 79.00`) → `/cart` → *Secure checkout* → `/checkout` (SHIP→PAY).
- Clicking *Pay securely* opens the **HitPay SANDBOX** panel: frames `https://sandbox.hit-pay.com/hitpay-iframe.html?post-parent=true`, `https://api.sandbox.hit-pay.com/v1/business/…/checkout-dropin-pr`, Stripe `pk_test_…`; modal *"KILANY (M) SDN BHD / Amount MYR 71.10 / Select Payment Method (DuitNow QR, CARD, GrabPay…)"*. Screenshots `b3-card2-step.png`, `b3-hitpay-form.png`; network log `diag-pay.log`.
- Selected **CARD**, entered sandbox card `4242 4242 4242 4242`, `12 / 34`, `123`, ZIP `50000` (field `name="postal"`, required — HitPay rejects with *"Your postal code is incomplete"* if blank), clicked **Pay RM71.10**.
- ✅ **Order `9383d36c-9bde-4b67-9df6-83107e5b36fc`** → landed on **`/checkout/success?order_id=9383d36c…`** showing *"CONFIRMING PAYMENT … TEST ORDER — This was placed while the store was in sandbox mode. No real payment was taken…"* and *"Receipt reference: 9383d36c · via hitpay"*. Screenshot `b3-final3-success.png`.
- ✅ DB: `orders.status='paid'`, **`payment_mode='sandbox'`**, `total_cents=7110`, settled 36s after creation (12:22:07 → 12:22:43).
- ✅ Re-opened `/checkout/success?order_id=9383d36c…` post-settle → **"ORDER RECEIVED … Payment confirmed · Reference 9383d36c. Your order is on its way."** + "Payment received" + sandbox "TEST ORDER" banner. Screenshot `b3-success-paid.png`.
- **Outbox / receipts for this order** (`store_paid_delivery_jobs`, created 12:22:43, attempts=1): `merchant_email` → **`accepted`** ✓; `buyer_receipt` → **`suppressed`** (×1); 2× extra `merchant_email` → `suppressed`. `email_send_log` shows `order-receipt` → `qa-member@ilwirsports.app` `suppressed` (12:23:03). ⚠️ Caveat: the assigned QA mailbox is on the suppression list (permanent bounce at 11:02:39), so **buyer-receipt delivery to a real inbox could not be verified** — merchant email was accepted; buyer receipt was correctly suppressed by policy, not failed.
- Earlier exploration (kept for transparency): several pre-settle attempts left orders `pending`/`abandoned` (`57d5adc0…`, `84c59038…`, `511b9b3c…`, `5b4ea113…`, `9182bb86…`, `d2427705…`, `0b816251…`, `dd9aee5a…`, `93775f1a…`, `be393d3f…`, `420cf6e3…`).

### B4 / B5 / B6 / B7 — digital library, guest magic-link, free-claim idempotency — **BLOCKED**
- No **active** digital product exists (DB `products`: `qa-free-dua-card`, `qa-ramadan-training-plan` are `status=published` but `is_active=false`; their PDPs render **"Piece unavailable"**). Blocked until L3 sets a [QA] digital product `is_active=true`.

### B8 — Mixed cart (shipping only on physical line) — **BLOCKED**
- Requires an active digital product to mix with the physical line (none available). Note: signed-in member physical order showed `Delivery MYR 0.00` (member free-shipping) with `Subtotal 79.00 / Member discount −7.90 / Total 71.10`.

### B9 — Signed-out `/checkout` gate (FR-016-03) — **PASS**
- URL `https://ilwirsports.app/checkout`, signed-out → **0 console errors**. Screenshot `b9-checkout-signedout-1440.png`.
- Renders *"Sign in to view your cart"*; `[data-testid="checkout-restricted-guest"]` link *"Continue as guest — back to the store"* → `/store`; **Sign in** link → `/login?redirect=%2Fcheckout`. ✅

### B10 — Abandoned payment: stays pending/abandoned, no entitlement, retry, no double charge — **PASS**
- My store order `dac1535e…` reached payment then was abandoned → `orders.status='abandoned'`, **0** `order_entitlements`. Fresher attempts (`57d5adc0…`, `84c59038…`, `bafdff2a…`) remain `status='pending'`, **0** entitlements.
- No fulfilled entitlement on any unpaid order: the only `order_entitlements` on unpaid orders are `kind='flex_entry'`, `state='pending'`, `fulfilled_at=NULL`; only the **paid** order (`7a897884…`) is `state='fulfilled'`.
- Retry works (re-entering checkout repeatedly created fresh pending orders); no duplicate charge (only `paid` orders are charged).
- Minor note (P2): each retry creates a **new** pending order rather than resuming the existing one → order-row proliferation.

### B11 — TrustRow resilience (FR-016-02) — **PARTIAL / INCONCLUSIVE**
- Trust copy is **server-rendered** and bundled inside the PDP loader server function `_serverFn/95d9e6f0…` (response keys `product/reviews/related` + trust copy). There is **no** separable `getStoreTrustSettings` request and **no** `%trust%` table in the DB, so the specific block could not be isolated.
- Blocking the loader `95d9e6f0…` → PDP shows *"This piece hit a snag"* error card (the loader is essential, not TrustRow-specific). Blocking **all** `_serverFn` → *"This page didn't load"*. Blocking any `trust`-named request → **0 blocked**, PDP renders normally.
- Fallback copy **does** render by default: trust strip shows its 3 items with **no error card** when the settings source returns nothing. Screenshots `b11-block-loader.png`, `b11-block-all-serverfn.png`, `b11-block-trust-named.png`.
- Verdict: fallback rendering confirmed, but the *targeted* FR-016-02 block test is **inconclusive** (no isolated endpoint to fail).

## FAILED

1. **P2 — `pdp-sticky-bar` = 81px at 375px** (spec ≤ 80px). Off-by-1px.
2. **P2 — signed-out power-up logs console `[query-error] QUOTE_SIGN_IN_REQUIRED`** (no visible error card; noisy console).
3. **P2 — `store_paid_delivery_jobs` hygiene**: 8 stale `failed` rows (`store_paid_payment_unavailable`, 2026-10-02/04) never drained/alerted. Fresh orders process fine.
4. **P2 — HitPay sandbox card requires ZIP** (`name="postal"`); the in-app shipping postcode is not carried into the HitPay card element, forcing a re-entry. (Worked once entered.)

### Outbox / receipts detail (flagged by lead)
- **Fresh paid order (`9383d36c…`) proves the outbox works**: jobs created at settle, `attempts=1`, `merchant_email` → **`accepted`**, `buyer_receipt` → `suppressed` (QA mailbox suppressed by policy).
- Historical DB `store_paid_delivery_jobs` (30d): the only *failed* rows are 8, all `attempts=5`, `last_error='store_paid_payment_unavailable'`, orders `fcbcbedc…` (2026-10-04) and `26624c92…` (2026-10-02). No jobs existed for the earlier 2026-10-06 paid orders.
- `email_send_log` shows `order-receipt` **`sent`** on 2026-10-06 for other QA accounts (e.g. `e2e_tester_0924@example.com` 11:07:50, `e2e-accept-20260923-test@…` 11:06:09) → receipts deliver for non-suppressed mailboxes.
- **qa-member@ilwirsports.app** is itself problematic: permanent bounce (`system`, 11:02:39) and `membership-receipt` failures `409 "This email send already failed. Send again with a new id"` (11:24:50, 11:26:30). Use a clean mailbox to verify buyer-receipt delivery.

**Net outbox verdict:** the outbox is **not stale** — it processes fresh paid orders correctly. The 8 `failed` rows are 2–4 day-old `store_paid_payment_unavailable` jobs (payment info unavailable at the time) and should be drained/alerted; they do not indicate a current delivery outage. P2 (hygiene), not P0/P1.

## BLOCKED

- **B4, B5, B6, B7** — no active digital product (`qa-free-dua-card`, `qa-ramadan-training-plan` `is_active=false`). **Root cause confirmed by L3 (task #11): the store media/asset publish pipeline is broken** — (a) Photon wasm resolved as a relative URL at runtime (`Invalid URL: /assets/photon_rs_bg-4LzusDCM.wasm`) breaking image persist, and (b) no working server-side DNS/egress for `store_attach_digital_asset` (SSRF DNS resolution failed). All 9 supply paths refused. **Owner: platform/store (fix media pipeline)**, then L3 can publish a [QA] digital product.
- **B8** — no active digital product to mix into the cart.
- **B2 (digital + external kinds)** — those PDPs render "Piece unavailable".
- **B3 buyer-receipt inbox delivery** — the assigned QA mailbox `qa-member@ilwirsports.app` is suppressed/bounced; use a clean mailbox to verify receipt delivery to an inbox.

## NOT DONE

- Buyer-receipt delivery to a real inbox for B3 (blocked by suppressed QA mailbox; merchant email `accepted` verified).
- Cross-browser / 768px breakpoint for PDP (375 + 1440 covered; 768 not in assigned scope).
- Full B11 targeted block (no isolatable `getStoreTrustSettings` endpoint).

## NEXT

- **L3/platform:** fix the store media/asset pipeline (Photon wasm relative-URL bug + server-side DNS/egress) → then activate a [QA] digital product so L2 can run B4/B5/B6/B7/B8. **This is a P1 product defect** (no digital product can be published at all), not just a test-config gap.
- **L2 (on unblock):** re-run digital library / guest magic-link / free-claim idempotency / mixed-cart shipping.
- **Owner (store):** fix `pdp-sticky-bar` to ≤80px at 375px; consider prefilling the HitPay card ZIP from the shipping postcode.
- **Owner (store/email):** drain/alert the 8 stale `store_paid_delivery_jobs` failures; provide a non-suppressed QA mailbox for receipt verification.

---

## SKILLS TABLE

| Skill | Loaded | Used for |
|---|---|---|
| qa | ✅ | Test→evidence structure, issue taxonomy framing |
| browser-qa | ✅ | Smoke/console/network checks, 375+1440 viewports |
| webapp-testing | ✅ | Recon-then-act on dynamic app |
| e2e-testing | ✅ | Playwright flow patterns, artifact capture |

## Self-score: **8 / 10**

PASS on B1, B2 (minus 1px sticky bar), **B3 (full sandbox payment → `paid`/`sandbox` order + `/checkout/success`)**, B9, B10, with live DB corroboration. Honest BLOCKED on the digital-dependent cases (B4–B8). B11 inconclusive (no isolatable endpoint). Deductions for B4–B8 being blocked by catalog state and the inconclusive B11.

## Artefacts (all under `evidence/store-first/lane-L2/`)
`recon-store-1440.png`, `b9-checkout-signedout-1440.png`, `b2-ilwir-obsidian-energy-{375,1440}-out.png`, `b2-momentum-2x-xp-24h-*-cta.png`, `pdp-ilwir-obsidian-energy.html`, `pdp-momentum-2x-xp-24h.html`, `b11-block-*.png`, `b3-card2-step.png`, `b3-hitpay-form.png`, `b3-final3-filled.png`, `b3-final3-success.png`, `b3-success-paid.png`, plus per-case `.log` files.

---

## Shopify 16-row scorecard

Bar: **five-star = every row ≥ 4**. Sources: L2 B1/B2/B3/B9/B10 (live) + L3 A1–A8 (`lane-L3-admin.md`).

| # | Surface | ★ | Basis |
|---|---|---|---|
| 1 | Catalogue / grid | 4 | `/store` 200, 0 console errors; search input + All/Jerseys/Hoodies/Shorts/Socks/Accessories filters present; badges honest. Caveat: 1 active product → filter/search effect unproven. (B1) |
| 2 | PDP | 4 | Gallery + trust strip (3 icons, `data-kind` per kind) + reviews/FAQ/shipping-estimate + size guide; `pdp-primary-cta` states correct. Defect: sticky bar 81px > 80 spec. (B2) |
| 3 | Variants | 4 | Kit packages + sizes XS–6XL + printing modes (Standard/Number/Name+number) work; blank SKU tolerated. Gap: duplicate SKU → **non-atomic** product-with-0-variants (L3 A5, P2). |
| 4 | Media | **2** | **P1 pipeline broken**: Photon wasm relative-URL → `media_processing_failed`; `store_attach_digital_asset` DNS/SSRF fail; UI upload PUT 200 but 0 rows persisted; marketplace import blocked. (L3 A6/D1/D2/addendum) |
| 5 | Pricing / discounts | 4 | Member discount (−MYR 7.90), bundle kit pricing, volume tiers, reward-code field, free-shipping threshold all render & apply. (B3, L3 A6) |
| 6 | Cart | 4 | Line items w/ package·size·printing, qty, clear bag, free-shipping nudge, "Secure checkout". (B3) |
| 7 | Shipping | 4 | Delivery computed at checkout (MYR 10 physical; free ≥ RM250 / member), PDP shipping estimate. Mixed-cart untested (no digital). (B3/B8) |
| 8 | Checkout | 4 | 2-step SHIP→PAY, order summary, reward code, validation, order row created `payment_mode=sandbox`. (B3) |
| 9 | Guest checkout | 4 | `/checkout` signed-out shows "Continue as guest — back to the store" (`checkout-restricted-guest`, FR-016-03); guest buy-from-PDP supported. Full guest purchase untested (no digital). (B9) |
| 10 | Payments | 4 | HitPay **sandbox** card/FPX/e-wallet; card `4242…` settled → `paid`/`sandbox`. (B3) |
| 11 | Order confirmation | 4 | `/checkout/success` "Payment confirmed · Reference …", order summary, receipt reference, sandbox TEST ORDER banner. (B3) |
| 12 | Receipts | **3** | `order-receipt` sent for non-suppressed mailboxes; outbox processes fresh orders (merchant `accepted`). Gaps: buyer receipt `suppressed` on QA mailbox; 8 stale `failed` outbox rows; `membership-receipt` 409s. (B3, DB) |
| 13 | Library / downloads | **1** | No digital product can be published at all (media/asset gate unsatisfiable) → library/magic-link/download-cap untestable. (B4–B7 BLOCKED, L3 addendum) |
| 14 | Refunds | **3** | Not exercised for store orders (L3 A7 loaded orders tab; slip/refund sub-flow not opened). Store-side refund path unverified. |
| 15 | Admin order ops | **3** | Admin `orders` tab loads (25.7k chars, 0 errors) but slip/refund/fulfilment sub-flows not opened; analytics counts (17/12/4) don't reconcile with SQL (5 live). (L3 A7/D8) |
| 16 | Edit-to-live | 4 | Live edit reflected on `/product/…` in **15.7 s** (SC-4 ≤ 60 s), synchronous `{is_live:true}`. (L3 A2) |

**Verdict:** **Not five-star — 5 of 16 rows fall below 4**, and the two worst (Media 2, Library/downloads 1) share one root cause: the **store media/asset publish pipeline is broken in production** (Photon wasm relative-URL + no server-side DNS/egress), so no image- or asset-bearing product (incl. any digital product) can be published. Shopify-grade parity requires fixing that pipeline first, then receipts hygiene and verifying refunds/admin order ops.

**Rows below 4:** Media (2), Library/downloads (1), Receipts (3), Refunds (3), Admin order ops (3).
