# OWNER APPLY ORDER — CANONICAL

**Status: 2026-09-07. This file is the single source of truth for applying the
commerce release to production.** If another document disagrees with it, this one
wins. Everything below the horizontal rule near the end is preserved history, kept
for its probe method — not an instruction list.

---

## 0. READ THIS FIRST — the 42501 that stopped the last attempt

An owner-apply attempt in the Lovable / Supabase SQL Editor failed with:

```
42501: permission denied to set parameter "request.jwt.claim.role"
```

**Found.** Exactly one statement, in exactly one file:

| Where | What |
|---|---|
| `20260906112000_commerce_inventory_scope.sql`, at `release_expired_reservations()` | `SET "request.jwt.claim.role" = 'service_role'` as a **function-level clause** |

That clause is DDL. PostgreSQL checks the privilege at `CREATE FUNCTION` time, and
the SQL Editor's role does not hold it, so **the single clause aborted the entire
migration** — nothing in that file was applied.

**It was not a stray test line.** It was load-bearing.
`20260821140000_stock_reservation.sql` schedules `release_expired_reservations()`
on `pg_cron` every five minutes; pg_cron runs it as `postgres` with no JWT, so
`auth.role()` is `NULL`, and once `20260906110000` lands, `guard_commerce_quote`
rejects any sweep that touches a quoted order. Without the claim the sweeper
breaks; with the clause the migration cannot be applied. Both halves had to hold.

**UNVERIFIED —** whether that cron entry is actually live in production has not
been probed (`cron.job` is not readable with the anon key). If it is not scheduled,
the sweeper is dormant and this is a latent bug rather than an active one — but the
42501 blocked the migration either way.

**Fixed** by raising the claim *inside the function body* and restoring it on both
the success and the exception path:

```sql
DECLARE _caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  UPDATE public.orders SET status='abandoned' WHERE ...;
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
  RAISE;
END
```

`set_config()` at run time is the same privilege every PostgREST request already
exercises; only the DDL form is refused. The order-quote guard is **not** relaxed —
the sweeper still has to hold `service_role` to move a quoted order, and it gives
the claim back before it returns.

**UNVERIFIED —** the run-time form has not been executed against production. The
pre-flight in §2 checks it in one read-only statement before you apply anything.

### The line this draws

Production owner-apply SQL now carries **migration DDL/DML/functions/grants/policies
only**. RLS impersonation — `SET`/`set_config` of `request.jwt.*`, `SET ROLE`,
`SET SESSION AUTHORIZATION` — lives in the local harness
(`scripts/verify-commerce-migrations.mjs`), which is where it was always meant to be.

A gate keeps it that way:

```bash
node scripts/verify-owner-apply-sql.mjs
```

It scans **all 513** migrations for statements the Editor role would refuse
(DDL `SET request.jwt.*`, `ALTER SYSTEM`, `SET SESSION AUTHORIZATION`,
`session_replication_role`, `GRANT SET` / `ON PARAMETER`, `ALTER ROLE … SET`,
`COPY … FROM PROGRAM`) with comments stripped, and it proves itself on a known-bad
and a known-good fixture before it judges a real file. Current result: **PASS, 0
offences.** Mutation-tested — re-inserting the original clause turns it red.

---

## 1. Migrations that are ALREADY APPLIED — do not re-run

| File | How that was established |
|---|---|
| `20260906060000_public_read_league_seasons.sql` | anon probe: `league_seasons` returns 4 rows |
| everything dated `20260904` and earlier | see the preserved 2026-09-01 section below |

`20260906050000_retire_barakah_commercial_offer.sql` is **UNDETERMINED** — anon has
no policy on `store_gwp_offers`, so its empty body proves nothing either way. It is
idempotent and drops nothing, so it is safe to run regardless. It is optional, and
it goes last.

Probe legend used throughout:

| Result | Meaning |
|---|---|
| `42703` | column does not exist |
| `PGRST205` | table or view does not exist |
| `200` with rows | object exists and is readable |
| `200` with `[]` | object exists, grant present, **RLS returned nothing** |

