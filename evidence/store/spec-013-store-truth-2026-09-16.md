# Spec 013 — Store truth recovery (read-only)

Date: 2026-09-16 (probed live via ILWIR MCP admin read tools)
Method: `admin_store_overview`, `admin_select` on `products`,
`product_variants`, `orders`, `store_payment_attempts`, `memberships`.
No writes. No production SQL. No data mutated.

This file is evidence, not a plan. Every number below was read from the live
database in this session; where a claim could not be established, it says so.

## 1. Catalogue — the storefront is 4 SKUs, not 12

`admin_store_overview`:

| Metric | Value |
| --- | --- |
| products.total | 12 |
| products.live / published | 4 |
| products.draft | 0 |
| products.archived | 8 |
| feed.included | 33 (unit: feed item variants) |
| feed.skipped | 0 (unit: products) |
| orders.total | 59 |
| orders.gross_cents | 461,505 |
| offers_active | 0 |
| boosts_active | 1 |

By `product_kind` (column is TEXT, confirmed by reading values, not assumed):

| product_kind | count | published | archived |
| --- | --- | --- | --- |
| power_up | 3 | 3 | 0 |
| physical | 9 | 1 | 8 |

Published + active:
- `ascend-2x-xp-7-days` — power_up, MYR 29.00
- `momentum-2x-xp-24h` — power_up, MYR 9.00
- `relentless-3x-xp-30-days` — power_up, MYR 79.00
- `ilwir-obsidian-energy` — physical, MYR 79.00

**Correction to the working brief.** "physical products = 9" is true as a row
count but misleading as commerce: 8 of the 9 are `archived` + `is_active:false`,
including the entire apparel line (jersey, hoodie, cap, shorts, duffle, socks)
and two imported marketplace drafts with `price_cents: 0`. A shopper can buy
exactly **one physical product** and three power-ups.

Release consequence: "Store is GREEN" cannot mean "the 4 live SKUs work". Either
the apparel line is intentionally retired (then the Store acceptance list is
mostly power-up commerce), or it is unintentionally archived (then this is a
commercial P0 that no amount of code polish fixes). **Owner decision, not an
engineering choice** — recorded, not assumed.

## 2. Inventory — columns are real, but the oversell question is still open

`product_variants` actual columns (read, not inferred):
`id, product_id, sku, size, color, stock, price_cents, sort, gtin, mpn, package_id, reserved`

- There is a `reserved` counter on the variant, and the reservation clock lives
  on the order (`reservation_expires_at`, `reservation_released`,
  `stock_restored`), exactly as the Spec 013 concern assumed.
- Every sampled variant row: `reserved: 0`, `stock` 12/8, and **all of them
  belong to archived products**. `sku`, `gtin`, `mpn` are all `null` — a feed /
  merchant-identifier gap for any future physical relaunch.

The three most recent orders (2026-09-11 QA run) all resolve to the same line:

```
product_kind: physical
inventory_policy: "preorder"
preorder: true
variant_id: ffaf9f2a-bd06-4d8a-bef4-69055f96346f
```

So the only checkout path this database has actually exercised is the
**preorder** path, which by definition does not decrement finite stock.

**Therefore: inventory concurrency / oversell is `UNKNOWN`, not `GREEN`.**
The existing rows are not evidence of atomic reservation, row locking,
expiry-release or refund-restock, because no finite-stock line was ever
purchased. Proving it requires reading the owning RPC/transaction and a
sandbox concurrency test against a finite-stock variant.

Also noted: on all three orders `reservation_released: true` while
`stock_restored: false`. Consistent with preorder (nothing to restore), but the
two flags must be re-checked against a finite-stock order before either is
called correct.

## 3. Server quote — present and versioned

Orders carry a full `commerce_quote` snapshot server-side, including
`quote_hash`, `quote_version: "2026-09-06.1"`, `membership_snapshot`
(`tier`, `welcome_eligible`), per-line `base_line_cents` /
`eligible_line_cents` / `product_discount_cents`, `shipping_region`,
`payable_shipping_cents`, and empty discount arrays for this run.

`store_payment_attempts` binds the attempt to that quote via the same
`quote_hash`, with `mode: "sandbox"`, an `attempt_token`, a HitPay
`provider_ref` and a `checkout.sandbox.hit-pay.com` URL. That is the right
shape: **money truth is server-side and quote-bound**, not client-computed.

Open gap: the paid order `2e9c4f28…` has `status: "paid"` while its attempt row
still reads `state: "ready"`. The attempt state machine does not appear to
record a terminal state, so attempts cannot be used to audit completion. Not a
money bug on its own — finalization evidently happened elsewhere — but it is an
observability hole for the HitPay acceptance matrix.

**NOT DONE:** the `payments`, `payment_audit_logs`, `payment_refund_events` and
`membership_billing_*` rows have not been read yet, so webhook authority,
signature verification and idempotency remain `UNKNOWN` in this file.

## 4. Membership — overlapping active tiers on the same user

All 6 `memberships` rows read. 5 are `provider: "hitpay"` with a
`recurring_billing_id`; 1 is `provider: "manual"` and `cancelled`.

Two users hold **two simultaneously active memberships**:

| user | active tiers | periods |
| --- | --- | --- |
| `428c162c…` | `elite` + `pro` | elite to 2026-11-02, pro to 2026-10-02 |
| `c4e67932…` | `pro` + `plus` | pro to 2027-07-16, plus to 2026-10-16 |

This is an entitlement-resolution hazard: with two active rows, member pricing,
shipping perks and priority benefits depend on which row the entitlement
resolver picks. If it takes the newest row rather than the highest tier, a user
can be silently downgraded; if it sums perks, a user gets more than was paid
for.

Follow-up (source, not data): read the entitlement resolver and prove a single
deterministic effective tier, and decide whether upgrade should supersede
(cancel/replace) instead of stack. No membership row was modified.

## 5. Evidence classes

| Claim | Class |
| --- | --- |
| Catalogue counts, kinds, statuses above | `PROVEN_LIVE` |
| Variant / order / attempt / membership column shapes | `PROVEN_LIVE` |
| Server-side quote binding exists and is versioned | `PROVEN_LIVE` |
| Preorder is the only exercised checkout path | `PROVEN_LIVE` |
| Inventory atomicity / no oversell | `UNKNOWN` |
| Webhook authority, signature, idempotency | `UNKNOWN` (rows not yet read) |
| Membership lifecycle correctness | `UNKNOWN` — overlap found, resolver unread |
| `products.product_kind` is TEXT | `HISTORICAL` (owner-supplied); values confirmed live, constraint not yet read from migrations |

## 6. Owner decision required

`OWNER_ACTION_REQUIRED: confirm whether the 8 archived physical products
(apparel line + 2 imported marketplace drafts) are intentionally retired, or
should be restored to the live catalogue before release.`

Everything else in this lane continues without that answer.
