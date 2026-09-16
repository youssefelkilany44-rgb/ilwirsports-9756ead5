# Data Model 013 - Store Platform Expansion

All shapes below are PROPOSALS conditioned on Phase 0 discovery. Nothing here may be
turned into a migration before T101 confirms the live shape of `product_kind` and T100
resolves whether a media table already exists.

## 1. Discovered live columns on `products`

Source: `admin_select products columns:"*" limit 1` (2026-09-16), one row.
Proves these keys EXIST. Does NOT prove types, nullability, defaults, constraints,
enums, or that nothing else exists.

id, slug, title, description, price_cents, currency, club_id, is_active, created_at,
updated_at, status, publish_at, archived_at, preorder, drop_at, sort, collection_id,
version_id, draft_of, spin_frames, metadata, early_access_until, upsell_product_id,
video_url, video_poster_url, unlock_level, faq, pillars, primary_media, video_aspect,
video_width, video_height, compare_at_price_cents, product_kind, catalog_visible,
thumb_url

Observed values: `product_kind` in (physical, power_up); `status` in
(published, archived); `primary_media` in (image, video).

### 1.1 Reuse, do not re-add

compare-at price -> `compare_at_price_cents`. Pre-order -> `preorder`.
Scheduled release -> `publish_at`, `drop_at`, `early_access_until`.
Visibility -> `catalog_visible` + `status` + `is_active`.
Archive -> `archived_at`. Draft/versioning -> `draft_of`, `version_id`.
Ordering -> `sort`. Category -> `collection_id`. Rich extras -> `faq`, `pillars`.
Gating -> `unlock_level`. Cross-sell -> `upsell_product_id`.

Adding a second column for any of these is a defect.

## 2. Blocking questions (Phase 0)

| ID | Question | Why it blocks | Task |
|---|---|---|---|
| Q1 | Is `product_kind` a PG enum, plain text, or text + CHECK? | Decides whether new kinds need ALTER TYPE ADD VALUE (irreversible, not fully transactional) or a constraint change | T101 — **ANSWERED 2026-09-17: text + `CHECK (product_kind IN ('physical', 'power_up'))`, PROVEN_LIVE** (owner schema proof; see `decisions/release-scope-reduction-2026-09-16.md` §2). No kind-domain migration for launch; none may be authored to add kinds this release. |
| Q2 | Does an ordered product media table already exist? | Duplicating it is a defect; `search_code` returned incomplete_results so absence is unproven | T100 |
| Q3 | Do variants exist as rows, and do they carry media? | 33 feed items for 12 products implies a variant table exists | T100 |
| Q4 | Is there an existing entitlement/boost-grant table? | 1 active boost exists live, so power_up grants already have a mechanism to extend rather than duplicate | T100 |
| Q5 | Is slug mutable today, and is it referenced by feeds/sitemap? | Decides immutable-after-publish vs redirect table | T104 |
| Q6 | Which storage bucket holds product media, and is it public? | `store-assets` observed public for one product video; digital assets must not live in a public bucket | T105 |
| Q7 | How do feed builders switch on kind today? | New kinds must be skipped with a reason, not emitted with invented shipping | T102 |

## 3. Proposed additive shape

### 3.1 Product kinds

Target set: physical, power_up, digital_download, external_link, free_claim.

If Q1 = enum: owner migration adds the three values in a dedicated standalone step,
with a postcheck enumerating the type's labels, and a documented no-rollback note.
If Q1 = text + CHECK: replace the constraint in one forward-only step; rollback is the
prior constraint definition.

No existing row is rewritten. Default remains whatever the live default is.

### 3.2 Fulfilment capability (spec D-1/D-2)

Derived from kind unless explicitly overridden. Capability atoms:

- `requires_payment`
- `requires_shipping`
- `decrements_inventory`
- `grants_digital_asset`
- `reveals_external_destination`
- `grants_virtual_entitlement`

Default derivation table:

| kind | payment | shipping | inventory | digital | external | virtual |
|---|---|---|---|---|---|---|
| physical | yes | yes | yes | no | no | no |
| power_up | yes | no | no | no | no | yes |
| digital_download | yes | no | no | yes | no | no |
| external_link | policy | no | no | no | yes | no |
| free_claim | no | policy | policy | policy | policy | policy |

`policy` means the product must state it; the resolver must refuse to guess.

Storage proposal: one nullable JSONB override column (for example
`fulfilment_overrides`) plus a pure server-side resolver
`resolveProductCapabilities(kind, overrides)`. Existing 12 rows have NULL overrides and
resolve exactly as they behave today - this is what makes SC-108 achievable with no
backfill.

Rejected: one boolean column per atom (six migrations on a live commerce table, and the
defaults still have to be derived anyway).

### 3.3 Product media (only if Q2 = absent)

Ordered media rows keyed to product, with: position, media type (image/video),
storage path or URL, alt text, optional variant linkage, width/height for aspect
reservation, and a cover flag.

Invariants:
- exactly one cover per product
- position is unique per product and contiguous after any reorder
- alt text required for images before publish (readiness gate, not a DB constraint)

Must NOT be stored as an array inside `metadata`: ordering, alt text and variant linkage
all need to be queryable by feed and JSON-LD builders.

Backward compatibility: `thumb_url`, `video_url`, `primary_media` and `spin_frames`
remain the fallback for products with no media rows. The gallery reads media rows when
present and falls back otherwise, so the 4 live products render unchanged.

### 3.4 Digital assets

Asset rows reference a PRIVATE storage bucket path, a version, a content type, a size,
and a checksum. Replacing an asset creates a new version rather than mutating the old
one, so existing entitlements can be pointed forward deliberately (FR-133).

A public bucket is a hard fail (FR-130, OG-102).

### 3.5 Entitlements

One entitlement row per (user, product, source order/claim).

Hard rules:
- created ONLY on the durable paid transition for payment-required products (FR-131)
- created by the free-claim rail for free products (FR-152)
- unique constraint making a replayed webhook or double claim produce exactly one row
- carries download count and an optional expiry for limits/revocation (FR-133)
- never created by client code

If Q4 finds an existing grant table for power_up boosts, extend it instead.

### 3.6 Free claims

Claim rows carry an idempotency key unique per (user, product) where a per-user limit of
1 applies, plus the resolved server-side eligibility snapshot.

No payment intent, no provider call, no MYR 0 HitPay attempt (FR-150).
Inventory decrement for a finite free physical item happens in the same transaction as
the claim, or the claim fails closed.

### 3.7 External destination

Destination URL, CTA label, optional instructions, and a reveal policy
(always / after_payment / after_claim).

Validation: scheme allowlist (https only), no javascript/data URIs, length bound.
Render with `rel="noopener noreferrer"`.
No server-side redirect endpoint in v1 (plan decision 6) - it would add an
open-redirect surface for no user benefit.

## 4. Security requirements on every new table

- RLS enabled at creation, never "enable later"
- explicit policies; no blanket `using (true)` for authenticated
- entitlement and asset tables: no anon access at all
- download audit rows readable by admin only
- column grants not widened on `products`, `orders`, or order items
- service-role-only writes for anything the client must not forge

## 5. Migration discipline (OG-101)

1. Every statement forward-only and idempotent where possible.
2. Each step has a postcheck that reads the live object, not the filename.
3. Each step has a stated rollback, or an explicit no-rollback note where PG makes
   rollback impossible (enum value addition).
4. The kind-extension step is standalone and applied first.
5. No agent executes any of it. Phase A authors none of it as executable SQL.
6. A filename is never evidence of application (012 spec section 11 method note).
