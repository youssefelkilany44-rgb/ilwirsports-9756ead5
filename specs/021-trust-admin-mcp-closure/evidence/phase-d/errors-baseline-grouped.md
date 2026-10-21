# G5 baseline — store error log grouped by route and message

Source: `admin_get_recent_store_errors(limit=100)` on 2026-10-20 (ilwirsports MCP, read-only). The tool returned **40 rows, 493 occurrences**. Raw rows: `errors-baseline.json`.

| # | Route | Source | Message (normalised) | Rows | Occurrences | Last seen | Phase D read |
|---|---|---|---|---|---|---|---|
| 1 | `/store` | realtimenotifications | Realtime subscription `TIMED_OUT` | 1 | 169 | 2026-10-19 | Still live. Investigate in D5 (realtime loss vs telemetry noise) |
| 2 | `/store` | realtimenotifications | Realtime subscription `CHANNEL_ERROR` | 2 | 251 (249 + 2) | 2026-10-18 | Still live. Same investigation |
| 3 | `/product/ilwir-obsidian-energy` | realtimenotifications | Realtime `CHANNEL_ERROR` | 1 | 3 | 2026-09-21 | Stale (not seen since 09-21) |
| 4 | `/product/qa-free-dua-card` | query-cache | `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` | 6 | 21 | 2026-10-15 | Expected code path for a zero-total free claim. Must **never** surface as an error. Last seen before the 10-15 fix; re-check in D2 (cell "Free claim") |
| 5 | `/product/momentum-2x-xp-24h` | query-cache / react-query-boundary | `QUOTE_SIGN_IN_REQUIRED` | 4 | 17 | 2026-10-11 | Anon XP power-up. Expected sign-in prompt state, not an error. Re-check in D2 |
| 6 | `/product/relentless-3x-xp-30-days` | query-cache | `QUOTE_SIGN_IN_REQUIRED` | 3 | 4 | 2026-10-08 | Same as 5 |
| 7 | `/product/ascend-2x-xp-7-days` | query-cache | `QUOTE_SIGN_IN_REQUIRED` | 1 | 1 | 2026-10-04 | Same as 5 |
| 8 | `/product/qa-training-tee-a1` | query-cache | `QUOTE_ITEMS_UNAVAILABLE` | 1 | 1 | 2026-10-06 | QA fixture (see D2c). Stock/availability path |
| 9 | `/checkout/success` | query-cache / router.defaultErrorComponent | `Order not found` (guest-order lookup) | 8 | 8 | 2026-10-08 | Forged/wrong order link reached the error boundary. Must be friendly not-found. Re-check in D2 |
| 10 | `/checkout/success` | router.defaultErrorComponent | `Cannot read properties of undefined (reading 'slice')` | 1 | 1 | 2026-10-04 | Crash, fixed per the owner brief. Re-check in D2 |
| 11 | `/checkout` | mutation | HitPay sandbox but no `HITPAY_SANDBOX_SALT`/`HITPAY_SALT` | 1 | 2 | 2026-10-08 | Config gap at that time. Verify salt present in D2b (secret; owner check, value never printed) |
| 12 | `/checkout/guest` | router + mutation | Zod email/min-length validation (raw JSON array in message) | 2 | 2 | 2026-10-02 | Old. Raw validation JSON leaks into the error text (UX defect, see FINDINGS) |
| 13 | `/admin/store/products` | mutation + router | `duplicate key … product_variants_sku_key` | 2 | 2 | 2026-10-04 | Raw DB error reached the admin. Brief: must be friendly. Check fix in D3 |
| 14 | `/admin/store/products` | mutation + router | `Can't publish product: missing_alt` | 2 | 2 | 2026-10-04 | Gate message is technical. Brief: friendly copy |
| 15 | `/admin/store/products` | mutation + router | `Can't publish product: Attach at least one stored product image…` | 2 | 2 | 2026-10-04 | Gate working; copy is acceptable |
| 16 | `/admin/store/products` | mutation | `External links must be https://` (Zod array) | 1 | 1 | 2026-10-06 | Validation, raw array text |
| 17 | `brandImageAssetForStore` | brand-image | `photon_unavailable: photon wasm fetch 404` | 1 | 5 | 2026-10-11 | Open item in §4 (photon wasm 404). Asset path not fixed |
| 18 | `/sitemap-products.xml` | sitemap-products | statement timeout `57014` | 1 | 1 | 2026-09-26 | Old. Re-check sitemap in D2 |

**Totals:** 493 occurrences in 40 rows. Realtime (rows 1–3) = 423 occurrences, 86% of the total. Quote/checkout error codes and order-lookup errors (rows 4–10) = 53 occurrences. Each has a known expected path, except the `reading 'slice'` crash (row 10) and the `Order not found` boundary hits (row 9), which are defects.

**Not new in this lane.** Phase D requires *new* client errors = 0 at the end of the lane (§2.6). Re-run this tool after the D2/D3 checks and diff against this file.

**Limit.** `limit=100` returned 40 rows. The tool does not say whether more rows exist, so this is the store-scoped error log as returned, not a proven full count.
