# ILWIR STORE — PHASE A: System & Business-Logic Audit (code-grounded, no code changed)

**Date:** 2026-08-21 · **Repo:** `youssefelkilany44-rgb/ilwirsports-d9235bc6` ·
**Method:** direct code/SQL inspection + reconciliation with the committed
`specs/store-launch-readiness` spec. Every load-bearing claim below cites a file/line.

> **Premise correction (blocking a wrong turn).** The mission template repeatedly says
> "Flutter application / Flutter engineer." **ILWIR is not Flutter.** `package.json` name is
> `tanstack_start_ts`; stack = **TanStack Start + React 19 (SSR) + Vite 7 + Supabase**
> (`@tanstack/react-start`, `@supabase/supabase-js`; no `pubspec.yaml`). The Medusa/Saleor/
> Bagisto/Woo/Magento references are used below as **architecture references only** — none of
> the Flutter-mobile guidance applies. This audit is against the real code.

---

## 1. Overall status: **YELLOW-GREEN**

The store is a **coherent, server-authoritative commerce system**, not a UI shell. Payment,
pricing, order state, and stock are all enforced server-side with idempotency and audit trails.
It is **green in-main** (see the launch-readiness spec) and gated to go live only on an owner
**Publish + 2 migrations**. One genuine architectural gap (oversell TOCTOU) and a set of
operational/owner items keep it from unqualified GREEN. **No P0 code defect is open.**

---

## 2. Customer → Backend → Admin system map (verified)

```
CUSTOMER                         BACKEND (server-authoritative)              ADMIN
Storefront  ─ Storefront.tsx     listProducts projection                    admin.store.* routes
  Cart      ─ Cart.tsx           cart.functions.ts                          product/variant/stock CRUD
  Checkout  ─ Checkout.tsx  ───▶  orders.functions.ts (STOCK GUARD :305)     admin.orders (needs-action,
  Pay(HitPay)─HitPayEmbed.tsx     creates order 'pending' + payments row      detail, notes, cancel)
     │                            computeStoreOrderTotals mirrors trigger    admin.webhook-logs
     ▼                                                                       admin.store.settings
  HitPay hosted page ─────────▶  api/public/webhooks/hitpay.ts  ◀── the ONLY authority on "paid"
                                   1. verifyHmac + timingSafeEqual → 401 on bad sig
                                   2. idempotency gate (UNIQUE) → dup short-circuits 200
                                   3. orders.status = 'paid'  (service_role)
                                        └─▶ TRIGGER orders_decrement_stock_on_paid (idempotent)
                                        └─▶ TRIGGER orders_post_status_to_support
                                        └─▶ recordStoreEvent(payment_success) [deduped by order]
                                        └─▶ notifyAdmins(alsoEmail) [deduped] + buyer receipt
  Orders/History ◀── orders read (RLS: user_id = auth.uid())
```

**The client never decides payment success.** `status='paid'` is written only by the
service-role webhook after HMAC verification (`api.public.webhooks.hitpay.ts:297-305`).

---

## 3. Store Contract (essentials, as the code actually enforces them)

| Domain | Authoritative rule | Where enforced |
|---|---|---|
| **Pricing** | ONE formula. `orders_recompute_totals()` DB trigger is authority; `computeStoreOrderTotals()` mirrors it exactly; cart/checkout/server all derive from it. No inline discount math. | `store-pricing.ts:120`; Constitution Principle II |
| **Order states** | enum `order_status`: `pending → paid → packed → shipped → delivered`, plus `pending_review, cancelled, refunded, failed, abandoned, expired`. Buyer edits only allowed while `pending`/`pending_review` (RLS `USING status IN (...)`). | migrations `…100008` (enum), `…154629:105` (RLS) |
| **Payment** | HitPay hosted; webhook is sole authority; HMAC-SHA256 + `timingSafeEqual`; idempotency gate on `(payment_request_id,event_type)` before any write; audit to `payment_audit_logs`/`webhook_events`. | `api.public.webhooks.hitpay.ts:7-135`; `hitpay-idempotency.server.ts` |
| **Inventory** | Server-authoritative. Checkout **refuses** when `qty > available` or out of stock (non-preorder). Stock decremented on `pending→paid` only, idempotent (`OLD.status IS DISTINCT FROM 'paid'`); negative clamped to 0 + `stock_clamp_negative` audit row. | `orders.functions.ts:305-321`; migration `…150443:48-68` |
| **Promotions** | percent codes redeem live via trigger; amount/free-ship engine + admin CRUD in-main (migration pending). Member Plus/Pro/Elite discount enforced server-side (applied+verified 2026-08-16). | launch-readiness rows 5,6 |
| **Membership** | Recurring billing handled in the same webhook (initial `mem_*` ref + renewal via `recurring_billing_id`), via `apply_membership_event` RPC (event-id idempotent). | `api.public.webhooks.hitpay.ts:137-253` |
| **Digital/physical** | `products.product_kind` + `preorder` flags drive availability; preorder bypasses the out-of-stock refuse. | `orders.functions.ts:305-317` |

