# Marketplace Template Verification (T031)

Spec 027, Phase 6.

## Status: **BLOCKED**

No current TikTok Shop Malaysia or Shopee mass-upload workbook was supplied.
Template status stays `provisional` in the export result, the admin copy and
this record.

## What is provisional

| Format | Version | Header set |
|---|---|---|
| TikTok | `tiktok.v1` | Product Name, SKU, Variant, Price (MYR), Stock, Package Weight (kg), Package Length/Width/Height (cm), Description, Main Image URL |
| Shopee | `shopee.v1` | Product Name, Parent SKU, SKU, Variation, Price, Stock, Weight (kg), Package Length/Width/Height (cm), Description, Image URL |

The column names, order and required/optional flags have not been compared with
a real seller-centre file. They must not be described as seller-centre-ready.

## What to compare when the workbooks arrive

1. Header row: exact spelling, order and any required leading columns.
2. Required versus optional cells per row.
3. Category / brand / attribute columns the marketplace requires beyond this set.
4. Price and weight units and their decimal formatting.
5. Variant grouping rules (parent/child rows, variation naming).
6. Image URL rules (count, order, host allow-list).
7. Whether the marketplace rejects a file with an empty optional cell versus a
   blank column.

## How the mapping is versioned

`src/lib/store/parcel-export.ts` keeps each format as a `ColumnSpec[]` under a
version key. A verified template becomes `tiktok.v2` / `shopee.v2` next to v1;
the default switches only after the comparison above. The version string is
returned in every export, so a file can always be traced to its mapping.

## Evidence class

- **BLOCKED —** external template comparison.
- **VERIFIED —** the generated workbook is a real xlsx that reopens with the
  expected header and value cells (`027-marketplace-export.test.ts`).
- **UNVERIFIED —** seller-centre acceptance of any generated file.
