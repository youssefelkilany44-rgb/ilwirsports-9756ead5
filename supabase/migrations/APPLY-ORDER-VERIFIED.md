# Migration apply order — VERIFIED against production

**Probed**: 2026-09-01, read-only, from the workspace using the anon
(publishable) key only. No write, no service-role key, no `psql`.

**Method**: PostgREST resolves schema questions *before* RLS, so the anon key can
prove whether an object exists even when it cannot read the rows:

| Probe result | Meaning |
|---|---|
| `PGRST200` on a `profiles:profiles(...)` embed | no foreign key is declared (under **any** name — PostgREST matches FKs, not constraint names) |
| `42703` | column does not exist |
| `42P01` / `PGRST205` | table does not exist |
| `42501` | object **does** exist; RLS denied the read |
| `200` | object exists and is readable |

Every probe below was run with a control. Where the control returned the same
code as the test, the result is reported as UNDETERMINED rather than guessed.

---

## 1. Already applied — DO NOT RUN

| File | Probe | Result |
|---|---|---|
| `20260901030000_flex_doubles_rls_and_play_format.sql` | `leagues.play_format` | HTTP 200 — applied |
| `20260901040000_flex_club_affiliation_and_league_formats.sql` | `flex_players.club_id` | 42501 — exists, RLS denies |
| `20260903010000_league_teams_club_id.sql` | `league_teams.club_id` | 42501 — exists, RLS denies |

**This resolves the M3 question in `OWNER-APPLY-RUNBOOK.md`.** That runbook said
the file's header claims the backfill already ran but the repository could not
substitute for live verification. It is now verified applied. Do not re-apply it.

## 2. UNDETERMINED — probe could not distinguish

Both are **safe to run regardless**, because each is written to be re-runnable.
Running them when already applied is a no-op.

| File | Why undetermined | Re-run safety |
|---|---|---|
| `20260901010000_league_event_substitution.sql` | `league_match_events` denies anon (42501) for the test **and** for the control `kind=eq.goal`, a value known to exist. The probe cannot see enum values. | `ALTER TYPE ... ADD VALUE IF NOT EXISTS` — safe |
| `20260901020000_concurrency_and_season_integrity.sql` | `rpc/confirm_league_match_sheet` returns `PGRST202`, but so does the control `rpc/has_role`, which certainly exists. `PGRST202` here means "no zero-argument overload", not "missing". | `CREATE OR REPLACE FUNCTION` ×2 and `DROP TRIGGER IF EXISTS` before `CREATE TRIGGER` — safe |

## 3. NOT applied — RUN THESE, in this exact order

Run one file at a time in the Supabase SQL editor. Read the result of each before
starting the next.

### Step 1 — `20260902010000_flex_club_representation_states.sql`

Creates the `flex_representation_state` enum, the
`flex_club_representation_requests` table, and adds
`flex_players.representation_status`.
**Verified absent**: table missing (`PGRST205`), column missing (`42703`).
Guarded: `CREATE TYPE` sits inside a `DO $$` duplicate-safe block; 4 × `IF NOT
EXISTS`; 2 × `DROP POLICY IF EXISTS`.
**Expect**: success, no NOTICE of concern.

### Step 2 — `20260903020000_club_rankings_profiles_fk.sql`

Declares `club_rankings.user_id → profiles.id` so the Rankings
`profiles:profiles(...)` embed can resolve.
**Verified needed**: the embed returns `PGRST200` today — no FK exists under any
name, so this cannot create a duplicate.
**Watch the NOTICE**: `club_rankings orphan user_id rows before FK: N`.
If N > 0 the migration **aborts on purpose** and changes nothing. Do not delete
the orphan rows. Stop and report N.
**Expect**: `NOTICE ... : 0`, then success.

### Step 3 — `20260903020100_club_members_profiles_fk.sql`

Declares `club_members.user_id → profiles.id` for the Crew embed.

> **The conditional in `OWNER-APPLY-RUNBOOK.md` is now resolved: APPLY this file.**
> That runbook said to apply it "ONLY when §12 proves it is absent". The §12
> diagnostic has been run: the `club_members → profiles` embed returns
> `PGRST200`, proving no FK exists. This is the T005 answer.

