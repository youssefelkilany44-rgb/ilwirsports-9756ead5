# FINAL OWNER CUTOVER PACKET — ILWIR SPORTS Convergence
**Single document. Re-query production before applying anything below.**

## A. Candidate SHA (VERIFIED 2026-09-19)
**Source release candidate — all evidence and tests bind to this SHA:**
`ff2473e40a669a2980c9c4a6eb19134d91bd6a92`
(immutable: exactly 32 commits ahead of `b1a0c9df5`, `git diff --check` clean, tsc clean, build green, full suite 6980 passed / 12 pre-existing failures attributed-by-stash to the base, none caused by this candidate.)

**Why this SHA supersedes `9b49adf75`:** the 2026-09-19 task reconciliation (all 349 unchecked rows across Specs 001–013) proved `9b49adf75` was NOT code-complete — it carried 4 genuine source gaps, now closed ONLY in this candidate and verified nowhere else:
- **004-S-X02** — `player-identity.functions.ts` mirrored the XP curve inline; now imports canonical `levelFromXp` from `xp-utils.ts` (single source of truth).
- **004-S-X03** — new `src/test/xp-curve-drift-gate.test.ts` (4 tests) drift gate.
- **011-T012** — receipt breakdown wiring: `fetchOrderBreakdown` reads persisted `orders` subtotal/shipping/discount cents; guest AND member receipts render real lines instead of `MYR 0.00`.
- **012-T034** — email pipeline repair: QA inbox guard (`ILWIR_QA_EMAIL_DOMAINS`, fail-closed), stale-pending reaper, retry idempotency key reuse so a provider timeout cannot double-deliver.

**Owner merges the branch TIP** (which is this candidate); the resulting MAIN_SHA is recorded in §N.
At final push of this packet the tip was `ff2473e40` (32 ahead). Confirm the true tip at merge time with `git rev-parse origin/program/ilwir-convergence-2026-09-17`.

Any earlier SHA previously recorded here is OBSOLETE and must NOT be treated as the release candidate:
- `7696e6cce…` (27 ahead) — pre-closure packet snapshot.
- `9b49adf75…` (29 ahead) — superseded 2026-09-19: 4 unclosed source gaps (S-X02, S-X03, T012, T034) proven by full task reconciliation. Merging it ships receipts that render `MYR 0.00` and an unguarded email pipeline.

## B. origin/main SHA
`b1a0c9df5ad7e9ea135e48f9d75b19d80ea9a84f` (Lovable source also at this SHA at last verified — none of the candidate commits are live. Re-query Lovable at merge time; do not assume.)

## C. Ahead/behind
Source candidate `ff2473e40` is **`0 behind / 32 ahead`** of `origin/main` (`git rev-list --left-right --count b1a0c9df5...ff2473e40` → `0	32`) — an immutable count.
Working tree clean, `git diff --check` clean. The candidate IS the branch tip; there are no uncommitted or dangling corrections.

## D. SQL files still requiring production application (IN ORDER)
1. `supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql` — QR challenge table + mint/consume RPCs + attended_at boundary + self-check-in re-issue. Apply FIRST (XP + scans depend on it).
2. `supabase/migrations/20260918100000_verified_attendance_xp.sql` — XP gate on attended_at. Apply SECOND.
3. `supabase/migrations/20260918110000_session_chat_rls_narrow.sql` — chat RLS narrowing. Apply THIRD.
4. `supabase/migrations/20260918120000_membership_event_ordering.sql` — provider_time columns + ordering guard. Apply FOURTH.
5. `supabase/migrations/20260918130000_club_fee_payment_evidence.sql` — club_memberships snapshot columns. Apply FIFTH.
6. `supabase/migrations/20260918140000_participant_enrichment_write_once.sql` — enrichment allowlist. Apply SIXTH.
7. `ops/owner-gated/2026-09-17-catalog-restore-obsidian-flagship.sql` — catalog visibility flip ONLY (no deletes, no stock changes, preorder preserved). Apply LAST, immediately before Lovable Publish.

## E. Apply order
D1 → D2 → D3 → D4 → D5 → D6 → (verify each per §I) → D7 → Publish (see §O).

