Task:            T-014-051 (field-by-field product-creation matrix)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        a15fd54ea + this packet
Evidence class:  SOURCE (static, mechanical) — DEPLOYED_BROWSER half NOT DONE
Verdict:         MATRIX COMPLETE · 15 EXISTS · 2 MISSING · build set for T-014-052 known

# Two corrections to my own method, kept because they changed the answer

**1. The first patterns were wrong, not the code.** I searched for shadcn
components (`<Input>`, `<Label>`, `<Select>`, `<Switch>`). The product dialog uses
**raw `<input>`, `<select>`, `<textarea>` and `<label>`** — 21, 4, 5 and 25 of them.
Every one of those searches returned zero, which would have been recorded as a
huge MISSING set. It was a naming mismatch. This is the third time in this spec
that a zero-grep was nearly recorded as an absence.

**2. "Compare" is a false friend.** A broad `/compare/` search returns 11 hits, all
of which are the **version-snapshot side-by-side diff**
(`-product-dialog.tsx:1549` "Tick two snapshots below to compare their differences").
None of them is compare-price. A pattern hit is also only a hypothesis.

Both are why the task's own negative control says *"a grep miss is a hypothesis"* —
it cuts both ways.

# The 17 field groups in FR-241

FR-241 as written lists **17** groups. The task says "all 18 field groups". I am
recording 17 and flagging the off-by-one rather than inventing an eighteenth.

| # | FR-241 group | Verdict | Owning route / evidence | DB columns |
|---|---|---|---|---|
| 1 | title/copy | **EXISTS** | `-product-dialog.tsx` — `value={v.title}`, `value={v.description}` | `title`, `slug`, `description` |
| 2 | kind/capabilities | **EXISTS** | `-product-dialog.tsx` — product_kind select + capability block | `product_kind`, `metadata` |
| 3 | media | **EXISTS** | `StoreImageDrop` + `StoreVideoDrop`; `value={v.spin_frames_text}` | `spin_frames`, `thumb_url` |
| 4 | variants | **EXISTS** | `-product-dialog.tsx:152` + variant editor | `product_variants` (separate table) |
| 5 | size/colour/options | **EXISTS** | `value={v.size_system}`, `value={v.size_type}`, `value={v.gender}`, `value={v.age_group}` | `metadata` |
| 6 | pricing | **EXISTS** | `value={v.price_cents}` | `price_cents`, `currency` |
| 7 | **compare price** | **MISSING** | see proof below | `compare_at_price_cents` |
| 8 | **inventory/preorder/unlimited** | **MISSING** | see proof below | `preorder`, `unlock_level` |
| 9 | shipping/digital fulfilment | **PARTIAL** | see correction below | `metadata` only — no weight/dimension columns exist |
| 10 | SEO | **EXISTS** | `value={v.seo_title}`, `value={v.seo_description}`, `value={v.seo_keywords_text}`; `SeoPreviewPanel` | `product_seo_drafts` |
| 11 | structured data | **EXISTS** | `value={v.gtin}`, `value={v.mpn}`, `value={v.material}`, `value={v.product_type}`, `value={v.google_product_category}` | `metadata` |
| 12 | collections | **EXISTS** | `value={v.collection_id \|\| ""}` | `collection_id` |
| 13 | status | **EXISTS** | `-product-dialog.tsx:1544,1665` | `status`, `is_active`, `catalog_visible` |
| 14 | draft/publish | **EXISTS** | `-product-dialog.tsx:1544,1665` + `publishProductContent` | `status`, `draft_of`, `publish_at`, `drop_at`, `early_access_until` |
| 15 | preview | **EXISTS** | `admin.store.preview.product.$slug` + `SingleImportPreview` | — |
| 16 | rollback | **EXISTS** | `-product-details.tsx:581`, `-product-dialog.tsx:1544,1665` | `version_id`, `store_versions` |
| 17 | feeds | **EXISTS** | `getProductFeedDiff` imported at `-product-dialog.tsx:31`; `-product-dialog.tsx:1369` | `metadata.google_product_category` |