Same orphan guard as Step 2 — a non-zero count aborts by design.
**Expect**: `NOTICE ... : 0`, then success.

### Step 4 — `20260903020200_membership_plan_disclosures.sql`

Adds `recipient`, `refund_policy`, `cancellation_policy`, `expiry_rule` to
`club_membership_plans`, plus the `club_membership_plans_recipient_check`
constraint.
**Verified absent**: `recipient` returns `42703`.
Guarded: 4 × `ADD COLUMN IF NOT EXISTS`.
**After applying**: the product UI must render no recipient/refund/cancellation/
expiry claim while the source column is NULL. A disclosure that displays a
default instead of the authored text is a fabrication (Principle V).

### Step 5 — `20260903020300_wizard_drafts.sql`

Creates `wizard_drafts` with a unique key per `(user_id, wizard_key)`, an expiry
index, and four author-only RLS policies.
**Verified absent**: table missing.
⚠️ **Not re-runnable**: contains 4 × `CREATE POLICY`, which has no `IF NOT
EXISTS` in Postgres. If this half-fails, drop the table before retrying rather
than re-running the file.

### Step 6 — `20260903020400_playbook_completion.sql`

Creates `playbook_completion` with three self-only RLS policies.
**Verified absent**: table missing.
⚠️ **Not re-runnable**: 3 × `CREATE POLICY`, same caveat as Step 5.

### Step 7 — `20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql`

Excludes `flex_honours` from `trg_xp_to_reward_points` and `xp_events_apply_boost`
so flex honours points do not mint Reward Points or spawn XP boost companion rows.
**Guards**: Replaces existing trigger functions; safe to re-run.
**Non-retroactive**: Zero DELETE, zero debit, zero balance rewrite on historical rows.
**Expect**: Trigger functions replaced cleanly.

### Step 8 — `20260904010000_profile_no_show_security_definer_rpc.sql`

Creates `SECURITY DEFINER` STABLE functions `get_user_no_show_participant_ids(_participant_ids uuid[])`
and `get_player_no_show_count(_user_id uuid)` with fixed `search_path = public` and grants execute
to `authenticated, anon`. Resolves public profile no-show count zeroing under RLS.
**Guards**: `CREATE OR REPLACE FUNCTION`; safe to re-run.
**Expect**: Functions created and execute permissions granted.

---

## 4. After applying — verification that actually proves something

Re-run the probes. A migration is proven applied only when the probe flips:

| After step | Probe | Must change to |
|---|---|---|
| 1 | `flex_club_representation_requests?select=id&limit=0` | 200 or 42501 (not `PGRST205`) |
| 2 | `club_rankings?select=user_id,profiles:profiles(id)&limit=1` | **not** `PGRST200` |
| 3 | `club_members?select=user_id,profiles:profiles(id)&limit=1` | **not** `PGRST200` |
| 4 | `club_membership_plans?select=recipient&limit=0` | 200 or 42501 (not `42703`) |
| 5 | `wizard_drafts?select=id&limit=0` | 200 or 42501 (not `PGRST205`) |
| 6 | `playbook_completion?select=id&limit=0` | 200 or 42501 (not `PGRST205`) |
| 7 | Insert `flex_honours` event; verify 0 reward points and 0 boost companion rows minted | passed in T163 unit reconciliation |
| 8 | `rpc/get_user_no_show_participant_ids` with anon/authenticated client | returns 200 array (not `42883` / `PGRST202`) |

**A schema probe flipping is not proof the feature works.** It proves the object
exists. RLS behaviour, the two-account isolation tests, and the cross-device
checks in `OWNER-APPLY-RUNBOOK.md` still have to be run separately — a validated
constraint is not a verified application.

## 5. Regenerate types after applying

`src/integrations/supabase/types.ts` is the schema source of truth for the
TypeScript side and will be stale until regenerated. Until then, code touching
`wizard_drafts`, `playbook_completion`, the disclosure columns, or
`representation_status` will not typecheck against the real schema.

## 6. Rollback

Unchanged — see `OWNER-APPLY-RUNBOOK.md` §Rollback. Nothing here is automatic.
Steps 5 and 6 destroy saved drafts and account-backed completion respectively if
rolled back; export first.

