# Data model — Spec 019

## Changes (all nullable / additive, forward-only)
| Table | Change | Why |
|---|---|---|
| `articles` | `+ product_id uuid null references products(id) on delete set null`; unique partial index `(product_id) where product_id is not null`; `+ metadata jsonb not null default '{}'` (only if absent; check types.ts first) | Stable product↔article link; `metadata.auto` flags generated articles |
| `membership_billing_intents`, `memberships`, `club_memberships` | `+ payment_mode text null check (payment_mode in ('sandbox','live'))`, backfill `'sandbox'` | Mode-bound HitPay calls (GAP-2/3) |
| `products.metadata` (jsonb, no DDL) | Keys: `launched_at` (iso), `seo_locked` (string[] of field names), `power_up.{multiplier,duration_hours}` | First-publish launch; owner-locked SEO fields |

## Trigger / function changes
- Power-up activation on the free-claim path: an explicit `PERFORM public.activate_xp_boosts_for_order(_order_id)` inside a `CREATE OR REPLACE` of `claim_free_product` (migration `20261009200100`), mirroring the existing `grant_product_entitlements_for_order` call. **Not** a trigger: `claim_free_product` inserts the order already `paid` (line 184) and only inserts its `order_items` at line 204, so an `AFTER INSERT` trigger on `orders` would fire before any item exists. The paid path is unchanged (`orders_activate_xp_boosts` still covers it). A guest (`_uid IS NULL`) power-up claim is refused with `POWER_UP_REQUIRES_ACCOUNT`.
- `process_scheduled_store_publishes()`: body calls `publish_product_atomic(_product_id, _actor)` per due row. The signature is unchanged.

## Product contract (code, `src/lib/store/product-contract.ts`)
| product_kind | required | free allowed | buyer journey |
|---|---|---|---|
| physical | name, ≥1 variant (price, stock), image | yes (address required at claim) | cart → HitPay or claim → fulfilment |
| digital_download | name, asset (via attach), image | yes | buy/claim → entitlement → signed download |
| external_link | name, https `external_url`, image | n/a (price display only) | PDP → link-out, no cart |
| power_up | name, `multiplier` 1.1–5, `duration_hours` 1–720 | yes | buy/claim → boost active |

`billing_model`: `free` (price 0, no compare-at) | `one_time`. `subscription` is rejected.
