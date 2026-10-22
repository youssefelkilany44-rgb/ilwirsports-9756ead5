# Reconciliation — spec 022 lane REC

**Method:** every row below is closed against a *read*, never against another document. Live reads were
`SELECT` only, run 2026-10-22 through the Lovable connector on project `30f83fcd-12f5-4c50-9ee3-df47d5332543`
(role `postgres`). No write was made in Phase B.

**Negative control used:** before recording any "absent", the query was re-run with a broader predicate
(`version >= '20261017'`, not an equality on one timestamp) so a naming or format mismatch could not read as
"missing".

---

## 1. T121 — the stale "not applied" rows are closed, with proof

`SELECT version, name FROM supabase_migrations.schema_migrations WHERE version >= '20261017' ORDER BY version`
returned **15 rows**:

| version | name |
|---|---|
| 20261017090000 | has_role_admin_superset |
| 20261017091000 | admin_aggregates_journey_audit |
| 20261017092000 | store_safe_delete_and_audit |
| 20261017093000 | reject_worship_analytics |
| 20261017094000 | store_delete_confirm |
| 20261017095000 | store_variants_confirm |
| 20261018100000 | store_product_images_confirm |
| 20261019100000 | store_variant_packages_confirm |
| 20261019120000 | claim_fcm_token |
| 20261019130000 | payer_payment_rpcs |
| 20261019140000 | payer_receipt_ocr_rpcs |
| 20261019150000 | host_refund_ledger_rpc |
| 20261019160000 | set_my_badge_pin |
| 20261019170000 | atomic_payment_decision_rpcs |
| 20261020090000 | fix_store_overview_status_enum |

**15 of 15. The spec-021 migration set is applied and tracked.** That is the T121 assertion, satisfied.

### Rows this contradicts (STALE, not "pending")

| Source | Line says | Reality |
|---|---|---|
| `HANDOFF.md:15` | `record_receipt_ocr_result` … "the migration was edited in place: it is not applied" | `20261019140000 payer_receipt_ocr_rpcs` **is tracked**. STALE. |
| `HANDOFF.md:41` | "DECISION AND REFUND WRITES ARE ONE TRANSACTION (20261019170000, NOT APPLIED)" | `20261019170000 atomic_payment_decision_rpcs` **is tracked**. STALE. |
| `OWNER_REQUEST_LEDGER.md:212` (N1) | "70 of 72 tasks ticked … Not pushed, not published" | The two open tasks were T065/T066 of spec 021; spec 021 Phase D closed them (commits `932255fbe`..`fcb883503` on `fix/017-launch-blockers`). The **pushed/published** half is still true: nothing is published until the owner presses Publish. So N1 is **partly closed**: the task half is done, the publish half is OWNER. |

HANDOFF.md is an append-only log, so it was **not** rewritten. This file is the correction of record: read a
"NOT APPLIED" line in HANDOFF as "not applied **at the time of that entry**".

---

## 2. What is NOT closed (do not read this file as "everything is done")

- **T120** — the 202-row inventory (specs 001–020, 140 checklist items, 27 ledger rows, 7 store-first rows,
  204 `open-ledger.json`, 368 `missing-ledger-dispositions.json`) was **not** worked. It needs batches of 25
  with a file:line or SELECT per row, and a wrong disposition is worse than an open row. NOT DONE.
- **T122** — appending the NEW-TASK rows to `tasks.md` depends on T120. NOT DONE.
- Anything in specs 001–020 that this file does not name is still **unverified**, not closed.

## 3. Standing facts a later lane must not re-derive

- The connector `query_database` runs as `postgres` and can read `supabase_migrations.schema_migrations`.
  That is the cheapest honest proof of "is a migration applied" — cheaper and stronger than reading the file.
- A migration being tracked does **not** prove the deployed app behaves; that is Phase D.
- 0 sessions were idle in transaction at the time of the read (spec-021 note), so the lock plan was not
  stressed by this pass.
