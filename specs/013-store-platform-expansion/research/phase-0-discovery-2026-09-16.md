# Spec 013 Phase 0 discovery — evidence-first status

Date: 2026-09-16
Branch: `implement/spec-kit-phase-b-2026-09-16`
Scope: read-only live connector + current branch source. No production SQL, catalog mutation,
publish, provider call or storage change.

## T100 — media, variants and entitlement mechanisms

### Q2 product media — RESOLVED (existing table; do not create a duplicate)

`PROVEN_LIVE`: `admin_select product_images columns:"*" limit:1` returned a real row with:

- `id`
- `product_id`
- `url`
- `alt`
- `position`
- `version_id`

`PROVEN_SOURCE`: the initial schema migration creates `public.product_images` with product FK,
URL, alt and position, enables RLS, and defines authenticated-read/admin-write policies. Current
`store-feed.server.ts` hydrates `p.product_images`, sorts by `position`, uses image 0 as cover,
and emits up to ten additional images. `ProductDialog` calls `addProductImage`, accepts multiple
uploads, rehosts imported images, and attaches them to the draft/product.

**Decision:** extend `product_images`; do not create `product_media`. A correctly-shaped live
query for `product_media` and `product_variant_media` returned PostgREST schema-cache absence.
That proves those public relations are unavailable through the live connector; it does not prove
that no private/non-public relation exists.

Remaining Q2 gaps: current live RLS/policies and grants were not discoverable because even the
narrow `admin_list_tables(table:"product_images")` family fails at the schema-discovery boundary.
Source policy is not upgraded to live policy proof.

### Q3 variants — PARTIAL / LIVE ROW SHAPE PROVEN

`PROVEN_LIVE`: `product_variants` exists and live rows expose `id`, `product_id`, `sku`, `size`,
`color`, `stock`, `price_cents`, `sort`, `gtin`, `mpn`, `package_id`, `reserved`.
`PROVEN_SOURCE`: `store-feed.server.ts` consumes variant id/size/color/stock/price/identifiers and
package. No variant-media foreign key was observed in the live row shape or the feed reader.

**Not proven:** whether another table links variants to images. `product_variant_media` is absent
from the PostgREST schema cache, but schema discovery remains broken. Do not claim database-wide
absence.

### Q4 entitlement / boost grants — existing virtual-grant mechanism resolved; generic entitlement remains unresolved

`PROVEN_LIVE`: `xp_boosts` exists. Rows expose user, multiplier, expiry, source, order, created and
updated timestamps; one observed unexpired row has `source:"store"`. Candidate generic relations
`entitlements` and `product_entitlements` are absent from the PostgREST schema cache.

`PROVEN_SOURCE`: `get_my_store_rewards_or_boosts` reads caller-scoped `xp_boosts`; the power-up
seed states the paid-order trigger `orders_activate_xp_boosts` extends this table. Therefore any
new virtual-grant design must extend or deliberately compose with `xp_boosts`; duplicating the
power-up entitlement path is a defect.

**Not proven:** a database-wide absence of a digital-download entitlement table; source search is
degraded (`incomplete_results:true`) and live schema discovery is still OG-107.

## T101 — live storage shape of `product_kind`

**OWNER_GATED / OG-107. Do not start T103.**

Observed live values prove only `physical` and `power_up`. Narrow schema calls for `products`,
`product_variants` and `memberships` all returned `schema_read_failed`. One-row reads cannot prove
whether `product_kind` is a PG enum, text, or text plus CHECK; nor nullability/default/constraint.
No migration is authored until the owner supplies a schema dump or repairs the metadata RPC.

Exact owner evidence needed:

```sql
select data_type, udt_schema, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema='public' and table_name='products' and column_name='product_kind';

select c.conname, pg_get_constraintdef(c.oid)
from pg_constraint c
where c.conrelid='public.products'::regclass and c.contype='c';

select t.typname, e.enumlabel, e.enumsortorder
from pg_type t join pg_enum e on e.enumtypid=t.oid
where t.typname=(select udt_name from information_schema.columns
  where table_schema='public' and table_name='products' and column_name='product_kind')
order by e.enumsortorder;
```