# Proof of the two MISSING claims

The task requires absence to be *proven by opening the file*, not asserted. Both
were searched with the BROADEST possible pattern across the entire product surface
(`src/routes/admin.store.products/`, `admin.store.products.tsx`,
`store-product-schema.ts`, `store-product-save.ts`):

**Group 7 — compare price**

    grep -rniE "compare" <whole product surface>   -> 11 hits, ALL version-diff UI
    grep -rn "compare_at_price_cents" src/         -> only ProductDetail.tsx (renders
                                                      a struck-through price),
                                                      Storefront.tsx, store-badges.ts,
                                                      store-preview.functions.ts,
                                                      store-public-catalogue.server.ts
    In the ADMIN product surface: 0 hits.

The column exists, the storefront renders it, `store-badges.ts:41` even computes a
"sale" badge from it — **and no admin control can set it.** A sale price can
currently only be set by writing the database directly.

**Group 8 — inventory/preorder/unlimited**

    grep -rniE "preorder|unlimited" <whole product surface>  -> 0 hits
    grep -rn "\bpreorder\b" src/  -> PowerUpRail.tsx, ProductDetail.tsx x5,
                                     Storefront.tsx x2, store-preview.functions.ts,
                                     store-public-catalogue.server.ts
    grep -rn "unlock_level" src/  -> Storefront.tsx:478 ("REWARD-UNLOCK LADDER —
                                     real products flagged with unlock_level")

`ProductDetail.tsx:636` branches on `product.preorder === true` to change the
purchase flow, and `Storefront.tsx:478` renders an unlock ladder keyed on
`unlock_level` — **neither can be set from the admin.** These are not dead columns:
the storefront actively depends on them and no admin path populates them.

# Group 9 correction — "EXISTS" was partly wrong

My first verdict for group 9 was EXISTS, based on `/shipping|weight|dimension/`
returning 9 hits. Opening them showed **none is a shipping field**: they are the
word "shipping" inside help text ("Digital: no shipping, excluded from stock
gating", "honesty warnings before shipping to the storefront"), plus
`probeVideoDimensions` — which is about video intrinsic size, not parcel size.

Checked directly:

    products columns matching /weight|dimension|shipping/  -> NONE

So group 9 is **PARTIAL**: digital fulfilment is genuinely covered (the product_kind
toggle plus `pu_multiplier` / `pu_duration_hours`), but there is no weight or
dimension field anywhere, and no column to hold one. This does not change the
T-014-052 build set — inventing weight/dimension columns would be new architecture
the task did not specify, and `plan.md` §4 forbids creating architecture. It is
recorded as PARTIAL so the next agent does not read "EXISTS" and assume parcels can
be weighed.

# Consequence for T-014-052 — the build set is now known and minimal

Exactly **two** field groups need building:

1. **compare price** — an input bound to `compare_at_price_cents`, with the
   `> price_cents` constraint surfaced (a compare price below the price is what
   makes a "sale" badge lie).
2. **inventory/preorder/unlimited** — a preorder toggle and an unlock-level input,
   both of which the storefront already consumes.

Everything else in FR-241 already EXISTS at the route. Building any of the other
15 would be exactly the duplication FD-7 exists to prevent.

# NOT DONE

- **`DEPLOYED_BROWSER` proof is NOT DONE.** This is static analysis of source. It
  is reproducible (re-run `scripts/admin-product-field-facts.mjs`) but it is not a
  browser observation and is not claimed as one.
- **EXISTS means "a control exists at the route"**, verified by a real `value={...}`
  binding. It does NOT mean the control is wired end-to-end to a successful save,
  and it does NOT mean the control is usable at 375px. Both need the deployed pass.
- **The 17-vs-18 discrepancy in FR-241 is unresolved.** It needs an owner read, not
  a guess — inventing an eighteenth group would be fabrication.