---

## 2. PRE-FLIGHT — one read-only statement, before anything else

Paste this alone. It executes no DDL and changes nothing: `set_config(..., true)` is
transaction-local and discarded at the end of the statement.

```sql
SELECT set_config('request.jwt.claim.role', 'service_role', true) AS claim_can_be_set;
```

- **Expect:** one row, `claim_can_be_set = service_role`.
- **If it returns `42501` instead:** stop. The run-time form is refused too, the
  expiry sweeper cannot be made to work this way, and step 3 must not be applied.
  Report the exact error — that is a genuinely new fact about the database, and it
  changes the design rather than the paperwork.

---

## 3. RUN IN THIS ORDER

Run one file at a time, whole, exactly as it is on disk. Read each result before
starting the next.

| # | Exact file to execute | Expected success result |
|---|---|---|
| 1 | `supabase/migrations/20260906110000_commerce_quote_snapshot.sql` | `Success. No rows returned.` |
| 2 | `supabase/migrations/20260906111000_store_payment_attempts.sql` | `Success. No rows returned.` |
| 3 | `supabase/migrations/20260906112000_commerce_inventory_scope.sql` | `Success. No rows returned.` |
| 4 | `supabase/migrations/20260907040000_products_public_read_anon.sql` | **one row** — see below |
| 5 | `supabase/migrations/20260907050000_public_read_sports_clubs_sponsors.sql` | **one row** — see below |
| 6 | `supabase/migrations/20260906050000_retire_barakah_commercial_offer.sql` | **one row**, optional |
| 7 | `supabase/migrations/20260912090000_admin_public_schema_metadata.sql` | `Success. No rows returned.` |
| 8 | `supabase/migrations/20260912120000_orders_paid_at.sql` | `Success. No rows returned.` |
| 9 | `supabase/migrations/20260914040000_restock_rpc_least_privilege.sql` | `Success. No rows returned.` |
| 10 | `supabase/migrations/20260914050000_public_variant_available.sql` | `Success. No rows returned.` |
| 11 | `supabase/migrations/20260914060000_anon_rpc_least_privilege.sql` | `Success. No rows returned.` |
| 12 | `supabase/migrations/20260914070000_membership_tier_owner_guard.sql` | `Success. No rows returned.` |

**Steps 7–12 were added 2026-09-14.** They were missing from this runbook, which
meant an operator following it exactly would never apply the security fix in
step 9. See "Why steps 7–12 exist" below.

**Step 4 must return exactly:**

| anon_reads_catalogue | anon_reads_prices | anon_reads_private_table | customer_reads_private_table | anon_can_write_catalogue |
|---|---|---|---|---|
| `true` | `true` | **`false`** | **`false`** | **`false`** |

**Step 5 must return exactly:**

| anon_reads_sports | anon_reads_sponsors | anon_reads_club_name | anon_reads_suspension_reason | anon_can_write_clubs |
|---|---|---|---|---|
| `true` | `true` | `true` | **`false`** | **`false`** |

**Step 6 must return:** `no_active_barakah_offer = true`, `reactivation_is_blocked = true`.

Any `false` where the table says `true`, or any `true` where it says `false`, means
**stop and report** — do not continue to the next file.

### Why steps 7–10 exist (added 2026-09-14)

- **Step 7** creates `admin_list_public_schema_metadata(text[], boolean)`. It is
  currently **absent** from production (probe → `404`), and
  `src/lib/mcp/tools/admin-list-tables.ts:112` calls it. The MCP "admin list
  tables" tool is therefore broken in production today. This is a functional
  outage, not bookkeeping.
- **Step 8** adds `orders.paid_at`, which is currently **missing**
  (probe → `400 column does not exist`).
