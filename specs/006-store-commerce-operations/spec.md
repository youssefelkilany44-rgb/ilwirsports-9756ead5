# Spec 006 — Store & Commerce Operations (umbrella)

**Created:** 2026-09-02 · **Status:** draft v1 (specify complete; clarify/plan/tasks/analyze/implement/converge pending)
**Repo HEAD at authoring:** `ba6538ebc` · **Deployed SHA verified at authoring:** `ba6538ebc` (`/version.json`, valid JSON)
**Constitution:** `specs/constitution.md` + `specs/admin-order-management/CONSTITUTION.md` (both binding)

> **This spec does not replace any existing store spec.** The six prior documents listed in §2 stay
> where they are and remain the record of what was built and when. 006 is the *umbrella*: it holds
> the single launch-truth matrix, and it re-derives status from evidence rather than inheriting
> checked boxes.

---

## 1. Why 006 exists

Store work is spread across six specs written at six different moments. Each was accurate when
written. None of them can answer, today, the only question that matters:

> For every Store surface a customer or an admin can touch — does the input actually reach the
> database, come back on reload, and leave an audit trail?

Three incidents from the last two days set the evidence bar for this spec:

- **A route existed, compiled, had unit tests, and passed every gate — and 404'd in production.**
  `season-close-scheduler.ts` exported its handler but never called `createFileRoute`. It was the
  only one of 21 hook files that did not. Fixed at HEAD; guarded by
  `src/test/api-hook-routes-registered.test.ts`.
- **A build artifact shipped unparseable for two deploys** (`version.json` carrying a raw newline),
  so release verification silently could not confirm any deployed SHA.
- **A TestSprite run against the deployed build produced two confident false negatives**
  (missing JSON-LD, missing canonical/og:title) that were disproven in under a minute by direct
  measurement.

**Therefore, in this spec:** a green test is not proof. A compiled handler is not proof. A checked
box in an older spec is not proof. Proof is defined in §3.

---

## 2. Reconciliation of the six existing sources

| Source | Keep as | What 006 takes from it | What 006 must re-verify |
|---|---|---|---|
| `specs/store-completion/spec.md` | historical record | The "do-not-rebuild" list (importer, SEO engine, product feed) is load-bearing and still governs | Mobile-first admin gap — its only red row; status unknown at authoring |
| `specs/store-launch-readiness/spec.md` | prior launch matrix | The 16-row readiness matrix and the owner-gated list; its row 14 already recorded sitemaps as `application/xml` **on GET** | Every row marked "PASS (in-main)" — in-main is not live |
| `specs/store-system-audit/PHASE-A-audit.md` | architecture truth | Customer to backend to admin map; the Store Contract table; the "what is NOT wrong" list | Section 5.1 oversell TOCTOU — appears resolved by reservation, see §6 |
| `specs/store-inventory-reservation/design.md` | design of record | Reserve/release model | Whether reserve, expiry and release actually run in production |
| `specs/admin-order-management/*` | shipped feature record | Constitution (10 principles), order state machine, notification contract | Its `tasks.md` is 100% checked, yet Mark Packed is reported broken in production |
| `specs/one-link-product-importer/spec.md` | shipped feature record | Importer contract | Confirmation and dry-run behaviour when driven as an MCP mutation |

**Direct contradiction to resolve first:** `admin-order-management/tasks.md` marks Phases 3-6
complete including status transitions, yet a TestSprite run on 2026-09-02 observed **Mark Packed
returning "Something went wrong" twice** on a real PAID order. Either the checked box is stale or
the production build differs from main. This is task **S-A01** and it is P0.

---

## 3. Evidence standard (binding for every row in §5)

A surface may be marked **proven** only when all five hold and the evidence is recorded:

1. **Input** — the control was operated in a browser (not simulated), by the stated role.
2. **Server effect** — the named server function or RPC ran and the named table changed.
3. **Reload proof** — a full page reload shows the new state, ruling out optimistic-UI-only.
4. **Audit** — the expected `store_audit_log` / `payment_audit_logs` / `webhook_events` row exists.
5. **Negative control** — the same probe, run against a case that should fail, does fail.

Status vocabulary — every row gets exactly one:

| Status | Means |
|---|---|
| `proven` | All five above, evidence recorded |
| `partial` | Some steps proven, at least one missing — the missing step is named |
| `broken` | Reproduced defect, with the reproduction recorded |
| `owner-gated` | Blocked on an action only the owner may take (credentials, migration, publish, real payment) |
| `unverified` | Not yet exercised. **Default. Not a synonym for working.** |

`unverified` is the honest state of most of §5 at authoring time. That is the point of the spec.

---

## 4. Measured inventory (2026-09-02, `ba6538ebc`)

Counts are measured, not quoted. They bound the audit; they prove nothing about behaviour.

| Thing | Measured | Note |
|---|---|---|
| Admin store/order/import routes | **30** | `admin.store.*` (22), `admin.orders*` (3), `admin.import-*` (2), plus preview sub-routes |
| Customer store routes | **8** | `store`, `product/$slug`, `cart`, `checkout`, `checkout.guest`, `checkout.success`, `orders`, `wishlist.manage` |
| MCP tool files (total) | **68** | of which **25** are store / catalog / order related |
| Store-related test files | **62** | green is not proven, see §1 |
| Store server functions | 9 store, 4 cart, 8 orders, 4 guest, 74 admin | `admin.functions.ts` is 3,704 lines |

### 4.1 Reservation model — corrected 2026-09-02

**There is no `public.stock_reservations` table.** Draft v1 of this spec named one in three places.
That was wrong; the identifier does not appear anywhere in the generated schema types (verified
against a control that does resolve). The implemented model is columns on existing tables:

| Element | Where |
|---|---|
| Held quantity | `public.product_variants.reserved` (`integer not null default 0 check (reserved >= 0)`) |
| Hold expiry | `public.orders.reservation_expires_at` (`timestamptz`) |
| Release marker | `public.orders.reservation_released` (`boolean not null default false`) |

Lifecycle, per `supabase/migrations/20260821140000_stock_reservation.sql`:

- `available(variant) = stock - reserved`
- `reserve_order_stock` increments `reserved` with one atomic guarded UPDATE per line, and sets
  `reservation_expires_at`. The `(stock - reserved) >= qty` predicate is evaluated under the row
  lock the UPDATE takes, so two racers cannot both take the last unit.
- `pending -> paid` **consumes** the hold: `stock -= q` and `reserved -= q`.
- `failed` / `cancelled` / `abandoned`, or TTL expiry, **release** it: `reserved -= q`, exactly once.
- Preorder lines are deliberately not reserved.
- Retry is a no-op once the reservation window is set.

### 4.2 Applied migrations (as of 2026-09-02)

| Migration | DDL state | Behavioural state |
|---|---|---|
| `20260818160000_amount_freeship_promo.sql` | **APPLIED** (owner, Lovable SQL editor) | `unverified` — no checkout has redeemed an amount or free-shipping code on the deployed build |
| `20260820000000_admin_order_management.sql` | **APPLIED** (owner, Lovable SQL editor) | `unverified` — and Mark Packed was observed failing *after* the enum and `order_notes` existed, so the DDL was never the whole story. See S-A01 |
| `20260821140000_stock_reservation.sql` | applied (prior) | `unverified` — S-C02 |
| `20260823160000_reserve_order_stock_guest_fix.sql` | reported applied | `unverified` — S-C02 step 1 |
| `20260904030300_season_close_cron.sql` | **NOT applied — do not apply** | blocked on pg_cron, pg_net and the vault `cron_secret` |

DDL applied is not the feature working. Every row above keeps its behavioural status until the
§3 evidence standard is met.

---

## 5. Launch-truth matrix

Columns: Surface | Route | Role | CTA/input | Server fn or RPC | Tables | RLS/authz | Payment/event | Notification | Audit record | Reload proof | Test coverage | Status

### 5.1 Customer

