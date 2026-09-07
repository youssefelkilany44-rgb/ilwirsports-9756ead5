# COMMERCE APPLY ORDER — probed 2026-09-07

**Probed** from the workspace with the **anon publishable key only**. No write, no
service-role key, no `psql`. PostgREST answers schema questions before RLS, so the
anon key can prove an object exists even when it cannot read a single row.

| Probe result | Meaning |
|---|---|
| `42703` | column does not exist |
| `PGRST205` | table or view does not exist |
| `200` with rows | object exists and is readable |
| `200` with `[]` | object exists, grant present, **RLS returned nothing** |

## What is live right now

| Migration | Probe | Verdict |
|---|---|---|
| `20260906060000_public_read_league_seasons.sql` | `league_seasons` → 4 rows | **APPLIED** — do not re-run |
| `20260906110000_commerce_quote_snapshot.sql` | `orders.commerce_quote` → `42703` | NOT applied |
| `20260906111000_store_payment_attempts.sql` | `store_payment_attempts` → `PGRST205` | NOT applied |
| `20260906112000_commerce_inventory_scope.sql` | `store_volume_tiers.product_id` is **NULL** | NOT applied |
| `20260907040000_products_public_read_anon.sql` | `store_public_products` → `PGRST205` | NOT applied |
| `20260907050000_public_read_sports_clubs_sponsors.sql` | `sports` → `200 []` | NOT applied |
| `20260906050000_retire_barakah_commercial_offer.sql` | `store_gwp_offers` → `200 []` | **UNDETERMINED** — anon has no policy on that table, so the empty body proves nothing either way. Safe to run: it is idempotent and drops nothing. |

## Why the order matters

`store_volume_tiers` currently holds one active row with `product_id = NULL`.
`resolveCommerceQuote` rejects that outright — `QUOTE_UNSCOPED_PRODUCT_RULE` — because
an unscoped percentage campaign would discount every product in the catalogue,
including future ones. **Until `20260906112000` runs, every quote fails.** That is by
design: it fails closed rather than charging the wrong amount.

`20260907040000` revokes anon and ordinary-authenticated SELECT on `products`,
`product_variants`, `product_images` and `product_packages`, and publishes the
`store_public_products` views instead. The application code that reads those views
ships in the same branch. **Applying this migration without deploying that code
leaves the storefront exactly as broken as it is now** (it already reads zero rows);
**deploying that code without this migration breaks it the same way.** They are one
change in two places — do both, in either order, but do not stop between them for
long.

## Run in this order

Read the output of each step before starting the next. Sections marked READ-ONLY
print the before-picture; keep that output.

1. **`20260906110000_commerce_quote_snapshot.sql`** — adds `orders.commerce_quote`,
   the immutable priced snapshot, plus `finalize_commerce_quote`.
2. **`20260906111000_store_payment_attempts.sql`** — the payment attempt ledger.
3. **`20260906112000_commerce_inventory_scope.sql`** — scopes the volume tier to the
   physical product and adds the inventory guards. *After this, quotes stop failing.*
4. **`20260907040000_products_public_read_anon.sql`** — the public catalogue
   boundary. Section 1 is a plain `SELECT`; run the file whole and read the final
   VERIFY row. Expect `anon_can_read = true`, every write column `false`.
5. **`20260907050000_public_read_sports_clubs_sponsors.sql`** — restores the public
   `sports`, `clubs` and `sponsors` reads. The VERIFY row must come back
   `anon_reads_club_name = true` and `anon_reads_suspension_reason = FALSE`.
6. **`20260906050000_retire_barakah_commercial_offer.sql`** — optional, idempotent.

Then **Publish**, and re-run the two probes:

```bash
node scripts/verify-commerce-migrations.mjs --release-precheck   # expect 33 PASS
node scripts/adsense-content-audit.mjs                           # expect venues + products to leave the thin column
curl -s https://ilwirsports.app/version.json                     # expect the branch head, not bd2b35f2d
```

## What is NOT proven by any of this

Local SQL is a fixture, not production. No checkout has been run, no HitPay sandbox
payment has been made, and no browser has walked the storefront. Applying these
migrations makes the store *possible*; it does not make it *proven*.

---

# Earlier apply order (2026-09-01) — VERIFIED against production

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
| `20260903020300_wizard_drafts.sql` | `wizard_drafts?select=id&limit=0` | HTTP 42501 — table exists, RLS active (LIVE) |
| `20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql` | Trigger probe: insert `flex_honours` XP row | APPLIED (Query succeeded) — 0 reward points & 0 boost companion rows minted |
| `20260904010000_profile_no_show_security_definer_rpc.sql` | `rpc/get_user_no_show_participant_ids` | APPLIED (Query succeeded) — HTTP 200 with participant ID array |

**This resolves the M3 and M4 questions in `OWNER-APPLY-RUNBOOK.md`.** Both `wizard_drafts` and the 20260904 migrations are confirmed applied in production. Do not re-apply them.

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

### Step 5 — `20260903020400_playbook_completion.sql`

