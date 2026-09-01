OWNER APPLY RUNBOOK — Connected Competition Platform migrations

Scope

These files are written only. Do not run supabase db push, supabase migration up,
or SQL against production from the implementation workspace. The owner applies and
verifies them in the approved Supabase environment. M3 is the pre-existing file
20260903010000_league_teams_club_id.sql and is not rewritten here.

Preflight

1. Confirm the target project and backup/rollback procedure with the owner.
2. Run the §12 foreign-key diagnostic in
   specs/001-connected-competition-platform/spec.md. If club_members.user_id
   already references profiles(id), SKIP the conditional club_members migration.
3. Confirm the current database has profiles, club_rankings, club_members, and
   club_membership_plans before applying dependent files.
4. Record the orphan counts from the M1 migration NOTICE output. A non-zero count
   aborts that migration by design; do not delete or rewrite those rows.

Exact order for the pending migrations created by this lane

1. 20260903020000_club_rankings_profiles_fk.sql
2. 20260903020100_club_members_profiles_fk.sql — ONLY when §12 proves it is absent
3. 20260903020200_membership_plan_disclosures.sql
4. 20260903020400_playbook_completion.sql
5. 20260904020000_club_join_requests_profiles_fk.sql
6. 20260904030000_honours_ledger.sql (N1)
7. 20260904030100_backfill_flex_honours.sql (N2)
8. 20260904030200_session_co_hosts.sql (N6)
9. 20260904030300_season_close_cron.sql (Prerequisites: pg_cron, pg_net, and vault secret)

Already applied by owner in production:
- 20260903020300_wizard_drafts.sql (M4) — APPLIED (LIVE)
- 20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql (M6) — APPLIED (Query succeeded)
- 20260904010000_profile_no_show_security_definer_rpc.sql (M7) — APPLIED (Query succeeded)

### 004 Season Close Cron Prerequisites & Verification

Before applying `20260904030300_season_close_cron.sql`:
1. Ensure extensions `pg_cron` and `pg_net` are active:
   `CREATE EXTENSION IF NOT EXISTS pg_cron; CREATE EXTENSION IF NOT EXISTS pg_net;`
2. Insert the shared `cron_secret` into Supabase Vault:
   `SELECT vault.create_secret('YOUR_PRODUCTION_CRON_SECRET', 'cron_secret');`
3. Ensure the hosting environment (Cloudflare / Nitro) has the matching environment variable configured:
   `CRON_SECRET=YOUR_PRODUCTION_CRON_SECRET`
4. Post-application verification:
   `SELECT jobid, schedule, command, nodename, nodeport, database, username, active, jobname FROM cron.job WHERE jobname = 'season-close-daily';`


M3 ordering note

20260903010000_league_teams_club_id.sql is an existing, owner-managed migration.
Its own header says the backfill has already run in production, but the repository
cannot substitute for the owner's live verification. If it still needs application,
apply/verify it as its own owner action before using team affiliation in the wizard;
do not infer any unclaimed team's club from its league.

After each step

M1 Rankings: query pg_constraint for a validated FK named
club_rankings_profiles_user_id_fkey, referencing public.profiles(id). Run a real
PostgREST select containing profiles:profiles(...) as the signed-in member who
reported Rankings failing. Confirm it returns rows or an honest empty result, not
PGRST200. Check the club_rankings RLS policy separately; this migration does not
change it.

M1 conditional Crew: first retain the §12 diagnostic result. After application,
query pg_constraint for club_members_profiles_user_id_fkey and run a real Crew
profiles embed as an authorized member. If the diagnostic already found a FK,
record SKIPPED rather than applying this file.

M2 disclosures: query information_schema.columns for recipient,
refund_policy, cancellation_policy, expiry_rule and pg_constraint for
club_membership_plans_recipient_check. Read an active plan as anon and an admin
plan as the intended authenticated role. Confirm the product UI renders no
recipient/refund/cancellation/expiry claim when its source is NULL.

M4 drafts: inspect wizard_drafts, wizard_drafts_user_key_unique, the expiry index,
and four author-only policies. With two test accounts, insert/read/update/delete
one draft as its author and confirm the other account gets no row. Confirm an
upsert keeps one row per (user_id, wizard_key) and an update refreshes expires_at.
Do not treat this as proof of browser-close behavior; Phase 8 must exercise resume.

M5 playbook: inspect playbook_completion and the three self-only policies. Read,
insert, and update a row as its owner; confirm another account cannot read it and
that the client cannot delete it. Complete the playbook on device A, sign in as the
same user on device B, and verify completion stays complete. This is the required
US10 evidence.

M6 rewards & boosts exclusion: verify both trigger functions (trg_xp_to_reward_points
and xp_events_apply_boost) ignore flex_honours rows. Confirm no existing rows were
deleted or debited.

M7 profile no-show RPC: call get_user_no_show_participant_ids with anon and
authenticated client. Verify honest participant id returns without RLS suppression.

Rollback (owner-gated and only with explicit approval)

- Rankings FK: drop constraint club_rankings_profiles_user_id_fkey. This restores
  the prior schema but reopens the PGRST200 Rankings embed defect. It does not
  delete ranking rows.
- Conditional Crew FK: drop constraint club_members_profiles_user_id_fkey. This
  restores the prior schema and can reopen the Crew embed defect. It does not
  delete membership rows.
- M2: drop the four disclosure columns and the named recipient check, but only
  after removing any client dependency and paid disclosure claims. Dropping these
  columns destroys authored policy text; export/backup it first. The existing
  plans_read_active_or_admin policy remains and must not be dropped by rollback.
- M4: drop trigger, function, index, and table wizard_drafts in dependency order.
  This destroys all saved drafts; export them first. Removing the table also
  removes its RLS policies.
- M5: drop trigger, function, and table playbook_completion. This destroys
  account-backed completion; do not do so without an approved data export and a
  client fallback plan. Removing the table also removes its RLS policies.
- M6: restore prior versions of trg_xp_to_reward_points and xp_events_apply_boost.
- M7: DROP FUNCTION IF EXISTS public.get_user_no_show_participant_ids(uuid[]);
  DROP FUNCTION IF EXISTS public.get_player_no_show_count(uuid);

No rollback is automatic. A failed preflight means STOP and investigate.