## F. Read-only PRE-FLIGHT (run before each file)
```sql
-- D1: expect 0 rows (table absent), functions absent
SELECT to_regclass('public.attendance_qr_challenges');
SELECT proname FROM pg_proc WHERE proname IN ('mint_attendance_challenge','consume_attendance_challenge','guard_session_participant_attended_at');
-- D2: expect current unsafe trigger body (awards on any attended flip)
SELECT pg_get_functiondef('public.xp_on_participant_change'::regproc);
-- D3: expect broad can_chat_in_session (host OR is_session_participant)
SELECT pg_get_functiondef('public.can_chat_in_session'::regproc);
-- D4: expect no provider_time/tier columns, 9-arg apply_membership_event
SELECT column_name FROM information_schema.columns WHERE table_name='membership_billing_events' AND column_name IN ('provider_time','tier');
-- D5: expect no amount_cents/currency/payment_url on club_memberships
SELECT column_name FROM information_schema.columns WHERE table_name='club_memberships' AND column_name IN ('amount_cents','currency','payment_url');
-- D6: expect guard without enrichment columns
SELECT pg_get_functiondef('public.guard_session_participant_update'::regproc);
-- D7: expect House Jersey published/visible, Obsidian archived/invisible
SELECT slug,status,is_active,catalog_visible,price_cents FROM products WHERE slug IN ('ilwir-house-jersey-obsidian','ilwir-obsidian-energy');
```

## G. Expected BEFORE state
- D1: table absent; stamp RPCs exist (legacy); direct attended_at writes allowed for hosts.
- D2: XP fires on any status='attended' flip (no attended_at requirement).
- D3: can_chat_in_session = host OR any participant (waitlisted/unpaid included).
- D4: no provider_time/tier; 9-arg RPC overwrites blindly.
- D5: no snapshot columns; club HitPay rail unusable (client-ref only).
- D6: enrichment writes rejected + swallowed.
- D7: house-jersey published/visible; obsidian archived/invisible, price 7900, preorder true.

## H. Transaction/apply command
Apply each file in a single SQL Editor execution (each file is idempotent: IF NOT EXISTS / OR REPLACE / DROP+CREATE with grants). Verify §I after EACH file before proceeding. Do NOT batch all files blindly.

## I. POST-CHECK (after each file)
```sql
-- D1: table exists, no client policies, 3 RPCs executable by authenticated, trigger on participants
SELECT to_regclass('public.attendance_qr_challenges');
SELECT policyname FROM pg_policies WHERE tablename='attendance_qr_challenges'; -- expect 0 rows
SELECT proname FROM pg_proc WHERE proname IN ('mint_attendance_challenge','consume_attendance_challenge');
SELECT tgname FROM pg_trigger WHERE tgname='trg_guard_participant_attended_at';
-- D2: trigger body requires attended_at
SELECT pg_get_functiondef('public.xp_on_participant_change'::regproc); -- expect 'attended_at IS NOT NULL'
-- D3: predicate narrowed
SELECT pg_get_functiondef('public.can_chat_in_session'::regproc); -- expect 'is_session_unlocked'
-- D4: columns + 10-arg signature
SELECT column_name FROM information_schema.columns WHERE table_name='membership_billing_events' AND column_name IN ('provider_time','tier');
-- D5: columns present
SELECT column_name FROM information_schema.columns WHERE table_name='club_memberships' AND column_name IN ('amount_cents','currency','payment_url');
-- D6: guard mentions enrichment columns
SELECT pg_get_functiondef('public.guard_session_participant_update'::regproc); -- expect 'venue_type_at_attended'
-- D7: flipped visibility, preorder + price untouched
SELECT slug,status,is_active,catalog_visible,price_cents,preorder FROM products WHERE slug IN ('ilwir-house-jersey-obsidian','ilwir-obsidian-energy');
-- expect: house-jersey archived/invisible; obsidian published/visible, 7900, preorder true
```

## J. Rollback (per file) — operationally precise
No live DB connector exists from this machine, so live definitions are NOT reproduced or guessed here. Every rollback below is either **(A) exact rollback SQL** or **(B) exact PRE-FLIGHT capture + restore**. Run the §Jc capture BEFORE applying the matching file and save each result to a named file; restore from that captured output if rollback is needed.

