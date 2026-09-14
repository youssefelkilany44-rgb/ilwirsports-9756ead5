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
| `20260912100000_public_catalogue_boundary_reconcile.sql` | **PARTIALLY_APPLIED** | All four `store_public_*` views → 200 (live); base-table policies dropped (`products`/`product_variants` → 401); but `store_public_product_metadata(jsonb, text)` → **404, absent**. See addendum. |
| `20260904030400_league_standings_snapshot.sql` | **PENDING — not blocking** | `league_standings_snapshot` → 404. No `src/` references; no live break. |

No migration was applied in this session (see Authorization below).

---

## Addendum 2 — 2026-09-14 (third probe pass, with a negative control)

**A probe-methodology correction worth keeping.** An earlier pass reported
`restock_order_items` as `404` (absent). That was WRONG, and the cause matters:

    POST /rest/v1/rpc/restock_order_items  body {}
      -> 404   "function not found"

    POST /rest/v1/rpc/restock_order_items  body {"_order_id":"0000..."}
      -> 401   exists, grant refused

PostgREST resolves an RPC by **name AND argument signature**. Calling with the
wrong argument names produces the same `404` as a genuinely missing function.
So `404` on an RPC is only an absence proof when the request carries the CORRECT
argument names. A negative control (`definitely_not_a_function` -> 404) confirms
the control behaves as expected.

**Rule: before reporting an RPC as absent, call it with its real signature, and
run a known-missing function as the control.** This is the "negative control
before every reported absence" law, and it caught a real error here.

### Verified state (correct-signature probes)

| Object | Code | Meaning |
|---|---|---|
| `restock_order_items(uuid)` | 401 | **EXISTS**, anon-denied — P1 still live for `authenticated` |
| `reserve_order_stock(uuid)` | 401 | exists, anon-denied |
| `admin_list_public_schema_metadata(text[], bool)` | 404 | **MISSING** — MCP admin-list-tables outage |
| `store_public_product_metadata(jsonb, text)` | 404 | **MISSING** — catalogue boundary only half applied |
| `definitely_not_a_function` | 404 | control — validates 404 = absent |
| `orders.paid_at` | 400 | column **MISSING** |
| `store_public_product_variants.available` | 400 | column **MISSING** — 20260914050000 not applied |
| `store_public_product_variants.reserved` | 400 | column **correctly absent** — public boundary intact |
| `store_public_products` | 200 | view live |
| `teams` | 404 | absent (DO-NOT-APPLY confirmed) |
| `league_teams` | 401 | exists (Team League is live) |

### Consequence for the availability fix

`store_public_product_variants.available` is confirmed **absent in production**.
That is precisely why `hydratePublicProductChildren` retries without the column:
had the client half shipped against this database without the fallback, every
storefront variant read would have returned 400 and the shop would have been
dark. The fallback is not defensive padding — it is load-bearing for this
release.

## Addendum — 2026-09-14 (second probe pass)

### 1. Public catalogue boundary is PARTIALLY applied (downgraded from UNKNOWN)

| Object | Code | Meaning |
|---|---|---|
| `store_public_products` | 200 | view live, publicly readable |
| `store_public_product_images` | 200 | view live |
| `store_public_product_variants` | 200 | view live |
| `store_public_product_packages` | 200 | view live |
| `products` | 401 | base table denies anon — policy drop applied |
| `product_variants` | 401 | base table denies anon — policy drop applied |
| `product_packages` | 200 | still readable |
| **`store_public_product_metadata(jsonb, text)`** | **404** | **function NOT created** |

The view half of the migration landed; the function half did not. Impact is
contained: `grep -rn "store_public_product_metadata" src/` finds only
`src/integrations/supabase/types.ts` (generated) and
`src/test/public-catalogue-boundary.test.ts` (an assertion about the migration
text). **No live call site.** Classified P2, not a live break — but the
migration must be finished or the types remain a lie about production.

### 2. `admin_list_public_schema_metadata` absence IS a live break (P1)

`src/lib/mcp/tools/admin-list-tables.ts:112` calls
`admin_list_public_schema_metadata(text[], boolean)` in production code. The
RPC returns **404** — it does not exist. The MCP "admin list tables" tool
therefore cannot work against production. This upgrades
`20260912090000_admin_public_schema_metadata.sql` from a bookkeeping gap to a
**functional outage**.

### 3. `restock_order_items` is over-granted (P1, security)

`SECURITY DEFINER`, granted to `authenticated` by `20260824090000`, and its body
contains **no ownership check and no role check** — only `ORDER_NOT_FOUND` and
the `stock_restored` idempotency latch. Any logged-in member can
`POST /rest/v1/rpc/restock_order_items` with an arbitrary order id and inflate
sellable `product_variants.stock` for every non-preorder line on that order.
The latch prevents double-restocking the *same* order; it does not restrict *who*
may call it.

The application never needs this grant — both call sites
(`src/lib/admin.functions.ts:2227`, `:3041`) go through `supabaseAdmin`
(service role). Contrast `reserve_order_stock`, which is also SECURITY DEFINER
and also granted to `authenticated`, but **does** guard
(`if _uid is not null and _owner <> _uid then raise NOT_ORDER_OWNER`). The
inconsistency is the tell.

Fix prepared: `supabase/migrations/20260914040000_restock_rpc_least_privilege.sql`
— REVOKE-only, existence-guarded, no data effect, one-line rollback.
**Not applied** (see Authorization).

### 4. Team League production presence (answer to Session 3, action #2)

| Object | Code | Meaning |
|---|---|---|
| `league_teams` | 401 | exists |
| `league_team_players` | 401 | exists |
| `league_fixture_squads` | 401 | exists |
| `league_match_events` | 401 | exists |
| `league_mvp_votes` | 401 | exists |
| `league_standings` | 401 | exists |
| `league_divisions` | 401 | exists |
| `flex_standings` | 200 | exists |
| `league_seasons` | 200 | exists |
| `league_standings_snapshot` | 404 | absent (no `src/` refs) |
| `teams` | 404 | absent |
| `team_season_registrations` | 404 | absent |

Team League is live on `league_teams`, confirming Session 3's independent
finding. The two `20260904030600` tables are absent, which independently
reinforces **DO-NOT-APPLY**: there is nothing for that migration to reconcile
against, and applying it would add unwritable tables with zero callers.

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
