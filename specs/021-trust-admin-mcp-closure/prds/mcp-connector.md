# PRD — ILWIR SPORTS MCP connector

**Owning specs**: 005, 017, 019, 021 (store closure G1–G10) | **Status**: partial — 10 store gaps
**Code anchors**: `src/lib/mcp/index.ts` (registry), `src/lib/mcp/tools/_staff.ts` (`STORE_ROLES` line 34, `requireStaff`, `guardStaffError`), `_admin.ts` (`errorResult`, `jsonResult`, `supabaseServiceRole`), `_admin-audit.ts` (`logAdminMutation`), `_store-catalog-guard.ts`, `_store-publish-confirm.ts`

## 1. Goal

Anything a staff member can do in the admin UI they can do by talking to an AI client through the connector, with the same authority, preview/confirm safety and audit.

## 2. Users

Store manager, admin/super_admin, host (host_* tools), player (self tools), competition staff.

## 3. Contract for every mutation tool

1. `requireStaff(ctx, STORE_ROLES)` first.
2. Input zod-typed; unknown keys rejected.
3. `confirm` absent/false ⇒ preview only (before/after diff), no write.
4. `confirm: true` ⇒ re-check preconditions, call **the same authority function the admin UI calls**, write once.
5. Exactly one audit event.
6. Tool registered in `src/lib/mcp/index.ts`; registry count tests updated.

## 4. Gap closure (021)

| Gap | Capability | Tool |
|---|---|---|
| G1 | restore archived → draft | extend `store_set_product_active` mode `restore` |
| G2 | delete if never ordered | new `store_delete_product` |
| G3 | typed draft patch | harden `store_update_product_draft` |
| G4 | customer input schema | new field in typed patch |
| G5 | publish_at / early_access_until | new fields in typed patch |
| G6 | video, spin, primary media | extend `store_manage_product_media` |
| G7 | typed variants + `clear` | harden `store_set_variants` |
| G8 | signed upload | new `store_get_digital_asset_upload_url` |
| G9 | capability fields | typed patch fields |
| G10 | packages | new `store_set_packages` + authority `setPackages` |

## 5. Metrics

Parity gaps 0; 100% mutations audited; 0 non-staff writes.

## 6. Open items

D-057 MCP 401 auth issue (separate auth spec).