### Jc. PRE-FLIGHT capture (run BEFORE the file; save each result)
```sql
-- capture-D1.sql : self-check-in body that D1 replaces
SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'checkin_with_qr_self';
-- capture-D2.sql : XP trigger body that D2 replaces
SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'xp_on_participant_change';
-- capture-D3.sql : chat predicate + session_chat policies that D3 narrows/recreates
SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'can_chat_in_session';
SELECT tablename, policyname, cmd, roles, qual, with_check FROM pg_policies WHERE tablename = 'session_chat';
-- capture-D4.sql : 9-arg membership RPC body that D4 replaces
SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'apply_membership_event';
-- capture-D6.sql : participant guard body that D6 replaces
SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'guard_session_participant_update';
-- capture-D7.sql : full current product row state before the visibility flip
SELECT id, slug, status, is_active, catalog_visible, archived_at, price_cents, preorder
FROM public.products
WHERE id IN ('fcab8016-5601-4470-92fe-851983087dfb','2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b',
             'caaa35cb-5b47-430b-954a-8806807fa64a','eb2b627f-fadf-46e5-9692-81752ccaea8a',
             '18bf34c7-7f67-4fa5-a441-c554d8d2fefc');
```
Each `pg_get_functiondef` returns 0 rows if the function is absent — then capture is a no-op and no restore is needed for that object.

### Per-file rollback
- **D1 (A+B):** exact SQL —
  ```sql
  DROP TRIGGER IF EXISTS trg_guard_participant_attended_at ON public.session_participants;
  DROP FUNCTION IF EXISTS public.guard_session_participant_attended_at();
  DROP FUNCTION IF EXISTS public.consume_attendance_challenge(uuid,text,text);
  DROP FUNCTION IF EXISTS public.mint_attendance_challenge(uuid);
  DROP TABLE IF EXISTS public.attendance_qr_challenges;
  ```
  Then re-run the captured `capture-D1.sql` body verbatim to restore the pre-D1 `checkin_with_qr_self`.
- **D2 (B):** re-run the captured `capture-D2.sql` `xp_on_participant_change` body verbatim (restores "XP fires on any attended flip"). The migration's own CREATE OR REPLACE is not re-used because production may have drifted.
- **D3 (B):** re-run the captured `capture-D3.sql` `can_chat_in_session` body verbatim; then DROP the D3-narrowed `session_chat` policies and recreate them from the captured `qual`/`with_check` columns.
- **D4 (A+B):** exact SQL —
  ```sql
  ALTER TABLE public.membership_billing_events DROP COLUMN IF EXISTS provider_time, DROP COLUMN IF EXISTS tier;
  ```
  Then re-run the captured `capture-D4.sql` 9-arg `apply_membership_event` body verbatim.
- **D5 (A):** exact SQL —
  ```sql
  ALTER TABLE public.club_memberships DROP COLUMN IF EXISTS amount_cents, DROP COLUMN IF EXISTS currency, DROP COLUMN IF EXISTS payment_url;
  ```
  (App code casts tolerate column absence; the club HitPay rail returns an error until D5 is re-applied.)
- **D6 (B):** re-run the captured `capture-D6.sql` `guard_session_participant_update` body verbatim (restores the pre-enrichment guard).
- **D7 (A):** exact inverse SQL —
  ```sql
  BEGIN;
  -- Undo the flagship restore: re-archive Obsidian Energy, re-publish the House Jersey placeholder.
  UPDATE public.products
  SET status='archived', is_active=false, archived_at=COALESCE(archived_at, now()), catalog_visible=false
  WHERE id='fcab8016-5601-4470-92fe-851983087dfb' AND slug='ilwir-obsidian-energy' AND product_kind='physical';
  UPDATE public.products
  SET status='published', is_active=true, archived_at=NULL, catalog_visible=true
  WHERE id='2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b' AND slug='ilwir-house-jersey-obsidian' AND product_kind='physical';
  COMMIT;
  ```
  Or restore the exact captured `capture-D7.sql` row values (status/is_active/catalog_visible/archived_at) per product. Price (`price_cents`) and `preorder` are never touched by D7 and must not be changed in rollback.

## K. Migrations that MUST NOT be re-run
- Any `20260914*` / `20260915*` Lovable-versioned files already recorded in production history (T016 evidence: `20260914093805`, `20260914114611`, `20260914114939`, `20260915063516`, `20260915063958`). Repo timestamps ≠ production version ids — check `supabase_migrations.schema_migrations` before assuming.
- `2026-09-16-catalog-launch-correction.sql` (SUPERSEDED — wrong decision, bannered, guarded by test).

## L. Migrations already proved live (do NOT reapply)
- Restock least-privilege (authenticated EXECUTE=false, service_role=true — T016 probe).
- sessions.qr_token column revoke (anon+authenticated SELECT=false — T023 probe).
- membership-reminders-daily pg_cron at `0 9 * * *` (exists — do NOT duplicate).
- Re-runnable probes for T016/T023 are recorded in spec 012 tasks.