Read-only only. Do not apply anything.

## T102 — existing admin capability inventory (PARTIAL, source-proven)

| Capability | Existing owner |
| --- | --- |
| Product list + create/edit entry | `admin.store.products.tsx` |
| Save | `upsertProduct` via `ProductDialog` / `store-product-save` |
| Active archive/unarchive toggle | existing product list, confirmation present |
| Delete | existing list; source inspection has not yet proven order-aware refusal |
| Private content draft + publish diff | `getProductDraftContent`, `upsertProductDraftContent`, `PublishDiffModal` |
| AI draft history / restore / delete | existing ProductDialog + product-draft functions |
| Product images | multiple upload/import/rehost + `addProductImage` |
| Video + poster + spin frames | existing ProductDialog + `ProductVideo` / `ProductSpinViewer` |
| Title, slug, description, price, currency, active | existing ProductDialog |
| Kind | existing ProductDialog, currently defaults to `physical`; observed live kinds physical/power_up |
| Collection/category, material, size system/type | existing ProductDialog |
| GTIN, MPN, identifier-exists | existing ProductDialog |
| Source URL/brand/provenance inputs | existing ProductDialog; importer remains the separate importer spec's boundary |
| SEO title/description/keywords | existing ProductDialog + SEO preview |
| FAQ + five-pillar content | existing ProductDialog / draft content |
| Feed diff | `admin.store.feed-diff.tsx` -> `getFeedDiff` |
| JSON-LD validation | `admin.store.jsonld-check.tsx` -> `validateProductJsonLdFn` |
| Mobile PDP check | existing iframe inspector at 320/360/375/390; not release browser proof |
| Public feed routes | thin wrappers around the single `store-feed.server.ts` builder |
| Sitemap | public `store_public_products` projection, keyed by slug |

Source finding: `store-feed.server.ts` currently does **not** branch on `product_kind`; it includes
any public product that has slug/title, image, positive-priced variant and stock/preorder state.
New non-physical kinds would therefore be emitted with physical-style availability unless T111
adds explicit handling. This is a real Phase-1 requirement, not a hypothetical.

T102 is not closed: the 79,810-byte dialog output was truncated by the remote read surface, and
every listed admin route has not yet been inspected end-to-end. Fields not observed above are
`UNKNOWN`, not `MISSING`.

## T104 — slug policy decision ready, enforcement not implemented

`PROVEN_SOURCE`: slug is editable in ProductDialog, public PDP navigation uses `/product/$slug`,
feeds use `productUrl(p.slug)`, and sitemap emits `/product/<slug>`. No redirect owner was found in
the inspected path.

**Decision:** slug becomes immutable after first publish. This is the smallest fail-closed choice:
it avoids a redirect table/migration while T101 is blocked and protects existing feed/search links.
A separate redirect design may be specified later if a measured merchant need justifies it.

**Not done:** form/server enforcement and spec clarification fold. Until both exist, this is a
recorded decision, not implemented behaviour.

## T105 — storage bucket audit

`OWNER_GATED / OG-102`. Source proves public marketing media paths are used and ProductDialog mints
upload URLs, but the connector cannot enumerate `storage.buckets` or current policies. Paid digital
assets have no approved private bucket. Required owner evidence: bucket id, `public=false`, object
policies for admin write and entitlement-checked server read, and a denial probe for anon/wrong
user. No bucket was created or widened.

## Phase 0 exit

**NOT MET.** T101 and T105 remain owner-gated; T100/T102 are partial. Therefore T103 and all
Phase-1/2 migration-dependent work remain blocked. No capability migration, gallery rewrite,
digital entitlement or free-claim rail was started on assumptions.