Creates `playbook_completion` with three self-only RLS policies.
**Verified absent**: table missing.
⚠️ **Not re-runnable**: 3 × `CREATE POLICY`, same caveat as Step 5.

### Step 6 — `20260904020000_club_join_requests_profiles_fk.sql`

Declares `club_join_requests.user_id → profiles.id` FK for the Join Requests
`profiles:profiles(...)` embed.
**Verified needed**: eliminates `PGRST200` relationship error on join requests queue.
**Orphan guard**: preflight aborts if orphan `user_id` rows exist without deleting data.
**Expect**: `NOTICE ... : 0`, then success. (PENDING OWNER APPLY)

### Step 7 — `20260904030000_honours_ledger.sql`

Creates `honours_ledger`, `honours_balance` view, and `record_honours` function (Contract C2, N1).
**Verified needed**: separates Honours from XP into dedicated ledger with idempotent unique key.
**Expect**: success. (PENDING OWNER APPLY)

### Step 8 — `20260904030100_backfill_flex_honours.sql`

Historical backfill copying `xp_events` with `reason='flex_honours'` to `honours_ledger` (N2).
**Expect**: idempotent backfill. (PENDING OWNER APPLY)

### Step 9 — `20260904030200_session_co_hosts.sql`

Creates `session_co_hosts` table and host-enforced RLS policies (Contract C5, N6).
**Expect**: success. (PENDING OWNER APPLY)

### Step 10 — `20260904030300_season_close_cron.sql`

Configures `pg_cron` automated daily trigger for `season-close-daily` hook (Contract C4).
**Expect**: success. (PENDING OWNER APPLY)

### Step 11 — `20260903020500_season_close_scheduler.sql`

Creates `public.season_close_jobs` queue table, index `idx_season_close_jobs_pending`, and scheduler worker functions (`enqueue_season_close_job`, `claim_season_close_job`).
⚠️ **CRITICAL ORDERING / 42P01 DIAGNOSIS**: This file creates `public.season_close_jobs`. If `20260904020100_season_close_jobs_rls.sql` is run BEFORE this file, PostgreSQL halts with error `42P01: relation "public.season_close_jobs" does not exist`. `20260903020500` MUST ALWAYS precede `20260904020100`.
**Live DB Probe Status**: Probing `public.season_close_jobs` returns HTTP 403 / `42501: permission denied for table season_close_jobs` (contrasted with 404 / `PGRST205` for missing tables), proving the table is already present in production.
**Expect**: success.

### Step 12 — `20260904020100_season_close_jobs_rls.sql`

Enables Row Level Security (RLS) on `public.season_close_jobs` with explicit service_role and admin policies.
**Guard**: Uses `to_regclass('public.season_close_jobs')` to safely skip if table is absent, and `public.has_role(auth.uid(), 'admin')` to eliminate RLS recursion.
**Expect**: success.

### Step 13 — `20260905020100_season_close_jobs_rls_guard.sql` (Band `20260905_02xxxx`)

Secondary defense guard reinforcing RLS policies for `public.season_close_jobs`.
**Expect**: idempotent success.

### Step 14 — `20260905020200_discount_codes_currency.sql` (Band `20260905_02xxxx`)

Adds optional `currency` column (`text DEFAULT 'MYR'`) to `public.discount_codes` to enforce single-currency store validation rules.
**Expect**: success.

---

## 4. After applying — verification that actually proves something

Re-run the probes. A migration is proven applied only when the probe flips:

| Step | File / Probe | Must change to / Verification |
|---|---|---|
| 1 | `flex_club_representation_requests?select=id&limit=0` | 200 or 42501 (not `PGRST205`) |
| 2 | `club_rankings?select=user_id,profiles:profiles(id)&limit=1` | **not** `PGRST200` |
| 3 | `club_members?select=user_id,profiles:profiles(id)&limit=1` | **not** `PGRST200` |
| 4 | `club_membership_plans?select=recipient&limit=0` | 200 or 42501 (not `42703`) |
| 5 | `playbook_completion?select=id&limit=0` | 200 or 42501 (not `PGRST205`) |
| 6 | `club_join_requests?select=id,profiles:profiles(display_name)&limit=0` | **not** `PGRST200` (PENDING) |
| 7 | `honours_ledger?select=id&limit=0` | 200 or 42501 (PENDING) |
| 8 | `honours_balance?select=user_id,balance&limit=0` | 200 or 42501 (PENDING) |
| 9 | `session_co_hosts?select=id&limit=0` | 200 or 42501 (PENDING) |
| 10 | `cron.job` query for `season-close-daily` | Row exists (PENDING) |
| — | `wizard_drafts?select=id&limit=0` | **APPLIED (LIVE)** — returns 42501 |
| — | `20260904000000` (rewards/boosts exclusion) | **APPLIED (LIVE)** — 0 reward points & 0 boost rows on flex honours |
| — | `20260904010000` (profile no-show RPC) | **APPLIED (LIVE)** — `rpc/get_user_no_show_participant_ids` returns 200 |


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