| Surface | Route | Role | CTA/input | Server fn / RPC | Tables | RLS/authz | Payment/event | Notification | Audit | Reload proof | Tests | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Store grid | `/store` | guest | browse, quick-add | `listProducts` | `products`, `product_variants` | public read | — | — | — | not checked | `store-*.test.ts` | `partial` — renders live; CollectionPage + Organization JSON-LD confirmed in SSR **and** hydrated DOM 2026-09-02 |
| PDP | `/product/$slug` | guest | variant + size select | `getProduct` | `products`, `product_variants`, `product_packages` | public read | — | — | — | not checked | yes | `partial` — canonical, og:title and JSON-LD confirmed live; variant selection not proven to persist |
| Wishlist toggle | `/product/$slug` | member | heart control | `toggleWishlist` | `wishlists` | `user_id = auth.uid()` | — | wishlist alert hook | — | **not proven** | yes | `unverified` — TestSprite reported the heart never reaching filled state; not independently reproduced |
| Wishlist manage | `/wishlist/manage?token=` | email link | preference toggles | `getWishlistByToken`, `updateWishlistPrefsByToken` | `wishlists` | token, not session | — | — | — | not checked | `wishlist-link-error.test.ts` | `partial` — **raw zod issue array leaked to the page; reproduced, fixed at HEAD** |
| Cart | `/cart` | guest + member | qty +/-, remove | `getCart`, `addToCart`, `updateCartItem`, `clearCart` | `carts`, `cart_items` | owner or anon cart | — | — | — | not checked | yes | `unverified` |
| Discount precedence | `/cart`, `/checkout` | all tiers | — | `computeStoreOrderTotals` + `orders_recompute_totals` | `orders` | server-authoritative | — | — | — | n/a | `store-order-totals.test.ts` | `broken (messaging)` — first-purchase welcome 10% (`cart.functions.ts:82`) renders beside "Unlock 5-10% off · upgrade". The discount is intended; the two messages contradict. **S-C04** |
| Guest checkout | `/checkout/guest` | guest | place order | `createGuestOrder`, `startHitpayGuestCheckout`, `reserve_order_stock` | `orders` (`reservation_expires_at`, `reservation_released`), `order_items`, `product_variants.reserved` | anon, null owner permitted | HitPay sandbox | receipt email | expected | not checked | `hitpay-preflight-certification.test.ts` | `unverified` — guest null-owner RPC fix reported applied; journey never walked |
| Member checkout | `/checkout` | member | place order | `createOrderFromCart`, `startHitpayCheckout`, `reserve_order_stock` | same | `user_id = auth.uid()` | HitPay sandbox | receipt + admin alert | expected | not checked | yes | `unverified` |
| Payment authority | webhook | system | — | `api/public/webhooks/hitpay.ts` | `orders`, `payments`, `webhook_events`, `payment_audit_logs` | service_role only | HMAC + idempotency gate | admin push and email, buyer receipt | yes by design | n/a | `hitpay-idempotency.test.ts` | `unverified in prod` — architecture verified by the PHASE-A code audit; no live sandbox payment observed |
| Order history | `/orders` | member | view, track | `getMyOrders`, `getOrderDetail` | `orders`, `order_items` | `user_id = auth.uid()` | — | — | — | not checked | yes | `unverified` |

### 5.2 Admin

| Surface | Route | Role | CTA/input | Server fn / RPC | Tables | RLS/authz | Event | Notification | Audit | Reload proof | Tests | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Orders list | `/admin/orders` | admin/staff | status tabs, tap card | `listOrders` | `orders` | `assertStaff` | — | — | — | not checked | 18 tests | `unverified` |
| Order detail | `/admin/orders/$id` | admin/staff | open | `getOrderDetailAdmin` | `orders`, `order_items`, `payments`, `order_notes` | `assertStaff` | — | — | — | not checked | yes | `partial` — TestSprite reached the page |
| **Mark Packed** | `/admin/orders/$id` | admin | button | `updateOrderStatus` | `orders`, `store_audit_log` | `assertStaff` | status change | customer push | required | **failed** | claimed complete by `admin-order-management/tasks.md` | **`broken`** — "Something went wrong" twice on a PAID order, 2026-09-02. **S-A01, P0** |
| Shipping / tracking | `/admin/orders/$id` | admin | tracking input | `assignOrderShipping`, `listShippingRates` | `orders`, `shipping_rates` | `assertStaff` | — | customer push with tracking | required | not checked | yes | `unverified` — sits behind S-A01 |
| Payment review | `/admin/orders/$id` | admin | confirm DuitNow | `updatePaymentStatus`, `approveManualPayment` | `payments`, `orders` | `assertStaff` | manual confirm | customer push | required | not checked | yes | `unverified` |
| Cancel / refund request | `/admin/orders/$id` | admin | cancel | `cancelOrder` | `orders`, `store_audit_log` | `assertStaff` | status change | customer push | required | not checked | yes | `unverified` |
| Internal notes | `/admin/orders/$id` | admin | note body | `addOrderNote` | `order_notes` | staff write; customer reads non-internal | — | — | — | not checked | yes | `unverified` |
| Products | `/admin/store/products` | admin | CRUD, variants, media, stock | `upsertProduct`, `upsertVariant`, `addProductImage`, `adjustVariantStock` | `products`, `product_variants`, `product_images` | `assertStaff` | — | — | `store_audit_log` | not checked | yes | `unverified` — 4,140-line route |
| Draft / publish / rollback | `/admin/store/versions` | admin | publish, restore | `upsertProductDraftContent`, `publishProductContent` | draft plus audit tables | `assertStaff` | publish | — | required | not checked | yes | `unverified` |
| Collections, Homepage, Offers, Boosts | 4 routes | admin | CRUD | various | various | `assertStaff` | — | — | — | not checked | partial | `unverified` |
| Analytics, Brain, Audit, Settings | 4 routes | admin | read | `getAdminAnalytics` and others | various | `assertStaff` | — | — | — | not checked | partial | `unverified` |
| Inventory reservations | none located | admin | — | `reserve_order_stock`, release trigger, TTL sweep | `product_variants.reserved`, `orders.reservation_expires_at`, `orders.reservation_released` | `security definer`; authenticated callers may only reserve their own order, service_role trusted | — | — | — | n/a | migration tests | `unverified` — **no admin surface found for reservations, expiry or low-stock. S-A07** |

