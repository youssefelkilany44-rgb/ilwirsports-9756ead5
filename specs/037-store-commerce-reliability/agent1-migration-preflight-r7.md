# Spec 037 Agent 1 R7 — Canonical A17 PostgreSQL migration preflight (Agent 5 handoff)
Date: 2026-11-24 MYT · source-only, not owner approval for production DDL.

## Source identity and ordering
1. Canonical candidate **only**: `supabase/migrations/20261123130000_spec037_atomic_store_sales_snapshot.sql` on Agent1 PR #184 (R7 source), not the shorter 73-line version from stacked draft PR #178. #178 is an ancestor of #184, as is #176. #175 cart preview source was integrated by content, not as a direct ancestry commit. #179 Agent4 MCP adapter remains separate; #183 Agent3 gift campaign migration must NOT be bundled with A17 without resolved gift P1 tests and conflict review.
2. GitHub `main` and Lovable source last verified `ceac735c9b2e71570bc150f8ac19d5258a59cde2`. Agent5 must re-fetch origin and reconcile bot/drizzle migrations before executing *anything*. This document is **preflight only**. Agent5 owns merger and deployment decisions.
3. A17 SQL defines one `STABLE SECURITY INVOKER` function with `search_path=''` and `row_security=off` to fail if RLS clips capture/refund rows; half-open created_at MYT report windows, 5000-order, 100-child/order, 10000-total-child bounds; one statement reads orders, items, entitlements, payments, refund receipts, cross-order refund conflicts and duplicate global refs. A capped or inconsistent read becomes `complete=false`, `rows=[]` or a loud API failure; never print an estimated revenue figure.
4. **Upgrade ACL fix R7:** `CREATE OR REPLACE FUNCTION` retains earlier `proacl` grants. Canonical candidate enumerates all explicit EXECUTE grantees in `pg_proc` and revokes every nonowner grantee, including stale custom roles, before granting ONLY `service_role`. Revoke and grant MUST be in the same transaction as creation to eliminate a default PUBLIC EXECUTE window. Anonymous and authenticated have no EXECUTE even when the function name is guessed.
5. Do not install a migration as if new when a migration **with the same version** is already marked applied: the executor may skip changed content. If 20261123130000 is applied with old SQL, create a separately reviewed **new timestamp forward-only corrective migration**; compare `pg_get_functiondef`/ACL and schema_migrations history first. Do not delete/overwrite historical migrations or manually force version bookkeeping.

## Mandatory read-only target preflight queries (run with authorized DBA connector, preserve redacted receipts)
```sql
SELECT current_database(), current_setting('server_version') AS postgres_version,
       current_setting('TimeZone') AS session_timezone;
SELECT to_regprocedure('public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)') AS existing_rpc;
SELECT n.nspname, p.proname, p.prosecdef, p.provolatile, p.proacl,
       pg_get_userbyid(p.proowner) AS owner, pg_get_functiondef(p.oid) AS installed_definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname='store_merchandise_sales_snapshot_v1';
SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname IN ('service_role','anon','authenticated');
SELECT v.rel, has_table_privilege('service_role', v.rel, 'SELECT') AS service_can_read
FROM (VALUES ('public.orders'),('public.order_items'),('public.order_entitlements'),
             ('public.payments'),('public.refund_requests'),('public.product_variants')) v(rel);
SELECT a.attrelid::regclass AS table_name, a.attname
FROM pg_attribute a
WHERE a.attrelid IN ('public.orders'::regclass,'public.payments'::regclass,
                     'public.refund_requests'::regclass)
  AND a.attname IN ('payment_mode','total_cents','subtotal_cents','shipping_cents',
                    'provider','provider_ref','status','amount_cents','payment_id','rail_id')
  AND a.attnum>0 AND NOT a.attisdropped
ORDER BY 1,2;
SELECT pid, state, wait_event_type, wait_event, now()-xact_start AS xact_age
FROM pg_stat_activity WHERE datname=current_database()
  AND pid <> pg_backend_pid() AND (state='idle in transaction' OR wait_event_type='Lock');
-- Also inspect Supabase migration history through the established supported
-- platform interface; relation name and permissions are environment-specific.
```
Confirm actual enum labels in `pg_enum`/columns, table definitions, RLS policies and column grants. Do not interpret missing metadata permissions as proof of absence. Never print provider credentials, customer PII or raw receipts.