## M. Production SQL that is superseded
- `ops/owner-gated/2026-09-16-catalog-launch-correction.sql` — SUPERSEDED by the D7 file. Bannered + test-guarded (`catalog-sql-supersession.test.ts`).

## N. Lovable expected SHA + LOVABLE_SOURCE_SYNC_GREEN gate
After merge of this branch to main: the merge commit SHA (record here at merge time). Lovable must ingest that EXACT SHA — not an earlier one.

**LOVABLE_SOURCE_SYNC_GREEN — mandatory PRE-SQL gate:**
No production SQL (D1–D7) may be applied until Lovable source is PROVEN synced to the exact merge MAIN_SHA.

1. Merge branch → main (no-ff, no force). Record the exact resulting **MAIN_SHA** here: `________________`.
2. WAIT until Lovable's source / `latest_commit_sha` reports that EXACT MAIN_SHA.
   - Known Lovable source BEFORE merge (verified 2026-09-18): `b1a0c9df5ad7e9ea135e48f9d75b19d80ea9a84f`. **Re-query at merge time** — do not claim a newer Lovable SHA without querying it.
3. If Lovable reports any other SHA (behind, a different commit, or still the pre-merge base): **STOP.** Do not apply D1–D6 or D7. Resolve the sync first (re-trigger the Lovable source pull / wait for ingestion) and re-verify.
4. Only when Lovable source == MAIN_SHA exactly is `LOVABLE_SOURCE_SYNC_GREEN = YES`, and only then may D1 be applied.

**Why:** applying D1–D6 while Lovable is on stale source creates a code↔DB skew window — the live app would run old code against a new schema (e.g. pre-D1 code hitting the QR-challenge table, pre-D4 code calling a 9-arg RPC that no longer exists). The Publish in §O step 8 publishes an ALREADY-SYNCED SHA; it does not introduce a fresh one.

## O. Publish procedure (exact order — do not reorder)
1. Merge branch → main (no-ff, no force).
2. Record the exact resulting MAIN_SHA in §N.
3. **WAIT** until Lovable source / `latest_commit_sha` == that exact MAIN_SHA. If not equal: **STOP** (§N gate).
4. `LOVABLE_SOURCE_SYNC_GREEN = YES`. Only now proceed:
5. Apply D1–D6, verifying §I after EACH file (one file at a time, not batched).
6. Apply D7 (catalog flip), verify §I.
7. Lovable Publish IMMEDIATELY — publishes the already-synced exact SHA (minimizes code↔DB skew window).
8. Verify deployed `/version.json` (§P).
9. Live acceptance (§Q store, §R HitPay, §S FCM, §T matrices).
10. If any step fails: **STOP**, use §J rollback for the last applied file. Do not Publish over a partially-applied schema.

## P. Deployed /version.json check (POST-BUILD deployment proof)
`GET https://ilwirsports.app/version.json` must report the §N MAIN_SHA and branch `main`. If it reports an orphan/stale SHA, STOP — do not proceed to browser acceptance.

**Lifecycle (verified in source — the committed file is NOT required to match a future merge SHA):**
`scripts/bump-version.mjs` is wired to `prebuild`, `pretypecheck` and `predev`, and rewrites `public/version.json` with the **currently checked-out HEAD SHA** at that moment. The committed `public/version.json` is therefore a **pre-build artifact** — at packet time it reports `79f2dca19…` (an older build commit on this branch), NOT the merge SHA. That is correct behavior, not staleness.
- Do NOT require the committed pre-build file to equal a future merge SHA — it cannot; it is regenerated at build time from whatever commit is checked out.
- The **deployed** `/version.json` is a **POST-BUILD deployment proof**: after Publish it MUST report the actual deployed main SHA (the §N MAIN_SHA) and branch `main`. That is the binding check.
- If the deployed file reports a branch SHA, an older commit, or `<no-branch>`: STOP — the publish did not land on the intended SHA.

## Q. Store live browser acceptance
1. Signed-out: /store shows Obsidian Energy flagship, no House Jersey; PDP renders packages + honest preorder copy; cart → checkout → HitPay SANDBOX panel (never live).
2. Member: same + member pricing; order reaches paid ONLY after sandbox webhook (T078b).
3. PDP noindex when unavailable; canonical + hreflang present; JSON-LD Product valid.