### 5.3 MCP (25 store tools)

Per-tool audit is task **S-M01**. The contract every tool must satisfy:

| Requirement | Rule |
|---|---|
| Registration | the tool is actually registered, not merely defined — see the 404'd hook in §1 |
| Role gate | mutating tools require staff; read tools may not widen scope |
| Read-only means read-only | no write path reachable from a read tool |
| Idempotency | repeat invocation does not duplicate an effect |
| Confirmation | publish, media-attach and import require explicit confirmation, never a default-yes |
| Audit | every mutation writes an audit row naming the actor |
| No bypass | no generic catalog-write tool, and no service-role escape reachable by an ordinary user |

`_store-catalog-guard.ts` and `mcp-store-catalog-guard.test.ts` exist and are the starting point.
Two tools are *named* for confirmation (`attach-product-media-with-confirmation`,
`publish-product-with-confirmation`); the naming must be proven to reflect behaviour.

---

## 6. Owner decisions required (blocking only the rows named)

1. **Oversell policy.** PHASE-A §5.1 posed reserve-at-checkout (A) versus guarded-decrement-with-auto-refund (B).
   The model in §4.1 is (A), implemented as an atomic guarded UPDATE under a row lock rather than a
   separate reservations table. Confirm (A) is the intended final policy, and whether an expired
   reservation must notify the buyer.
2. **Welcome-discount messaging.** Keep the first-purchase 10% and fix the contradictory upgrade
   teaser, or gate the welcome discount by tier. This is revenue-facing copy.
3. **HitPay live keys.** Stays sandbox until explicitly authorized. Not requested by this spec.
4. **Refund execution.** Is issuing a real refund in scope for launch, or is `refund_requested`
   plus a manual bank action sufficient for v1?

## 7. Benchmarks to priority (Shopify and Shopee as reference, not as scope)

| Benchmark capability | ILWIR priority | Rationale |
|---|---|---|
| Order fulfilment, refunds, auditability (Shopify) | **P0** | The owner cannot ship anything while S-A01 is broken |
| Searchable / filterable order operations (Shopify) | **P1** | Status tabs suffice below a few hundred orders |
| Granular staff roles (Shopify) | **P1** | `assertStaff` is binary today; spec 005 owns the finer model |
| Clear campaign states, vouchers, visible promo rules (Shopee) | **P1** | The promo engine exists; customer-visible rule clarity is the gap (S-C04) |
| Bundles and add-ons, stock limits (Shopee) | **P2** | `product_packages` already covers most of this |
| Marketplace features (multi-seller, ads, flash-sale tooling) | **backlog** | Explicitly out of scope for launch |

## 8. Non-goals

Rebuilding anything on the PHASE-A "what is NOT wrong" list; multi-currency; partial refunds;
fraud detection; any Flutter or mobile-native work; marketing content generation.
