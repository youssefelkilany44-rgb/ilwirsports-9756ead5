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
4. **Refund execution. — RESOLVED 2026-09-04, see §9.1.** The owner chose **real refund
   execution, admin-initiated only**, rail-agnostic so a future payment terminal is an adapter
   rather than a rewrite. `refund_requested` remains a customer-visible *request* state; it is no
   longer the launch answer. Sandbox only until live keys are explicitly authorised.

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

---

## 9. Clarifications

### Session 2026-09-04

- Q: For launch, does an admin issuing a refund need to move money from inside ILWIR, or is marking it refunded plus a manual bank transfer enough? → A: **Real refund execution, admin-initiated only, rail-agnostic for future terminals.** (owner, overriding the manual-only recommendation)
- Q: The cart shows a first-purchase 10% welcome discount beside an "Unlock 5-10% off · upgrade" membership teaser. Which way should that resolve? → A: **Neither compete nor stack — sequence them.** Welcome closes the first order; membership is sold on the success screen. (owner asked for the researched answer, not the offered options)
- Q: Given the store is mostly BUILT, what does "finish the store" mean? → A: **Proof and the unswept admin surface — not a rebuild.** (resolved from the code scan, §9.3)
- Q: Oversell policy — reserve-at-checkout (A) or guarded-decrement-with-auto-refund (B)? → A: **(A), as already implemented.** §6.1 resolved.
- Q: HitPay live keys? → A: **Sandbox only. Standing owner instruction, not re-opened by this spec.** §6.3 resolved.

### 9.1 Refund execution — decided

The owner chose real refund execution over the manual-only recommendation, **admin-initiated only**,
and named future payment terminals as a design constraint. That last clause is the important one:
it makes the refund a **rail-agnostic operation**, not a HitPay call with a button on it.

What the market does, and what ILWIR therefore must do:

| Practice | Source | Consequence for ILWIR |
|---|---|---|
| Idempotency key is **mandatory** on refund creation (Shopify Admin API 2026-07) | Shopify `refundCreate` | Every refund attempt carries a stable key — `refund:{order_id}:{attempt}` — so a retry after a timeout cannot double-refund |
| Store the provider's own ids (`refund.id`, `payment_intent`, `charge`) | Stripe reconciliation guidance | Persist the HitPay refund reference on `payments`, not only our own status |
| Pull refund data on a schedule to catch discrepancies, especially partials and disputes | Stripe reconciliation guidance | A reconciliation read that compares provider state to `payments`, and reports drift rather than silently trusting our row |
| Test with a controlled order verifying **inventory, notification, transaction status and accounting** | Shopify refund testing guidance | Four independent assertions per refund — matching Constitution Principle IV, which already forbids treating them as one claim |

- **FR-044** Refund execution is initiated **only** by an authenticated admin. No customer-facing
  control issues a refund. A customer may request one; a request is not an execution.
- **FR-045** Refund execution goes through a single rail-agnostic server function that takes the
  order and an idempotency key and dispatches to a per-rail **adapter** (`src/lib/refund/adapters/`),
  each implementing one operation and performing no database writes and no notifications of its own. HitPay is the first
  implementation; manual DuitNow remains a rail, not a fallback hack; a future card terminal is a
  third. No caller knows which rail ran.
- **FR-046** Every refund attempt carries a stable idempotency key. A repeated attempt with the same
  key returns the first result and performs no second money movement.
- **FR-047** The provider's own refund reference is persisted alongside ILWIR's status. A refund
  whose provider reference is absent is `UNVERIFIED`, never `refunded`.
- **FR-048** A reconciliation read compares provider refund state against `payments` and surfaces
  drift in admin. Divergence is displayed, never auto-corrected.
- **FR-049** Refund remains **sandbox-only** until the owner explicitly authorises live keys. The
  sandbox path must be provably exercised end to end before live is even discussed.
- **SC-014** One sandbox refund is executed by an admin and four independent assertions pass:
  stock restored, buyer notified, `payments` carries the provider reference, and the commission
  reversal row exists. A duplicate attempt with the same key moves no second amount.

### 9.2 Welcome discount vs membership — decided, and it is a sequencing answer

The owner asked for the researched answer rather than the three options offered. The research does
not support any of them, because the two offers are not competing for the same moment.

**What the evidence says.** One-time discounts convert better **at the first purchase**;
memberships win on **lifetime value** — brands pairing a membership with transactional commerce
report members at **20–30% of customers but 60–70% of revenue**, and paying members stay
**two to five times longer** than free-tier users. The mechanism is the **endowment effect**: once
someone has paid for access they value the benefit more and use it more. Tiered VIP structures
outperform flat discounts because they add exclusivity and progression, not just a lower number.
And the documented conversion killer is precisely ILWIR's current cart: a shopper holding one offer
meeting a second offer whose interaction rule they cannot see.

