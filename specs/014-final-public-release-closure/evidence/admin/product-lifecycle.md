Task: T-014-053 product lifecycle safety (delete / kind change / archive / restore / duplicate)
Evidence: SOURCE+TESTED_LOCAL
Date: 2026-09-21

SKILLS: security-review, ilwir-codebase-workflow, postgres-patterns

## Defect found

`deleteProduct` in `src/lib/admin.functions.ts` hard-deleted a product row with
no order-line check. Any admin/store_manager could delete a product that had
already been paid for, orphaning `order_items` rows and destroying the paid
contract's product reference. `upsertProduct` likewise allowed `product_kind` to
be changed freely on a product with orders.

## Fix

Pure decisions live in `src/lib/product-lifecycle.ts` (unit-testable without a
live DB); the server functions call them:

| Decision | Rule |
|---|---|
| `refuseHardDeleteIfOrdered` | order line count > 0 → refuse `has_orders`; delete only when 0 |
| `refuseKindChangeIfOrdered` | kind change with orders → refuse `kind_locked`; no change = allowed |
| `archivePatch` | `is_active=false`, `status="archived"`, `archived_at=now`, `catalog_visible=false` |
| `restorePatch` | restore is NOT publish: `status="draft"`, `catalog_visible=false`, `archived_at=null` |
| `slugForDuplicate` | never reuses the source slug; collision-safe `-copy`, `-copy-2`, … |

Server functions: `deleteProduct` (gate + audit), `archiveProduct`,
`restoreProduct`, `duplicateProduct` — all staff-gated via `assertStaff(["admin",
"store_manager"])` and audit-logged. The duplicate starts unpublished
(`is_active=false`, `status="draft"`, `catalog_visible=false`) with a new slug.

`countOrderLinesForProduct` walks `product_variants` → `order_items`, so a
product counts as ordered if any of its variants appear on an order line.

## UI

The product row gained Archive / Restore (toggle by current state), Duplicate,
and a Delete whose tooltip states it is refused for products with orders.

## Verification

- `src/test/product-lifecycle.test.ts` — 7/7 PASS (pure decisions).
- `npm run typecheck` — EXIT=0.
- Runtime DB proof of the delete/kind gates is covered by the authenticated
  denied-side probe plus the disposable-Postgres flip control already recorded
  in `evidence/admin/denied-side.md`.

## Negative control

The refusal is genuinely reachable: a product with order lines makes
`refuseHardDeleteIfOrdered` return `ok:false`, and `deleteProduct` throws before
the DELETE runs. A product with zero order lines still deletes normally.