- **Step 9 is a SECURITY FIX — do not skip it.** `public.restock_order_items(uuid)`
  is `SECURITY DEFINER` (so it bypasses RLS), was granted `EXECUTE` to
  `authenticated`, and its body has **no ownership check and no role check** —
  only `ORDER_NOT_FOUND` and an idempotency latch. Any logged-in member can POST
  `/rest/v1/rpc/restock_order_items` with an arbitrary order id and inflate
  sellable stock for every non-preorder line on that order. The application never
  needed the grant: both call sites (`src/lib/admin.functions.ts:2227` and
  `:3041`) go through `supabaseAdmin`, i.e. the service role. This migration is a
  `REVOKE` only — it touches no data and rolls back with a single re-grant.
  Expected postcheck: the RPC must still return `401` to an anon probe (i.e. it
  still exists), while `authenticated` can no longer execute it.
- **Step 10** appends `available = greatest(stock - reserved, 0)` to the public
  variant view. Until it runs, the storefront advertises units already reserved
  by other shoppers' pending orders, and the reservation guard then refuses the
  add. **This step is safe to apply in either order relative to the application
  deploy:** `src/lib/store-public-catalogue.server.ts` requests the column and
  falls back to `stock` if PostgREST rejects it with `42703`, so the app is
  correct before and after. (Probe confirms `available` is currently absent, so
  the fallback path is the one live right now.)
- **Step 11** revokes `anon` (and `authenticated` where unused) from three RPCs
  that an anon key can currently call in production — **confirmed live**:
  `store_recent_aov_cents` → 200, `store_suggested_gwp_threshold_cents` → 200,
  `get_active_membership_tier` → 200. The first two expose the shop's average
  order value and a derived spend threshold to anyone; the third lets an
  anonymous visitor read **any** user's paid tier by passing their uuid.
  Expected postcheck: all three must return **401**, not 200. `authenticated`
  is retained on `get_active_membership_tier` only, because the app calls it with
  the caller's own token.
- **Step 12** closes the gap step 11 deliberately left open: with `authenticated`
  retained, a signed-in member could still pass **another** user's id to
  `get_active_membership_tier` and read their tier. Step 12 adds a
  null-safe ownership guard (`_user_id is distinct from auth.uid()`) so a caller
  may resolve only their own tier, while `service_role` keeps unrestricted
  access. All five call sites pass the caller's own id, so nothing legitimate
  breaks. Expected postcheck: as a signed-in user A, calling with B's uuid raises
  `NOT_MEMBERSHIP_OWNER`; calling with A's own uuid returns A's tier unchanged.
- **Not in this list, on purpose:** `20260904030600_team_identity_and_registrations.sql`
  — **DO NOT APPLY.** The tables it creates are absent from production and have no
  application callers; it enables RLS while creating only `FOR SELECT` policies, so
  it would add tables nothing could write to. `20260912100000_public_catalogue_boundary_reconcile.sql`
  is **partially applied** (the four `store_public_*` views are live; the
  `store_public_product_metadata` function is not). Do **not** simply replay it —
  it begins with `drop view if exists`, which would drop the live views' grants
  mid-flight. Reconcile it deliberately, function-only, and probe between steps.

### Why this order, and why nothing may be skipped

- `store_volume_tiers` holds one active row with `product_id = NULL`.
  `resolveCommerceQuote` rejects that outright (`QUOTE_UNSCOPED_PRODUCT_RULE`),
  because an unscoped percentage campaign would discount every product in the
  catalogue, including future ones. **Until step 3 runs, every quote fails.** That is
  deliberate: it fails closed rather than charging the wrong amount.
- Step 3 also carries the sweeper fix. **Applying step 1 without step 3 leaves the
  scheduled expiry sweep failing on quoted orders** — inside a cron job, where the
  failure is silent. That is why those two are not independent.
- Step 4 revokes anon and ordinary-authenticated `SELECT` on `products`,
  `product_variants`, `product_images` and `product_packages`, and publishes the
  `store_public_*` views instead. The application code that reads those views ships
  in the same branch. Applying it without deploying that code leaves the storefront
  exactly as broken as it is now (it already reads zero rows); deploying that code
  without this migration breaks it the same way. **One change in two places** — do
  both, in either order, but do not stop between them for long.

