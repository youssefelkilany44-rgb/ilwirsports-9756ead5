# Phase B Design — Stock Reservation (close the oversell TOCTOU)

**Status:** DESIGN ONLY — no code changed · **Date:** 2026-08-21
**Decision (owner):** reserve-at-checkout, atomic DB lock + TTL. NOT refund-the-loser.
**Prime directive:** close the one gap; disturb **nothing** already GREEN (payment webhook,
pricing trigger, cart, promo, admin, importer). Stack = TanStack Start + React 19 SSR + Supabase
(never Flutter).

---

## A. Current inventory architecture (verified)
- `product_variants.stock integer` is the only quantity column (added `…store_prod_repair.sql:9`
  area; base table `…100008:259`). **No `reserved` column exists.**
- Availability today = raw `stock`. Decrement happens **only** on `orders pending→paid` via trigger
  `orders_decrement_stock_on_paid` (`…150443:38-73`), idempotent through
  `NEW.status='paid' AND OLD.status IS DISTINCT FROM 'paid'`; negatives clamp to 0 + audit row.
- Checkout-time guard is a **non-atomic read-then-write** (`orders.functions.ts:305-323`): reads
  `stock`, refuses if `qty > available`. Two racers both read the last unit and both pass → the
  oversell TOCTOU. `preorder` variants intentionally bypass the guard.

## B. Current checkout architecture (verified)
`createOrderFromCart` (server fn, auth-gated, `orders.functions.ts:282`):
load cart → **stock guard** → early-access/discount/bundle/signup math → **INSERT `orders`
(status `pending`)** → **INSERT `order_items`** → totals computed by `orders_recompute_totals`
trigger. Payment is a separate step: HitPay `reference_number = order.id`; the **webhook**
(`api.public.webhooks.hitpay.ts`) is the sole authority that flips `pending→paid`, which fires the
stock trigger. So **a pending order + its items already ARE a reservation-in-waiting** — we only
need to make that hold atomic, bounded, and released on non-completion.

## C. Proposed reservation architecture (smallest correct)
Introduce a **reserved counter**, not a separate ledger table (minimal, matches existing model):

```
available(variant) = stock − reserved         -- derived, never stored
```

Lifecycle of one unit:
| State | Meaning | Transition |
|---|---|---|
| **available** | sellable | initial; or released back |
| **reserved** | held by a pending order | at order creation (atomic guarded UPDATE) |
| **paid / consumed** | sold | webhook `pending→paid`: `stock−=q, reserved−=q` |
| **released** | hold returned | terminal-non-paid or TTL expiry: `reserved−=q` |

The **atomic reservation** is a single guarded statement per line (this IS the lock + the check —
no separate `SELECT FOR UPDATE` needed; the UPDATE takes the row lock and re-evaluates the predicate
against committed state):
```sql
UPDATE product_variants
   SET reserved = reserved + _qty
 WHERE id = _variant_id
   AND (stock - reserved) >= _qty;     -- row count 0 ⇒ insufficient ⇒ RAISE ⇒ tx rollback
```
Preorder variants skip reservation (oversell is intended for preorder).

## D. Database changes required
1. `alter table product_variants add column reserved integer not null default 0
   check (reserved >= 0);`
2. `alter table orders add column reservation_expires_at timestamptz;`
   `alter table orders add column reservation_released boolean not null default false;`
3. Index `orders (status, reservation_expires_at) where status = 'pending'` (sweeper efficiency).

## E. RPC / function changes required
1. **`reserve_order_stock(_order_id uuid)`** `SECURITY DEFINER`, `search_path=public`: loop
   `order_items` joined to `product_variants`; skip preorder lines; run the guarded UPDATE per line;
   `GET DIAGNOSTICS rc = ROW_COUNT`; if `rc = 0` → `RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', variant`
   (rolls back all lines reserved in this call). On success set
   `orders.reservation_expires_at = now() + interval '30 minutes'`. **Idempotent guard:** no-op if
   `reservation_expires_at` already set (a retry of the same order must not double-reserve).
2. **Extend `orders_decrement_stock_on_paid`** (existing trigger): on `pending→paid` also
   `reserved = greatest(reserved − q, 0)` in the same UPDATE that lowers `stock`. Keep the existing
   idempotency guard and negative clamp. (Consume = commit the sale + drop the hold.)
3. **New trigger `orders_release_reservation`** AFTER UPDATE: when `NEW.status ∈
   ('failed','cancelled','abandoned','expired')` AND `OLD.status ∉` that set AND
   `NOT OLD.reservation_released` → per item `reserved = greatest(reserved − q, 0)`, then set
   `reservation_released = true`. Idempotent via the flag → double-release impossible.
4. **TTL sweeper** via **pg_cron** (already available): every 5 min,
   `UPDATE orders SET status='abandoned' WHERE status='pending' AND reservation_expires_at < now();`
   — the release trigger does the rest. (Only `pending` expires; `pending_review` = a human is
   reviewing an uploaded receipt, must NOT auto-expire.)
5. **Wire-in (client server-fn):** in `createOrderFromCart`, after `order_items` insert, call
   `supabase.rpc('reserve_order_stock', { _order_id: order.id })`. On raise → **delete the just-
   created pending order** (compensating cleanup; safe — no payment, no side effects yet) and throw
   the friendly out-of-stock error. The earlier read-guard stays only for nice per-item messages;
   the RPC is the authoritative backstop. *(Fully-atomic alternative: fold order+items+reserve into
   one `create_order_with_reservation` RPC. Recommended later; NOT required for correctness — the
   reserve statement is already atomic, so a failed reserve can never oversell, it only leaves a
   stray pending order for the ms until cleanup.)*

