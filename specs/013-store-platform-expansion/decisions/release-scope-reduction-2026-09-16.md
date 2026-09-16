# Decision: Store release-scope reduction (2026-09-16)

Status: ACCEPTED (owner decision, closed — do not reopen)
Scope: Spec 013 (Store platform expansion)
Author of record: owner (Yusuf), transcribed by implementation model

This is an append-only decision record. It narrows the *immediate* release scope
of Spec 013. It does not delete, close, or overwrite any existing Spec 013 task;
out-of-scope items are reclassified `POST_LAUNCH`, not cancelled. No Spec 014 is
created.

## 1. Release supports only the current product kinds

The launch Store supports exactly the kinds already enforced by the live
database:

- `physical`
- `power_up`

The broader new-kind / digital-download expansion (digital-download storage
buckets, new `product_kind` values, new fulfilment types) remains valid future
work but is **POST_LAUNCH** and MUST NOT block this release.

## 2. T101 — products.product_kind — PROVEN_LIVE

Owner-provided fresh live schema proof:

```
column:      products.product_kind
type:        text
constraint:  products_product_kind_check
             CHECK (product_kind IN ('physical', 'power_up'))
```

Classification: **PROVEN_LIVE**.

Consequence: T101 is no longer blocked. Because the domain is closed to
`physical` and `power_up` by a live CHECK constraint, no capability migration is
required to *support* the launch kinds, and none may be authored to *add* kinds
for this release.

## 3. Downstream tasks reclassified for this release

- **T103** (new-kind capability migration): `POST_LAUNCH`. Not a launch blocker.
  It was previously blocked on T101; it is now intentionally deferred, not
  pending.
- **T105** (private digital-asset storage bucket + entitlement-read policy):
  `POST_LAUNCH`. Only digital-download fulfilment needs it, and that fulfilment
  type is deferred. Remains `OWNER_GATED` if/when revived.
- Digital-download buckets, new product kinds, future fulfilment types: all
  `POST_LAUNCH`.

## 4. Launch catalog (owner decision, closed)

Visible at launch:

1. House Jersey — Obsidian (the one physical launch product)
2. Momentum — 2× XP · 24 Hours (power_up)
3. Ascend — 2× XP · 7 Days (power_up)
4. Relentless — 3× XP · 30 Days (power_up)

All other legacy/imported physical products remain **ARCHIVED**. They MUST NOT be
deleted; they may be referenced by variants, orders, audit, and version history.

Known live mismatch to correct through the controlled production-data path only
(not via source, not via ad-hoc production SQL in this loop):

- `House Jersey — Obsidian` is currently ARCHIVED but should be VISIBLE.
- `ILWIR Obsidian Energy` is currently PUBLISHED but should be ARCHIVED.

This is a release-catalog correction, staged for an owner-gated controlled
production-data change. The product-scope question is closed.

## 5. Source-safe correctness landed under this decision

- Merchant shopping feeds (Google/Meta/TikTok) now exclude non-shippable
  `power_up` products. See `src/lib/store-feed-kind.ts` +
  `src/test/store-feed-kind.test.ts`, wired into `loadFeedItems`
  (`src/lib/store-feed.server.ts`). Rationale: a `power_up` is an account-bound
  digital XP boost with no shipping/condition/size/GTIN and is invalid in a
  physical shopping feed. `physical` remains eligible; legacy null kind stays
  eligible; `power_up` is always excluded.

## 6. Evidence discipline (unchanged)

Source proof is not CI-green and not live-green. This record upgrades T101 to
PROVEN_LIVE solely on the owner-supplied live schema proof; it does not upgrade
any feed/catalogue code to CI_GREEN. CI remains `OWNER_GATED /
NO_RUNNER_ALLOCATED` until a runner is allocated.
