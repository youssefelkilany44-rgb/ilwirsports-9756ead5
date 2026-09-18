# FINAL OWNER CUTOVER PACKET — ILWIR SPORTS Convergence
**Single document. Re-query production before applying anything below.**

## A. Candidate SHA
`7696e6cce43007781194ff008f226abbb56a5efc`
(branch `program/ilwir-convergence-2026-09-17`, 27 commits ahead of main)

## B. origin/main SHA
`b1a0c9df5ad7e9ea135e48f9d75b19d80ea9a84f` (Lovable also at this SHA — none of the 27 commits are live)

## C. Ahead/behind
`0 behind / 27 ahead` (`git rev-list --left-right --count origin/main...HEAD`). `git diff --check` clean. Working tree clean.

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

## J. Rollback (per file)
- D1: `DROP TABLE public.attendance_qr_challenges; DROP FUNCTION public.mint_attendance_challenge(uuid); DROP FUNCTION public.consume_attendance_challenge(uuid,text,text); DROP TRIGGER trg_guard_participant_attended_at ON public.session_participants;` (self check-in reverts to prior body — keep a copy of the current def first.)
- D2: re-run the CREATE OR REPLACE body from `supabase/migrations/20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql`.
- D3: re-run can_chat_in_session broad body + original send/reactions policies (kept in git history of 20260603 file).
- D4: `ALTER TABLE public.membership_billing_events DROP COLUMN provider_time, DROP COLUMN tier;` + re-run prior 9-arg RPC body (kept in 20260614 file).
- D5: `ALTER TABLE public.club_memberships DROP COLUMN amount_cents, DROP COLUMN currency, DROP COLUMN payment_url;` (app code casts tolerate absence; HitPay rail returns error until re-applied).
- D6: re-run guard body from `supabase/migrations/20260818013401_3eb5df74-cc4f-48e7-b40a-d57e8b317a0d.sql`.
- D7: re-run the inverse visibility flip (swap the two slugs' status/is_active/catalog_visible).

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

## N. Lovable expected SHA
After merge of this branch to main: the merge commit SHA (record here at merge time). Lovable must ingest that EXACT SHA — not an earlier one.

## O. Publish procedure
1. Merge branch → main (no-ff, no force).
2. Record merge SHA in §N.
3. Apply D1–D6 with §I checks.
4. Apply D7.
5. Lovable Publish IMMEDIATELY (minimize code↔DB skew window).
6. Proceed to §P.

## P. Deployed /version.json check
`GET https://ilwirsports.app/version.json` must report the §N SHA and branch main. If it reports an orphan/stale SHA, STOP — do not proceed to browser acceptance.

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
**Release law status at packet creation:**
- SOURCE_GREEN: YES (tsc, build, 59 invariant + 1,821 domain tests, 6 migrations, diff-check clean)
- DB_GREEN: NO — requires D1–D7 apply + §I (owner gate)
- PAYMENT_GREEN: NO — requires §R sandbox E2E (owner gate: keys + webhook config)
- LIVE_GREEN: NO — requires Publish + §P–Q (owner gate)
- DEVICE_GREEN: NO — requires §S (owner gate: real device)
- FULL_RELEASE_GREEN: NO — pending above