---

## 4. Reference comparison (Medusa / Saleor / Bagisto / Woo / Magento)

| Concern | Mature platforms | ILWIR | Verdict |
|---|---|---|---|
| Payment authority | webhook/server verifies, never client | **same** (HMAC + service-role only) | ✅ parity |
| Webhook idempotency | dedupe key before side-effects | **same** (UNIQUE gate) | ✅ parity |
| Single pricing source | server recomputes totals | **same** (DB trigger + mirror) | ✅ parity |
| Order state machine | explicit statuses + guarded transitions | enum + RLS/trigger guards | ✅ parity (see §5.2) |
| **Stock reservation** | **reserve/hold at checkout** (Medusa `reservation`, Saleor `allocate`) to prevent oversell | **decrement at paid, clamp on negative** — no hold | ⚠️ **intentional difference; oversell window open** |

---

## 5. Findings

### 5.1 (Primary, real) Oversell TOCTOU on the last unit — **MEDIUM (LOW likelihood now)**
Checkout's stock guard (`orders.functions.ts:305`) is a read-then-write with no row lock, and
stock isn't held until `paid`. Two concurrent buyers of the last unit can both pass the guard,
both create orders, both pay. The paid-trigger then clamps the second to `stock=0` and writes a
`stock_clamp_negative` audit row — **detection, not prevention**; the store now owes 2 units for 1.
- **Why low right now:** the kit is effectively made-to-order, "30 Founding" is a marketing cap
  (not per-variant stock=1), pre-launch concurrency ≈ 0, and it is logged when it happens.
- **Fix is a business decision (do NOT auto-implement):** (A) reserve-at-checkout with a TTL hold
  + `SELECT … FOR UPDATE` capacity check at order creation (Medusa/Saleor model), vs. (B) keep
  decrement-at-paid but add an atomic guarded decrement (`UPDATE … SET stock=stock-qty WHERE
  stock>=qty`) at the `paid` transition and **auto-refund** the loser. (B) is smaller but needs the
  owner's call on auto-refund policy + HitPay refund wiring. **Owner decision required before build.**

### 5.2 (Minor) State-machine transitions not centrally constrained — **LOW**
Valid transitions are enforced piecemeal (RLS limits buyer edits to `pending`/`pending_review`;
triggers react to `paid`). There is no single `CHECK`/function rejecting an arbitrary admin jump
(e.g. `delivered → pending`). Admin UI gates this, but not the DB. Reference platforms centralize
this. Candidate hardening, not a defect.

### 5.3 (Watch) Idempotency gate is conditional — **LOW**
The dedupe gate runs only `if (dedupeKey && eventType)` (`…hitpay.ts:117`). For store orders
`reference_number` is always present so the gate always engages; and even a gate-bypass is caught
downstream (stock trigger guarded, `recordStoreEvent`/`notifyAdmins` deduped by order id). Defense
in depth is real; noted only for completeness.

### 5.4 Already-known, owner-gated (from launch-readiness spec — not defects)
Publish the app; apply migrations `20260818160000` (amount/free-ship promo) and `20260820000000`
(admin order mgmt); HitPay live keys; QA creds in CI for Member/Admin E2E. Perf row 16 (i18n
client-split) is the one open autonomous lever — specced separately, needs a tested pass.

---

## 6. What is NOT wrong (do not rebuild)
Payment webhook, idempotency, pricing single-source, member discount, promo engine, admin orders,
FCM/email fallback, cart query-key + member-savings display, importer, SEO/JSON-LD/sitemaps — all
verified working in-main (this audit + launch-readiness rows 1-15). **Rebuilding any of these
would be a regression.**

---

## 7. Recommended sequence (Phases B→O condensed)
1. **Owner unblocks live** (Publish + 2 migrations) → flips rows 1-12 live; only then is full
   Member/Admin E2E meaningful.
2. **Owner decides oversell policy** (§5.1 A vs B) → then implement + test (concurrent-purchase
   test using two racing `paid` transitions).
3. Optional hardening: centralize state-machine transitions (§5.2); i18n client-split (perf).
4. Extend persona/E2E to cover the failure matrix (out-of-stock race, dup webhook, expired promo,
   payment-cancel/retry) — several already covered (`hitpay-idempotency.test.ts`,
   `store-e2e-comprehensive.test.ts`, `notify-admins-on-sale.test.ts`).

**Blocking questions for the owner (only these — everything else proceeds autonomously):**
- Oversell policy: reserve-at-checkout (A) or guarded-decrement-with-auto-refund (B)?
- If (B): is auto-refunding the losing concurrent payment acceptable, and are HitPay refunds in scope now?
