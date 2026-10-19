# Live status — 2026-10-19 (evening, MYT)

## Code

- `main` pushed to `3136d3d13` (fast-forward, pre-push guard OK). **Not published:** `https://ilwirsports.app/version.json`
  still reports `e9d1a328a`. Only the owner's Publish reaches the domain.

## Database — migrations applied? (LIVE_DB_PROVEN, existence only)

Method: `POST /rest/v1/rpc/<fn>` with the publishable key and each function's real argument names.
`PGRST202` = function not found = migration not applied. Any other answer (e.g. `42501`) = function exists.
Controls: `join_session` (known to exist) → `42501 permission denied` ✅; `zz_not_a_fn_123` → `PGRST202` ✅.
Every target revokes `anon`, so nothing executed.

| Migration | Probe function | Live |
|---|---|---|
| 20261017091000_admin_aggregates_journey_audit | admin_account_truth, staff_store_overview_totals | ❌ not applied |
| 20261017092000_store_safe_delete_and_audit | confirm_store_product_mutation, delete_store_product_if_unordered | ❌ not applied |
| 20261017094000_store_delete_confirm | confirm_store_product_delete | ❌ not applied |
| 20261017095000_store_variants_confirm | confirm_store_variant_set | ❌ not applied |
| 20261018100000_store_product_images_confirm | product_image_snapshot | ❌ not applied |
| 20261019100000_store_variant_packages_confirm | product_variant_package_snapshot | ❌ not applied |
| 20261019120000_claim_fcm_token | claim_fcm_token | ❌ not applied |
| 20261019130000_payer_payment_rpcs | resubmit_my_payment_receipt, request_my_refund | ❌ not applied |
| 20261017090000_has_role_admin_superset | (replaces an existing function) | ⚪ not probeable via API |
| 20261017093000_reject_worship_analytics | (trigger function) | ⚪ not probeable via API |

No agent on this PC can apply them: there is no Supabase credential, CLI or `psql` here, and repo law makes the owner the
applier. The order and procedure are in `PHASE_D_PROMPT.md` (Entry gate, step 2).

## App health (old build `e9d1a328a`)

10 probes each, cache-busted: `/` max 3.22 s · `/store` 2.05 s · `/sessions` 2.20 s · `/about` 3.85 s ·
`/leagues` 3.28 s · `/clubs` 0.68 s · `/deen` 0.72 s — all 200. Negative control `/zz-nonsense-path-404-check` → 404.

## Store data (public views, anon, read-only)

- `store_public_products`: 6 rows. `store_public_product_variants`: 35 rows.
- ⚠️ QA fixture `qa-ramadan-training-plan` is **publicly visible** in `store_public_products`
  (`qa-free-dua-card` is not). The FR-007 code filter is in the unpublished branch; the durable fix is owner data
  fix OD-2 (archive it or set `catalog_visible = false`).
