# US4 — Strict Marketplace Export

Spec 027, Phase 6 (T027–T032). Worktree `w-ms-1028`.

Evidence class: **FIXED LOCALLY / LOCALLY TESTED**. Seller-centre acceptance is
not claimed.

## What was wrong

`src/lib/store/parcel-export.ts` before this change:

- generated a SKU from the slug + variant label when the variant had none
  (`HOME-KIT-XL-EMERALD`);
- exported a missing price as `0.00`;
- exported a missing or negative stock as `0`;
- ignored the product currency while writing a `Price (MYR)` header;
- accepted a blank image;
- reported only parcel-field gaps, one reason per row;
- the server exported the whole catalogue with no selection and fell back to
  the basic select on **any** query error.

## What changed

| File | Change |
|---|---|
| `parcel-export.ts` | Strict per-row validation: SKU, price, stock, MYR, image, parcel. Structured `reasons[]` plus one human `reason`. Real zero stock accepted. Nothing generated, defaulted or clamped. |
| `parcel-export.ts` | `scope` counts (products, physical, variant rows, digital excluded) and `templateStatus: "provisional"`. |
| `parcel-export.functions.ts` | Optional `product_ids` (uuid, max 500). Both scopes filter `status=published`, `is_active=true`, `archived_at is null`. |
| `parcel-export.functions.ts` | The parcel-column fallback runs only for a real missing-column error (`42703`, `PGRST204`, or the matching message). Any other query failure is surfaced. |
| `parcel-export.functions.ts` | Returns `scope`, `selected`, `templateStatus`; the Rejected sheet keeps non-parcel reasons alongside the schema notice. |
| `admin.store.products.tsx` | Sends the current selection; renders the selected-versus-all-active scope, the digital exclusion, the refusal count and the provisional-template line; keeps the result summary on screen. |

## Scope rules

- Non-empty selection → those ids, still limited to published, active,
  non-archived products.
- Empty selection → every published, active, non-archived product.
- Physical only: `fulfillment_type = physical` or `requires_package = true`.
- Digital/service/entitlement products never produce a row and are counted in
  `scope.digitalExcluded`.
- One row per real variant. A variantless physical product has no SKU or stock
  truth, so it is refused with `sku` and `stock` reasons.

## Rejection reasons

| Reason | Meaning |
|---|---|
| `sku` | The variant has no real SKU |
| `price` | No positive integer price on the variant or product |
| `stock` | No non-negative integer stock on the variant |
| `currency` | Product currency is not MYR |
| `image` | No primary image or positioned product image |
| `parcel` | Weight/length/width/height incomplete (names the missing fields) |

## Tests

New `src/test/027-marketplace-export.test.ts` — 15 tests:

- 11 builder tests: each missing field, real zero versus missing stock,
  negative stock, non-MYR, multi-reason reporting, complete variant rows,
  variantless refusal, digital exclusion, provisional status;
- 4 server tests: all-active filters, selected scope keeps the filters,
  non-staff refusal before any read, and a reopened workbook with the header,
  SKU, price and Rejected sheet.

Updated `src/test/store-parcel-export.test.ts` — the two generated-SKU
expectations were replaced by refusal expectations, and the Shopee/image
fixtures gained the stock their rows now require.

```bash
cd "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028" && \
NODE_OPTIONS="--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest-pinned-runner-loader.mjs" \
node ./node_modules/vitest/vitest.mjs run --workspace .tmp/vitest.unit.config.ts \
  src/test/store-parcel.test.ts \
  src/test/store-parcel-export.test.ts \
  src/test/027-marketplace-export.test.ts
```

Result: **3 files, 43 tests, 0 failed**.
TypeScript `tsc --noEmit` exits 0.

## Not proven

- **BLOCKED —** comparison with real TikTok Shop Malaysia and Shopee workbooks
  (`marketplace-templates.md`).
- **UNVERIFIED —** seller-centre acceptance of any generated file.
- **UNVERIFIED —** the rendered admin export panel at 375 px.
- **NOT DONE —** exporting a selected set against a live database; the scope
  filters are proven against a fake client only.