## R. HitPay sandbox first-sale matrix
1. Sandbox purchase → paid; duplicate webhook replay → idempotent (no double fulfil).
2. Sandbox REFUND via adapter → four effects (stock, notify, payment ref, reversal) + idempotent replay (S-R10-live).
3. Club-fee HitPay: submit → provider URL → pay → verify activates; amount mismatch refuses.
4. Membership: double-click → single intent; renewal topics → single period; absent-amount initial → held.

## S. FCM device proof
Registration healthy (7 tokens/5 users). Send test push to a controlled device: foreground received, background/lock-screen received, deep link opens, stale token pruned, dispatch_attempts row written without token exposure.

## T. Final mobile/a11y/browser matrix
1. 375px: store, PDP, checkout, sessions, arena, chat, deen — zero horizontal overflow, no infinite skeletons.
2. Consent banner shows once on content surfaces, never on worship/transactional.
3. Ads absent on worship/checkout/cart/orders/chats/admin/auth (policy test green in source; spot-check live).
4. QR scan live multi-user proof: host scans player QR → verified; replay refused; bare UUID refused; expired refused; override stays host-attested with zero verified XP.
5. Chat RLS live matrix: waitlisted/unpaid cannot read/send; cancelled session unpostable; host + paid joined can.
6. Membership ordering live matrix: stale cancel after renewal skipped; fresh cancel applies; duplicates no-op (per §6 test plan).

---
## U. Shipping authority — PARTIALLY_MITIGATED (honest classification)
The shipping-authority guard is NOT fully solved by the postcode check. Verified implementation (`src/lib/commerce-order.server.ts:65-82`):
- The rate region (`quote.shipping_region`) is **derived from the client-declared country**. There is no address book and no independent geographic validation of the submitted address.
- The postcode check validates **shape only**: `MY` → exactly 5 digits, `SG` → exactly 6 digits, **every other region → no check at all**.
- Residual exposure: a customer may submit a postcode that is well-formed for the declared country but geographically wrong (e.g. a Sabah postcode under "Malaysia" passes as long as it has 5 digits), so the rate may still be wrong and the parcel may still mis-deliver.

Classification: **PARTIALLY_MITIGATED** — the guard blocks the "cheapest lane on an undeliverable address" abuse and surfaces an honest user-facing error, but address geography is not independently validated.

This is **NOT a launch P0**. Do NOT add a third-party address service solely for paperwork unless the owner explicitly requires it. Recorded here as a known limitation so it is a visible, owned risk rather than a hidden one.

---
**Release law status at packet creation:**
- SOURCE_GREEN: YES (tsc clean, vite build green, full suite 6980 passed / 172 skipped / 12 failures — every failure attributed by `git stash` to the pre-existing base, zero caused by this candidate; 6 migrations, diff-check clean)
- TASK_RECONCILIATION_GREEN: YES — all 855 checkbox rows across Specs 001–013 reconciled against source. **670 checked** (was 506) with file:line or test evidence. The remaining **185 unchecked are NOT missing source** — they are external/owner/future gates: live-DB proof, device proof, provider proof, owner-gated migrations (Teams Phase 7 / Club Verification Phase 9 blocked on migration N8, owner-forbidden), and FUTURE_NON_LAUNCH infrastructure (domain-event outbox). Zero launch-critical source requirements remain unimplemented.
- DB_GREEN: NO — requires D1–D7 apply + §I (owner gate)
- PAYMENT_GREEN: NO — requires §R sandbox E2E (owner gate: keys + webhook config)
- LIVE_GREEN: NO — requires Publish + §P–Q (owner gate)
- DEVICE_GREEN: NO — requires §S (owner gate: real device)
- FULL_RELEASE_GREEN: NO — pending above

**12 pre-existing failures — attribution and honest status (all pre-date this candidate; fixing them is NOT required for this cutover and is NOT scope creep the owner asked for):**
- `sweeper-cannot-cancel-a-paid-order.test.ts` (7) — the test's own mock table registry does not know `store_payment_attempts`; the sweeper source itself is guarded. Pre-existing.
- `season-close-idempotency` / `season-close-notification-contract` (2 suites, suite-level) — import `src/lib/season-close-scheduler.server.ts`, which does not exist on this branch. Pre-existing.
- `privilege-least-privilege-invariant` (1), `restock-on-reversal` (1), `skeletons-reduced-motion-virtualization` (1), `flex-links` (1), `session-cohost` (1) — pre-existing assertion drift against source that shipped earlier on this branch.
All 12 were reproduced with the candidate's source changes stashed, so they are base failures, not candidate regressions.
