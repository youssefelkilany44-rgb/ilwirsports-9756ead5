# Contract: TikTok Shop Malaysia and Shopee Export

## Endpoint and authority

Existing `exportStoreParcels` remains a staff-only POST server function guarded by `requireSupabaseAuth` and `assertStaff(..., STORE_WRITE_ROLES)`. The server reloads source catalog data; the browser never supplies export rows.

### Input

```ts
{
  format: "tiktok" | "shopee";
  product_ids?: string[]; // UUIDs; omitted/empty means all active physical products
}
```

The input remains strict. Duplicate IDs have no duplicate-row effect.

### Scope

- Non-empty `product_ids`: only those products are fetched and evaluated.
- Omitted/empty: all active, published, not-archived physical products are fetched and evaluated.
- Both scopes exclude digital/ineligible products and report the exclusion.
- Each physical product produces one candidate per real variant, or one candidate when no variants exist.
- UI copy next to the existing buttons states the active rule: selected count when selected, otherwise all active physical products.

### Result

The existing downloadable base64 XLSX response remains, with scope and truthful counts added:

```ts
{
  ok: true;
  filename: string;
  format: "tiktok" | "shopee";
  version: "tiktok.v1" | "shopee.v1";
  templateStatus: "provisional" | "verified";
  scope: { kind: "selected" | "all_active_physical"; requestedCount: number };
  rowCount: number;
  rejectedCount: number;
  rejected: Array<{
    productId: string;
    variantId: string | null;
    product: string;
    sku: string | null;
    reasons: Array<{ code: string; field?: string; message: string }>;
  }>;
  base64: string;
}
```

`templateStatus` is `provisional` until actual current seller-centre workbooks have been compared. A file may download with zero upload rows only when its rejection information and UI result make that outcome explicit; it must not look like a successful marketplace-ready upload.

## Row completeness contract

Before emitting a row, require:

| Field | Accepted source fact | Rejection behaviour |
|---|---|---|
| Product/variant SKU | Existing non-empty source SKU | Never derive from slug, title, variation, array index, or UUID |
| Price | Existing non-negative integer minor units, variant override then product where allowed | Missing/invalid values rejected; no zero default |
| Currency | `MYR` | Other/missing currency rejected; no conversion |
| Stock | Existing non-negative integer; real zero allowed | Null/missing/invalid values rejected; no zero coercion |
| Image | Existing non-empty usable image URL | Missing image rejected; no blank cell |
| Parcel | Complete positive weight and dimensions after allowed variant override | Missing/invalid values named; no zero/default parcel |
| Variation | Existing size/colour/variant facts | No invented variation label |

A rejection may contain multiple reasons so staff can fix all known gaps in one pass. Source IDs/titles may locate the rejection; a missing SKU remains `null` or a display dash only in the rejection sheet.

## Schema fallback

If parcel columns are unavailable, do not silently treat the data as complete. The existing explicit migration-unavailable rejection remains, using stable reason code `PARCEL_SCHEMA_UNAVAILABLE`. A different database/query error is a failed export, not “all products incomplete” and not an empty catalog.

## Workbook and template gate

- Keep versioned `tiktok.v1`/`shopee.v1` maps and the current Cloudflare-compatible XLSX writer.
- Reopen produced workbooks in tests and assert sheet names, exact columns/order, rows, types, escaping, and rejection contents.
- Seller-centre-ready verification additionally requires actual current TikTok Shop Malaysia and Shopee templates, with variation rows and required fields compared directly.
- Until then, UI and reports call the files provisional exports, not verified seller-centre uploads.

## Negative controls

Mixed catalog fixture must include active/inactive/draft/archived, physical/digital, selected/unselected, no-variant/multi-variant, real zero stock, missing stock/price/SKU/image/parcel, non-MYR, and variant overrides. Assert zero fabricated cells and exact scope/rejection counts. Unauthorized staff/player/guest calls perform no export read.