**So: sequence, do not choose.**

| Moment | What shows | Why there |
|---|---|---|
| **Cart / checkout** | The larger of welcome-10% or member-% applies automatically, with one sentence naming which won and by how much. No teaser, no upgrade CTA, no stacking. | This is the highest-drop-off moment. Every additional decision here costs orders. The teaser competes with the checkout and loses both. |
| **Order success screen** | "Your member price on this order would have been RM X. Membership pays for itself in N orders." — with the real numbers from the order just placed. | Peak goodwill, zero purchase risk, and the endowment effect is live: they have just paid, so the value of belonging is felt rather than argued. |
| **Order history** | Cumulative "you have saved / you would have saved" across all orders. | Turns the tier into progression rather than a one-off pitch. |

- **FR-050** The cart and checkout apply the larger of the welcome discount and the member discount,
  never both, and never present a competing upgrade CTA. Exactly one sentence states which applied
  and what it saved.
- **FR-051** The membership upsell is rendered on the order-success surface and in order history,
  computed from that customer's real order totals. It never appears in cart or checkout.
- **FR-052** Both figures derive from the single pricing helper required by Constitution
  Principle II. The upsell may not compute its own number.
- **FR-053** No surface claims a saving that a customer could not actually have obtained. A
  hypothetical saving is labelled as hypothetical.
- **SC-015** In the cart, exactly one discount line renders and no upgrade CTA is present, at 375px
  and desktop. On the success screen, the member-price comparison renders using the real order
  total, and its number matches the pricing helper's output for that basket.

### 9.3 What "finish the store" means — resolved from the code, not from the ledger

The store is substantially **built**. Measured this session against the working tree:

| Claim | Verdict | Evidence |
|---|---|---|
| Order status → customer notification | **BUILT, production-grade** | `admin.functions.ts:1906-1957` — `rpc("create_notification")` **and** `notifyUsers` (push) **and** `post_order_support_message` carrying the tracking number, all with `dedupeKey`, all non-fatal |
| Member discount | **BUILT** | `store-pricing.ts`, `MemberPrice.tsx`, `member-checkout-discount.test.ts`, `cart-member-savings.test.ts` |
| Refund → restock → commission reversal | **BUILT, sophisticated** | `updatePaymentStatus` — opt-in restock latched to `paid`/`packed` only, `create_order_refund_reversal`, admin alert + audit + email on reversal failure |
| Shipping / tracking | **BUILT** | `shipping-carriers.ts`, `order-transitions.ts`, `order-status-flow.ts` |
| S-C11a SSR stream buffering | **ALREADY FIXED — the checkbox is stale** | `ssr-error-sanitizer.ts:142` returns the response untouched for `status < 500`; only 5xx is buffered |

A methodological note worth keeping: a grep for `from("notifications").insert` in the order path
returns **one** row, an admin alert, which reads as "customers are never notified." That conclusion
is wrong. Customer notifications go through `rpc("create_notification")` and `notifyUsers`. **The
negative control is what caught it.** No absence is recorded in this spec without one.

Therefore "finish the store" is **not** a rebuild. It is three things:

1. **Proof** — the built paths have never been walked against a deployed build. §5.2 is a column of
   `unverified`, and that word is honest.
2. **The unswept admin surface** — spec 009 classified 91 admin routes and *explicitly excluded* the
   **25 `admin.store.*` routes**. They have never been classified A/B/C/D. This is the single
   largest un-audited surface in the product.
3. **Premium finish** — `admin.store.products.tsx` is **4,184 lines** against the 800-line ceiling in
   the global coding standards, five times over. Size here is not a style complaint: a 4,184-line
   route is where "every control does what its label says" stops being checkable.

- **FR-054** All 25 `admin.store.*` routes are classified A/B/C/D on the 009 model — A genuinely
  empty, B broken read, C a control that does not control, D demo presented as real — with one row
  each, measured against a named deployed SHA.
- **FR-055** `admin.store.products.tsx` is decomposed below the 800-line ceiling with no behaviour
  change, proven by the existing tests passing before and after.
- **FR-056** Every store surface, customer and admin, renders distinct empty, loading, restricted,
  failed and success states. A failed read never renders as absence — Constitution Principle V.
- **SC-016** Zero of the 25 `admin.store.*` rows remain `UNCLASSIFIED`, and every class-C and
  class-D row is resolved or documented with the reason.
- **SC-017** No route file in the store surface exceeds 800 lines.
