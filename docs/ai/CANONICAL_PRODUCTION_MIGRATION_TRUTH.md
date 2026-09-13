# CANONICAL PRODUCTION MIGRATION TRUTH

Author: WorkBuddy HY4 — Session 1 (release-commerce-0914)
Date: 2026-09-14
Source tree: branch off `origin/main` @ `36af8866a0253f87dde8268a001247ed8dcbc845`
Database: `https://mvsmlwgemeyhdeaecimf.supabase.co` (from tracked `.env`)

## Method

Read-only probes against the live PostgREST endpoint using the **public
anon/publishable key only**. No writes, no DDL, no service-role access.

Status-code semantics (methodology inherited from `HANDOFF.md`, 0909-PHASE2,
which corrected an earlier round of misread probes):

| Code | Meaning for an anon probe |
|---|---|
| `200` | object exists **and** is readable by anon |
| `401` | object **exists**; RLS/grants deny anon — existence proof |
| `400` | PostgREST rejected the select list → **column does not exist** |
| `404` | relation or RPC **not found** in schema → does not exist |

The `400` vs `401` differential on the same table is the reliable column test:
`orders?select=id` → 401 (table exists) but `orders?select=paid_at` → 400
(column rejected). A missing *table* returns 404, not 400.

## Probe evidence (2026-09-14)

| Probe | HTTP | Verdict |
|---|---|---|
| `orders?select=id&limit=1` (control) | 401 | `orders` exists |
| `orders?select=paid_at&limit=1` | 400 | **`paid_at` does NOT exist** |
| `teams?select=id&limit=1` | 404 | **`teams` does NOT exist** |
| `team_season_registrations?select=id&limit=1` | 404 | **does NOT exist** |
| `rpc/admin_list_public_schema_metadata` (POST) | 404 | **function does NOT exist** |
| `store_public_products?select=id&limit=1` | 200 | exists, anon-readable |
| `club_honours?select=id&limit=1` | 401 | exists |
| `session_co_hosts?select=id&limit=1` | 401 | exists |

## Migration classification

| Migration | Class | Basis |
|---|---|---|
| `20260912090000_admin_public_schema_metadata.sql` | **PENDING_REQUIRED** | RPC `admin_list_public_schema_metadata(text[], boolean)` → 404, absent |
| `20260912120000_orders_paid_at.sql` | **PENDING_REQUIRED** | `orders.paid_at` → 400 (column rejected) |
| `20260904030600_team_identity_and_registrations.sql` | **UNSAFE — do not apply as-is** | `teams` + `team_season_registrations` → 404; see safety audit below |
| `20260912100000_public_catalogue_boundary_reconcile.sql` | **UNKNOWN — external proof required** | `security_invoker` on public views is not observable through anon PostgREST; needs a service-role/SQL-session read of `pg_views`/`pg_matviews` |

No migration was applied in this session (see Authorization below).

## Safety audit — Team League migration (P1 blocker)

`20260904030600_team_identity_and_registrations.sql` (46 lines) creates
`public.teams` and `public.team_season_registrations`, then:

- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on both tables — **yes**
- `CREATE POLICY "Public read teams" ... FOR SELECT USING (true)` — **yes**
- `CREATE POLICY "Public read team season registrations" ... FOR SELECT USING (true)` — **yes**
- **INSERT / UPDATE / DELETE policies — NONE**

With RLS enabled and only SELECT policies, **no authenticated user can create,
update, or delete a team or a registration.** Only `service_role` (which
bypasses RLS) or the table owner could write.

Compounding this, the application has no writer path:

- `grep -rn "team_season_registrations" src/` → **zero references**
- the only `teams` insert in the codebase is
  `src/lib/session-fixtures.functions.ts` (test fixtures), not production code

Therefore applying this migration as written would create **two tables the
running application cannot write to** — precisely the outcome the release
doctrine warns against ("do not introduce a table the app cannot safely write
to"). There is also no `captain_user_id` authority policy, so captain-scoped
self-service is not expressed anywhere.

Required before application (amend the migration or add a follow-up):

1. An INSERT policy for `teams` scoped to the creating/captain user
   (e.g. `captain_user_id = auth.uid()` or a `with check` on ownership), plus
   UPDATE/DELETE for captain/manager authority.
2. Equivalent INSERT/UPDATE/DELETE policies for
   `team_season_registrations`, ideally derived from team captaincy.
3. Either a service-role / `SECURITY DEFINER` RPC for team creation, or
   confirmation that creation is intentionally admin-only — documented.
4. Idempotency: file is already `IF NOT EXISTS` / `DROP POLICY IF EXISTS`
   guarded and is re-runnable. Rollback is supplied in the file header.

## Authorization

Not applied. This machine has **no service-role key, no Supabase access token,
and no `supabase` CLI**; `.env` (intentionally tracked, per `.gitignore`
comment) contains only `SUPABASE_URL` and publishable/anon keys — no secrets.

Applying these migrations requires either the Lovable SQL Editor or a
service-role key supplied by the owner. This is **OWNER_GATED**.

Recommended order once authorized (one group at a time, verify between):

1. `20260912120000_orders_paid_at.sql` (additive column, lowest risk)
2. `20260912090000_admin_public_schema_metadata.sql` (function + grants)
3. `20260912100000_public_catalogue_boundary_reconcile.sql`
4. Team migration — **only after the write-policy amendments above**

After each group: `NOTIFY pgrst, 'reload schema';` then re-run the probe table
above. Stop immediately and do not stack further migrations if any postcheck
fails.

## Rollback / recovery

- `orders.paid_at`: `ALTER TABLE public.orders DROP COLUMN IF EXISTS paid_at;`
- admin metadata function: `DROP FUNCTION IF EXISTS public.admin_list_public_schema_metadata(text[], boolean);`
- team tables: `DROP TABLE IF EXISTS public.team_season_registrations; DROP TABLE IF EXISTS public.teams;` (as documented in the migration header)

Backups/PITR capability was **not verified** in this session — no admin access.
Confirm Supabase PITR/backup before applying anything.