## Forward-only gated dry run — operator-owned, NOT performed by Agent1
1. Freeze Agent1/Agent3/Agent4 source convergence; get independent FINANCE/SECURITY reviewer approval for final SQL and its actual target schema.
2. Verify no pre-existing function body/ACL conflict, no pending bot/drizzle sync; choose deploy version correctly per history, and prepare a rollback migration + application fallback to pre-A17 report labelled unavailable (not zero).
3. Against an approved test clone or explicitly authorized target rollback transaction, wrap **the entire function+ACL SQL**:
```sql
BEGIN;
SET LOCAL lock_timeout='8s';
SET LOCAL statement_timeout='45s';
-- Agent5: execute exact canonical forward SQL body here as one transaction.
-- Check has_function_privilege for anon/authenticated/service_role and any
-- previously enumerated custom EXECUTE grantees, and invoke with service_role.
ROLLBACK; -- dry-run only; record notices/duration/grants and any locked waits
```
4. Only with owner approval, no idle long transaction and independent reviewer signed off: same transaction, replace `ROLLBACK` with `COMMIT`. No actual charges or inventory writes are part of this read-only RPC migration. Avoid traffic DDL without lock-aware schedule.
5. After commit: target service-role SQL snapshot returns `complete=true` on bounded known cohort; denied anon/auth/custom roles; inspect function definition, role ACL, RLS/row_security behaviour; compare Admin Analytics, API store_sales_report and Agent4 overview of **same Malaysia half-open created_at cohort**. Distinguish ledger-captured gross, confirmed refunds, net, line-value prediscount, sandbox, legacy-unknown, entitlement-only, pending/abandoned, mixed and physical/digital. Any incomplete/contradictory result is **BLOCKED**, never coerced to 0 or shown as revenue.
6. Verify signed sandbox HitPay success/pending/failed/cancel/replay/delayed/refund, dedupe/retry, guest/member/parcel/entitlement and admin/MCP rules. Provider config ready != settlement verified. Agent5 alone merges/deploys; confirm exact Lovable imported source SHA, deployment ID, served build identity and authenticated browser acceptance before marking LIVE_ACCEPTED.

## Validated evidence vs open gates
- PGlite **13/13**, including stale custom grant RED→GREEN; native Windows PostgreSQL 17.6 disposable **7/7**, true two-session MVCC across capture/refund, mixed line/entitlement and cancellation, RLS hidden refund fail-closed and >5000 cap. Synthetic private schema, **not target Supabase production**.
- Existing reconciliation and quote regressions run independently. No signed external provider payment, payout settlement, production migration, Agent5 merge or deployment proof.
- Production installation is specifically **NO-GO** until actual target preflight and owner approval; never treat this document as that approval.

## Ownership and recovery
Agent1: source migration, data-contract analysis and tests. Agent4: read-only MCP adapter and all-status gross disclaimer. Agent3: gift claim migration + parallel gift stock/cap/refund proof. Agent2: admin order classification and customer savings banner UI. Agent5: canonical ledger, migration history/DDL lock, branch convergence, merge, Lovable deployment, live acceptance.
If migration fails after approval: stop and rollback transaction (do not mark version as installed). If installed but contract fails, disable/guard the report endpoint to `report_incomplete` and execute reviewed forward-only corrective migration; never expose partial revenue. Any payment/refund discrepancy moves to manual reconciliation rather than retries that might charge twice.

## R7 Goldfish independent-review P1 repair (post-review addendum)
- Before canonical migration, inspect `pg_proc.proacl` `aclexplode` for any prior `EXECUTE WITH GRANT OPTION` and downstream grantors. Revoking roleA's grant without `CASCADE` fails with `dependent privileges exist` (PostgreSQL RESTRICT default), rolling back whole DDL. Reviewed canonical SQL now revokes EACH explicit nonowner grant with `CASCADE`, then explicitly grants ONLY `service_role`. This removes **dependent function permission grants**, not unrelated tables or function definitions. The feature-branch PGlite fixture reproduced RED and repaired GREEN 13/13; native disposable PG17.6 7/7, including both old grantor and downstream role EXECUTE denial. Confirm with same query as preflight that custom grantees have no effective EXECUTE after transaction. This safeguard does not authorize running target DDL.

## R7 independent-review follow-up P2 — special PUBLIC vs quoted role
A real role may be created as `CREATE ROLE "PUBLIC"`. PostgreSQL's special PUBLIC grantee uses ACL OID **0**, while the quoted role has a real nonzero OID. Branching on grantee *display name* `PUBLIC` incorrectly revokes pseudo-PUBLIC and leaves the named role EXECUTE grant. The canonical ACL loop now branches on `acl.grantee OID`, with `pg_get_userbyid(nonzero)` escaped via `%I`, and applies `REVOKE CASCADE`. PGlite RED `named_public_stale:true` then GREEN 13/13, native PG17.6 two-session GREEN 7/7. At owner-approved target preflight, inspect ACL OIDs, not only rendered role names.
