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

- **T120** — PARTIAL: batch 1 records 25 unchecked task rows from specs 001–004. The remaining task rows and the checklist, owner-ledger, store-first, open-ledger, and missing-disposition sources remain unprocessed or unreconciled. Keep T120 open; no T122 work was performed. NOT DONE.

- **T122** — appending the NEW-TASK rows to `tasks.md` depends on T120. NOT DONE.
- Anything in specs 001–020 that this file does not name is still **unverified**, not closed.

### Batch 1 — open task rows 1–25 of 202 (specs 001–004)

Each row below remains open unless it is explicitly owner-gated. An unchecked task line is evidence of the recorded open source item only; no implementation, runtime, or owner completion is claimed in this batch.

| source:line | text | disposition | evidence |
|---|---|---|---|
| specs/001-connected-competition-platform/tasks.md:78 | T004 Confirm `git log --oneline -1` reports `67b6e5aa5`; if it does not, stop and tell the owner the baseline moved. | NEW-TASK | specs/001-connected-competition-platform/tasks.md:78 is unchecked; the embedded stale annotation is not independent current-state proof, so retain unresolved. |
| specs/001-connected-competition-platform/tasks.md:87 | T005 **[BLOCKING — OWNER]** Ask the owner to run the read-only foreign-key query in `specs/001-connected-competition-platform/spec.md` §12 in the Supabase SQL editor, and record the result in `research.md` under R3. This decides whether migration M1 needs one FK or two. It cannot be run from this workspace (no `psql`, no linked DB, `information_schema` is not exposed through PostgREST) | OWNER | specs/001-connected-competition-platform/tasks.md:87 is unchecked and explicitly [BLOCKING — OWNER]; no owner result claimed. |
| specs/001-connected-competition-platform/tasks.md:89 | T007 Record the owner's answers to R2 (is there a service fee on competition entries?) and R6 (which device and method measures the motion frame budget?) in `research.md`; if unanswered, mark them UNVERIFIED and proceed — neither blocks a phase | OWNER | specs/001-connected-competition-platform/tasks.md:89 is unchecked and requires owner answers; no answers claimed. |
| specs/001-connected-competition-platform/tasks.md:288 | T153 [OWNER-GATED] Run one HitPay **sandbox** end-to-end cycle: paid → receipt → refund → webhook retry (FR-033). Live credentials are never entered, invented, changed, or committed. Sandbox stays sandbox | OWNER | specs/001-connected-competition-platform/tasks.md:288 is unchecked and explicitly [OWNER-GATED]; no sandbox or live cycle claimed. |
| specs/001-connected-competition-platform/tasks.md:289 | T154 [OWNER-GATED] Send one real push through the live path and confirm quiet hours are evaluated in Kuala Lumpur local time, not UTC (FR-130) | OWNER | specs/001-connected-competition-platform/tasks.md:289 is unchecked and explicitly [OWNER-GATED]; no live push claimed. |
| specs/001-connected-competition-platform/tasks.md:379 | T165 Report the outcome of the 10 migrations still marked PENDING in `APPLY-ORDER-VERIFIED.md` (missing) per plan: owner-gated application — five were authored in this pass (`20260904020000`, `20260904030000`, `20260904030100`, `20260904030200`, `20260904030300`). Until the owner applies them, the season-close scheduler, the honours ledger and co-host authority are code without a schema | OWNER | specs/001-connected-competition-platform/tasks.md:379 is unchecked and says owner-gated application; no migration outcome claimed. |
| specs/002-club-chat/tasks.md:140 | C-05 **OWNER — apply `supabase/migrations/20260904120000_club_chat_schema.sql`.** Owner-gated. No agent may claim this, and no agent may claim club chat is live until a member has opened a room on the deployed build. | OWNER | specs/002-club-chat/tasks.md:140 is unchecked and explicitly owner-gated; no application or live behavior claimed. |
| specs/003-competition-operations/tasks.md:178 | **T003-034**: Run owner-gated sandbox payment/replay/refund and real-device quiet-hours checks; record as separate evidence (OWNER-GATED). | OWNER | specs/003-competition-operations/tasks.md:178 is unchecked and explicitly owner-gated; no checks claimed. |
| specs/003-competition-operations/tasks.md:210 | **T003-053**: MEDIUM — OWNER SQL: Apply `supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql` (71 lines) in Lovable Cloud SQL Editor. (OWNER-GATED). | OWNER | specs/003-competition-operations/tasks.md:210 is unchecked and explicitly owner-gated; no application claimed. |
| specs/004-ilwir-experience-expansion/tasks.md:86 | T001 Read `plan.md`, `data-model.md`, and `contracts/module-contracts.md` in full, then confirm the baseline by running all three gate commands and recording the vitest pass count in `specs/004-ilwir-experience-expansion/baseline.md` | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:86 is unchecked; no matching baseline or gate evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:87 | T002 [P] Create `src/lib/scoring/` and `src/lib/leagues/` directories with an `index.ts` barrel in each | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:87 is unchecked; no implementation evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:88 | T003 Confirm `.specify/feature.json` still points at `specs/001-connected-competition-platform` and **do not change it** — another agent's tooling reads it. Record the check in `specs/004-ilwir-experience-expansion/baseline.md` | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:88 is unchecked; no configuration check evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:200 | T091 [US5] Create `/teams` at `src/routes/teams.index.tsx` — search, sport and location filters | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:200 is unchecked; no route or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:201 | T092 [US5] Create `/teams/:teamId` at `src/routes/teams.$teamId.tsx` — crest, name, location, captain, manager, roster, history, statistics, upcoming and past matches | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:201 is unchecked; no route or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:202 | T093 [US5] Roster visibility follows the club roster rule: a visitor sees a count and leaders, a member sees the list | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:202 is unchecked; no visibility evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:203 | T094 [US5] **Use `trustEmpty: false`** on the roster read. An RLS-filtered empty returns {data: [], error: null} with no error, and an error-based taxonomy misreads it as "this team has no players" (`001` contract C2 row 1) | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:203 is unchecked; no source or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:204 | T095 [US5] Team creation still runs through open-season registration — season selection first, team record and registration record created together. **No orphan season-less teams** (`001` FR-118) | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:204 is unchecked; no implementation or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:205 | T096 [US5] A team may register for a later season keeping the same identity and history (E3) | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:205 is unchecked; no implementation or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:206 | T097 [P] [US5] Add all team directory and profile strings to the seven locales in `src/lib/i18n.tsx`, editing bottom-up | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:206 is unchecked; no locale evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:207 | T098 [P] [US5] Create `src/test/team-identity.test.ts` asserting identity survives season end and no orphan team can be created | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:207 is unchecked; no test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:208 | T099 [US5] Run the full verification gate | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:208 is unchecked; no gate result assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:220 | T113 [US6] Add grant and revoke UI to `src/routes/sessions_.$sessionId.settings.tsx` | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:220 is unchecked; no UI or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:234 | T121 [US7] Implement staff-only granting. **No self-verify path may exist** (E4) | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:234 is unchecked; no implementation or negative-control evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:235 | T122 [US7] **`featured` must never be read as verification.** Add a test asserting no code path treats `clubs.featured` as a verification signal | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:235 is unchecked; no code search or test evidence assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:236 | T123 [US7] Render the verified badge in canonical club section 3 **only** when the column, rules, badge and audit workflow all exist | NEW-TASK | specs/004-ilwir-experience-expansion/tasks.md:236 is unchecked; no implementation or test evidence assessed in this batch. |

## 3. Standing facts a later lane must not re-derive

- The connector `query_database` runs as `postgres` and can read `supabase_migrations.schema_migrations`.
  That is the cheapest honest proof of "is a migration applied" — cheaper and stronger than reading the file.
- A migration being tracked does **not** prove the deployed app behaves; that is Phase D.
- 0 sessions were idle in transaction at the time of the read (spec-021 note), so the lock plan was not
  stressed by this pass.
