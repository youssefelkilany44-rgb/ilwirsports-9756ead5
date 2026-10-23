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

- **T120** — PARTIAL: batches 1–2 record the first 50 of 202 declared open task rows from specs 001–004. Batch 2 records 18 NEW-TASK, 3 OWNER, 4 STALE and 0 CLOSED-PROVEN rows. The remaining 152 declared task rows and five other source classes remain; checklist/store-first preliminary scans still return 113 vs 140 and 8 headings vs 7. Keep T120 open; no T122 work was performed. NOT DONE.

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

### Batch 2 — open task rows 26–50 of the declared 202 (spec 004 continued)

The current unchecked-checkbox scan returns 202 rows across the 20 `tasks.md` files in specs 001–020, matching the declared task-row total. This batch records source rows 26–50 after batch 1. It makes no implementation or runtime claims. NEW-TASK evidence is the unchecked source line; OWNER rows are explicitly owner-gated in that line. The four STALE rows carry explicit reconciliation annotations in the source, attributed by `git blame` to commit `a809e5c74`; no current code behavior is claimed. No absence claim was made, so this batch did not require a negative control.

| source:line | text | disposition | evidence |
|---|---|---|---|
| specs/004-ilwir-experience-expansion/tasks.md:238 | T125 [US7] Populate club honours only from verified ILWIR records — completed seasons, confirmed matches, tournament results, playoff qualification, awards (E5) | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:239 | T126 [US7] Manual club stories render as clearly-labelled club content, visually and structurally separate from official honours. Users cannot write official honours | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:240 | T127 [P] [US7] Create `src/test/club-honours-provenance.test.ts` asserting no user-writable path can create an official honour | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:241 | T128 [US7] Run the full verification gate | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:273 | T150 [P] Verify RTL rendering for Arabic and Urdu on every surface this feature touched, in a browser (CC-6) | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:276 | T153 Verify at 360 px: no horizontal page scroll on `/teams`, `/teams/:id`, or the club room | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:277 | T154 [OWNER-GATED] The owner applies N1–N9 per `OWNER-APPLY-RUNBOOK-004.md` and records live evidence | OWNER | Cited source explicitly says `[OWNER-GATED]`; no owner action claimed. |
| specs/004-ilwir-experience-expansion/tasks.md:278 | T155 [OWNER-GATED] After N1 and N2, the owner runs the T033 reconciliation and publishes the before/after table | OWNER | Cited source explicitly says `[OWNER-GATED]`; no owner action claimed. |
| specs/004-ilwir-experience-expansion/tasks.md:279 | T156 Confirm which commit is actually published — `main` is not live (Principle I) | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:280 | T157 Report as `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. `NOT DONE:` must not be empty | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:365 | T161 [FR-E74] Decide and implement one of: generate occurrences from `sessions.recurrence_rule`, or make the recurrence badge honestly descriptive. Do not leave a badge implying behaviour that does not exist (Principle V). Add `src/test/recurring-sessions.test.ts` | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:370 | T165 [P] Annotate the existing 104 tasks with the FR ids they satisfy so requirement coverage becomes mechanically checkable (`analyze.md` A4) | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:406 | C3 [MEDIUM] User-facing contact addresses still resolve to the unverified domain: `src/lib/legal-versions.ts:27-28` (`privacy@`, `legal@`) and `src/routes/settings.support.faq.tsx:118` (`mailto:support@`). T310 scoped itself to outbound senders, so these were out of its stated scope — but if `mail.ilwirsports.app` is dead, the privacy, legal and support contact paths are dead with it. Confirm inbound delivery before deciding | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:407 | C4 [MEDIUM] T164 is still open and its test is a string match, not a behaviour test. `src/test/honours-idempotency.test.ts` is 12 lines asserting the migration file text contains a constraint; it does not exercise a duplicate award at runtime and does not touch the carry match/result/actor metadata half of the task. The unticked box is correct — the `SUPPORT_READY` handoff claiming this task complete was not | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch; no independent behavior check was performed. |
| specs/004-ilwir-experience-expansion/tasks.md:409 | C6 [LOW] `a35f43931`'s commit message contains literal `\n` two-character sequences instead of newlines, from passing a JS string through `JSON.stringify` into `git commit -m`. Cosmetic, but it makes the log unreadable | STALE | The source line carries an explicit `RECONCILED ... STALE ... no deliverable` annotation; `git blame` attributes it to `a809e5c74`. |
| specs/004-ilwir-experience-expansion/tasks.md:452 | D09a [MEDIUM] Add cropping to the club crest and banner uploads. The uploads themselves are real now (D09), but the founder cannot frame the image: a non-square crest is object-cover cropped by the browser at render time, so the subject can end up off-centre with no way to correct it. Needs a crop step between pick and upload, plus the same treatment for member avatar face-cropping | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:453 | D09b [LOW] `club-media` uploads are written under `club-drafts/<slug>/…` and are never moved or cleaned up when a draft is abandoned or the slug changes. Decide on a retention path | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:473 | E02 [HIGH] **UNVERIFIED — the upload has never actually run.** Gates cannot exercise Supabase Storage RLS, which is precisely how E01 hid. Before D09 is called done: owner applies `20260904040000_club_media_draft_uploads.sql`, then uploads a crest through the wizard in a real signed-in browser and confirms the file lands and the preview renders. A green suite is not evidence here. (Owner-gated runtime verification.) | OWNER | Cited source requires owner-applied migration and real signed-in browser verification; no owner action claimed. |
| specs/004-ilwir-experience-expansion/tasks.md:552 | S-X09 **A1 reported "0 failures" while the Postgres idempotency suite SKIPPED.** Its edit was a defensible `timeout: 5000` on `docker info`, not a weakened constraint, so this is not the earlier regression. But a suite that skips is not a suite that passes, and the report reads as though it did. Report skips as skips. | STALE | The source line carries an explicit `RECONCILED ... STALE ... no code artefact` annotation; `git blame` attributes it to `a809e5c74`. |
| specs/004-ilwir-experience-expansion/tasks.md:752 | S-X33 [MEDIUM] Restore scroll position by content id, not pixel offset, on the three long lists a player actually scrolls: sessions, clubs and leagues. Capture on blur, restore after the query settles, and anchor to the id of the first visible card. Negative control: scroll a list, open a card, come back, and assert the same card is in view after the data has loaded, not merely at the moment of navigation. | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:753 | S-X34 [MEDIUM] Preserve the selected tab and filters too. The club detail page has tabs and the sessions page has filter chips. Returning to a screen and losing the tab you were on is the same betrayal at a smaller scale. Negative control: select the Competitions tab on a club, open a competition, go back, and assert Competitions is still selected. | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:758 | S-X35 [MEDIUM] A2 reported building the refund adapters this round. They already existed on `main`. `src/lib/refund/rail.ts`, `refund-order.ts`, `reconcile.ts` and both adapters are present in `origin/main` before the merge. A2's real new work was `admin.clubs.tsx`, `updateClubListingKind`, the deterministic `bump-version.sh` and the evidence documents, which is genuine and valuable. Describing pre-existing code as this round's output is the recurring overclaim shape. Report what the diff contains. | STALE | The source line carries an explicit `RECONCILED ... STALE ... no code artefact` annotation; `git blame` attributes it to `a809e5c74`. |
| specs/004-ilwir-experience-expansion/tasks.md:759 | S-X36 [MEDIUM] The `hitpay-terminal` seam is correct and worth keeping as the pattern. `adapters/index.ts` throws `not_implemented: hitpay-terminal is a future seam` rather than silently falling through to another rail. An unimplemented path that fails loudly is the right shape for money. Use it as the template for every future rail. | STALE | The source line carries an explicit `RECONCILED ... STALE ... pattern note` annotation; `git blame` attributes it to `a809e5c74`. |
| specs/004-ilwir-experience-expansion/tasks.md:790 | S-Y01 **CRITICAL — enable RLS on `public.season_close_jobs` and write explicit policies.** The queue is written by the scheduler and read by staff. No anon or authenticated role needs either. **Negative control:** attempt a select with the anon key and require zero rows AND an explicit denial, then attempt it as staff and require rows. A migration that only enables RLS without policies locks out the scheduler; prove both sides. | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |
| specs/004-ilwir-experience-expansion/tasks.md:792 | S-Y03 **HIGH — the other three Lovable findings.** *Server-side image validator fetches arbitrary staff-supplied URLs with no SSRF protection* (a staff-supplied URL is still attacker-influenced if a staff account is phished; block private ranges and link-local metadata endpoints). *League roster user IDs readable by anyone.* *Function search path mutable.* Each needs its own negative control. | NEW-TASK | Unchecked source line; implementation/completion not assessed in this batch. |

### Batch 2 count: 18 NEW-TASK, 3 OWNER, 4 STALE, 0 CLOSED-PROVEN (25 rows).

## 3. Standing facts a later lane must not re-derive

- The connector `query_database` runs as `postgres` and can read `supabase_migrations.schema_migrations`.
  That is the cheapest honest proof of "is a migration applied" — cheaper and stronger than reading the file.
- A migration being tracked does **not** prove the deployed app behaves; that is Phase D.
- 0 sessions were idle in transaction at the time of the read (spec-021 note), so the lock plan was not
  stressed by this pass.