## F. RLS / security implications
- `reserved` is written **only** by `SECURITY DEFINER` functions/triggers; no client grant to
  UPDATE it. Add nothing to the authenticated column-grant set → clients still cannot touch it.
- `reserve_order_stock` must verify the order belongs to `auth.uid()` OR run under the existing
  auth-gated server fn context (it does — called from `createOrderFromCart` after auth). `REVOKE ALL
  … FROM PUBLIC` on the RPC; grant `EXECUTE` to `authenticated` only.
- No new readable columns leak (`reserved` need not be client-readable; availability is derived
  server-side or exposed as `stock − reserved` in the existing product projection if desired).
- Constitution: Principle III (column grants) preserved; Principle II (pricing) untouched — totals
  math does not change; Principle V (fail closed) — reservation RAISES rather than silently oversells.

## G. Payment interaction — **ZERO change to `hitpay.ts`**
The webhook still just writes `status='paid'`. Consumption rides the **existing** stock trigger
(extended in E.2). Failure branch already writes `status='failed'` → the **new** release trigger
fires automatically. So the verified, production-grade payment layer is **not edited at all** —
reservations attach purely via DB triggers and one RPC call. Duplicate/retried webhooks stay safe:
paid-consume is guarded by `OLD.status`, release is guarded by `reservation_released`.

## H. Order-state interaction
No new order states (reuse `failed/cancelled/abandoned/expired`). The sweeper uses `abandoned` for
TTL expiry. `pending_review` (receipt uploaded) deliberately keeps its hold — reviewed by a human,
released only if they reject → `cancelled`/`failed` (release trigger fires).

## I. Expiration / release mechanism
30-min TTL from order creation (tunable). Release paths, all idempotent:
- payment success → consume (E.2)
- payment failure → webhook sets `failed` → release trigger (E.3)
- cancellation / admin reject → `cancelled` → release
- abandonment / TTL → sweeper sets `abandoned` → release (E.4)
- customer retry → same order re-uses its existing reservation (E.1 idempotency guard: no double-
  reserve); a *new* order for the same cart reserves fresh and the stale one expires via TTL.
- duplicate requests / duplicate webhook → guarded by `reservation_expires_at` set-check,
  `OLD.status` distinct-guard, and `reservation_released` flag respectively.

## J. Tests required (unit + DB-logic + concurrency)
1. `reserve_order_stock` reserves exactly `qty`; `available` drops.
2. **Over-reserve rejected**: reserve `qty > available` → RAISE, `reserved` unchanged.
3. **Concurrency**: two orders race for the last unit → exactly one reserves, the other RAISES
   (simulate via two txns / `pg` advisory-serialized test, or a Vitest harness around the RPC).
4. Preorder line → not reserved, checkout still succeeds.
5. paid consume: `stock−=q, reserved−=q`; idempotent on duplicate `paid` (no double-consume).
6. release on each terminal state; idempotent (double-fire via `reservation_released`).
7. TTL sweeper flips only expired `pending` (not `pending_review`), releases hold.
8. retry same order → no double reserve.
9. Regression: existing `store-order-totals`, `hitpay-idempotency`, `notify-admins-on-sale`,
   `store-e2e-comprehensive` all still green (proves nothing GREEN moved).

## K. Migration / rollback plan
- **Forward:** one additive migration (columns + index + `reserve_order_stock` + trigger replace +
  cron job). All `add column … default`/`create or replace` — non-destructive, no backfill needed
  (`reserved` defaults 0 = correct initial state; no in-flight orders on a pre-launch store).
- **Owner-gated** to reach prod (Constitution VI): applied by the owner like every migration.
- **Rollback:** drop the cron job + release trigger, restore the original
  `orders_decrement_stock_on_paid` body, `alter table … drop column reserved / reservation_*`.
  Because consumption/reservation are additive and `stock` semantics are unchanged when `reserved=0`,
  reverting leaves the store exactly at today's verified behavior.

---

## Safety verdict
**Yes — implementable without disturbing the GREEN parts.** The design:
- **edits `hitpay.ts` not at all** (payment stays as verified);
- **does not change pricing** (`orders_recompute_totals` / `store-pricing.ts` untouched);
- touches inventory only **additively** (`reserved` column + guarded RPC + two triggers, one of
  which is an extension of the existing paid-trigger);
- is atomic + concurrency-safe by construction (guarded UPDATE = lock + check), so **over-reserve
  is impossible** (req. 6,7), and every operation is idempotent (req. 11);
- reduces to today's behavior when `reserved=0`, so rollback is clean.

**Residual note:** the wire-in uses create-then-reserve-then-maybe-cleanup (not a single tx). This
is safe (a failed reserve cannot oversell; it only leaves a pending order for milliseconds until the
compensating delete). Folding it into one `create_order_with_reservation` RPC is the tidier end
state and is recommended as a fast-follow, **not** a correctness prerequisite.

**Ready to implement on your go.** Order of work: migration (D+E) → wire-in (E.5) → tests (J) →
full unit suite + `tsc` → commit. Prod reach stays owner-gated (Publish + apply migration).