---

## 4. POST-APPLY — read-only probes

Nothing here writes. Run these from the workspace; they use the anon publishable key.

```bash
node scripts/verify-owner-apply-sql.mjs
```
```bash
node scripts/verify-commerce-migrations.mjs --release-precheck
```
```bash
node scripts/verify-public-read-repair.mjs
```

Expect `PASS, 0 offences` · `PASS 33` · `PASS 10`.

Against the live database, one statement in the SQL Editor:

```sql
SELECT
  (SELECT count(*) FROM public.store_public_products)             AS catalogue_rows,
  (SELECT count(*) FROM public.store_volume_tiers
     WHERE active AND product_id IS NULL)                         AS unscoped_campaigns,
  has_table_privilege('anon','public.products','SELECT')          AS anon_reads_private_table;
```

Expect `catalogue_rows > 0`, `unscoped_campaigns = 0`, `anon_reads_private_table = false`.

Then, after **Publish** — a push to the branch is not a deploy:

```bash
curl -s https://ilwirsports.app/version.json
```
```bash
node scripts/adsense-content-audit.mjs
```

Expect the branch head rather than `bd2b35f2d`, and products plus venues leaving the
thin-content column.

And in the app: open `/admin/store`. The **"What a logged-out visitor sees"** card
runs those same three checks against production with the publishable key and answers
in one line.

---

## 5. ROLLBACK / RECOVERY

Every file is wrapped in `BEGIN … COMMIT`, so **a failed step leaves no partial
state.** That is exactly what happened with the 42501, and it is why nothing needs
undoing from that attempt.

| Step | If it succeeded and must be undone |
|---|---|
| 1 | `DROP TRIGGER zz_commerce_quote_guard ON public.orders;` and `DROP TRIGGER guard_quoted_order_items ON public.order_items;`. **Leave `orders.commerce_quote` in place** — dropping a column that already holds snapshots destroys the priced record of real orders. |
| 2 | `DROP TRIGGER commerce_payment_owner_guard ON public.payments;`. Keep `store_payment_attempts`: it is append-only evidence. |
| 3 | `UPDATE public.store_volume_tiers SET product_id = NULL WHERE id='0ee06728-5346-4e68-b58a-1276d84ab779';` then re-run `20260821140000_stock_reservation.sql`, which restores the previous `release_expired_reservations()`. |
| 4 | `GRANT SELECT ON public.products, public.product_variants, public.product_images, public.product_packages TO anon, authenticated;` then `DROP VIEW public.store_public_products …` and its three siblings. This restores **today's** state — a storefront that returns 200 with no rows — not a working one. |
| 5 | `DROP POLICY "clubs public read when listed" ON public.clubs;` and the matching `sports` and `sponsors` policies. |
| 6 | `ALTER TABLE public.store_gwp_offers DROP CONSTRAINT store_gwp_offers_no_active_barakah;` |

**Recovery, not rollback, is the likelier need.** If a step fails part-way through
the sequence, the safe position is to stop where you are: steps 1–3 are additive and
inert until code that calls them is deployed, and steps 4–5 only change who may read.
Nothing in this sequence requires a forward-fix under time pressure.

---

## 6. WHAT NONE OF THIS PROVES

Local SQL is a fixture, not production. No checkout has been run, no HitPay sandbox
payment has been made, no webhook has been delivered, and no browser has walked a
storefront that currently has no products in it. Applying these migrations makes the
store *possible*; it does not make it *proven*.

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

### Step 15 — `20260906020000_store_promotions_and_boosts_grants.sql` (Band `20260906_02xxxx`)

Grants missing write privileges (`INSERT, UPDATE, DELETE`) on `store_gwp_offers`, `store_volume_tiers`, `store_promo_banners`, and `xp_boosts` to `authenticated` role so admin RLS policies can operate, adds admin write policy to `xp_boosts`, and seeds active GWP offer, volume tier, and XP boost baseline records.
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

