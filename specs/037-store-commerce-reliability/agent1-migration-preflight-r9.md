# Spec 037 Agent 1 R9 — privileged rollback bridge and payments release gates
Date: 2026-11-24 MYT. **Source-only integration handoff, NOT owner approval for production migration/payment.**

## Actual R9 source and dependency
- Parent branch PR #184 started at `9554b7b4bd5320384bc60f03798efb10aabd7ae1`; never merge this as a disconnected migration.
- Existing A17 canonical: `20261123130000_spec037_atomic_store_sales_snapshot.sql` (not older PR #178 snapshot). A17 one-statement provider-capture/refund, caps, entitlement and payment-mode classification; service_role-only execution and incomplete=>fail closed.
- Existing A03 R8: `20261124030000_spec037_catalog_rollback_inventory_guard.sql` (replaces unsafe old SQL variant DELETE/reinsert and preserves stock/reserved/parcel; native PG17.6 6/6 plus PGlite 8/8).
- NEW R9 must follow A03: `20261124050000_spec037_staff_catalog_rollback_bridge.sql`. Creates **only** `rollback_store_version_as_staff(version_uuid,actor_uuid)` as privileged RPC after verifying that R8 function is installed and denies browser roles. The R9 wrapper checks JWT role `service_role`, current `public.user_roles` exact `admin/super_admin`, `is_staff(actor)`, sets transaction-local `request.jwt.claim.sub` for the R8 protected function, restores previous subject and fails on incomplete receipt. SQL R8 writes a mandatory same-transaction audit row with the real actor. Revoke PUBLIC/anon/authenticated, grant ONLY service_role in same DDL transaction.
- NEW server boundary: `rollbackStoreVersion` is still POST + `requireSupabaseAuth` verified JWT, followed by `assertPerm(supabase,userId,"rollback")` allowing only admin/super_admin, then `executeStaffCatalogRollback` server-only service-role RPC. Do NOT use user-scoped `supabase.rpc` for service-only function; do NOT grant it to all authenticated users.
- Agent3 A09 `20261123233000_spec037_gift_campaign_claims.sql` is an independent DRAFT; updated PR183 reportedly fixes the invalid order_status enum and PAID gift-cap release defects; **A09 HOLD** for Agent5 manual integrated source, native trigger/stock/refund and rejected gift capability acceptance.

## Target read-only preflight
```sql
SELECT version, name FROM supabase_migrations.schema_migrations
WHERE version IN ('20261123130000','20261123233000','20261124030000','20261124050000')
ORDER BY version;
SELECT pg_get_functiondef('public.rollback_store_version(uuid)'::regprocedure);
SELECT to_regprocedure('public.rollback_store_version_as_staff(uuid,uuid)') AS staff_bridge;
SELECT has_function_privilege('anon','public.rollback_store_version(uuid)','EXECUTE') AS old_anon,
       has_function_privilege('authenticated','public.rollback_store_version(uuid)','EXECUTE') AS old_auth,
       has_function_privilege('service_role','public.rollback_store_version(uuid)','EXECUTE') AS old_service;
SELECT rolname,rolbypassrls FROM pg_roles WHERE rolname IN ('service_role','anon','authenticated');
SELECT a.attname FROM pg_attribute a WHERE a.attrelid='public.user_roles'::regclass AND a.attnum>0;
SELECT p.oid::regprocedure,p.proacl,p.prosecdef
FROM pg_proc p WHERE p.oid IN (
 'public.rollback_store_version(uuid)'::regprocedure,
 to_regprocedure('public.rollback_store_version_as_staff(uuid,uuid)')
);
SELECT pid,state,wait_event,now()-xact_start AS age FROM pg_stat_activity
WHERE datname=current_database() AND (state='idle in transaction' OR wait_event_type='Lock');
```
Read only verified schema facts: `auth.uid()` reads request.jwt.claim.sub or claims.sub; `auth.role()` reads role, `public.is_staff` includes more roles than rollback permission, and `user_roles.role` is app_role enum. Therefore verify BOTH the role gate and server auth; DO NOT treat is_staff alone as admin authority.

## Release sequence / transaction safety
1. Agent5 verify source convergence of PR181–184 (manual conflict resolution for `commerce-quote.server.ts`), target main, migrations history, grants, active payout mode, stock counts, prior functions and backup. Keep A09 SQL absent from any automatic migration batch until reviewed. Merging all PRs into a single auto-applied chronological migration bundle could run A09 before A03/bridge — **NOT APPROVED**.
2. Obtain independent finance/security sign-off on canonical A17 and A03 and new R9 wrapper as one boundary. Review whether initial browser authenticated check/actor attribution remains enforceable under actual deployed TanStack Start runtime. Have Agent2/5 approve rollback UI empty-state/lock retry handling.
3. On approved clone/transaction staging only: `BEGIN; SET LOCAL lock_timeout='8s'; SET LOCAL statement_timeout='45s';` then reviewed A17 function SQL, confirm service role/anon/auth ACL and caps. `ROLLBACK` for dry run. Repeat A03 transaction dry run, then R9. Do not run a second BEGIN nested in an already running migration transaction; execute provider-supported exact SQL transaction boundary only once.
4. Only after owner-approved release gate: A17 first, A03 second, R9 third, each source SHA, lock duration, function definition, migration history and ACL captured separately. Do not issue any real money/stock writes while installing. Do not modify production payment mode.
5. Verify `has_function_privilege` for both functions anon=false/authenticated=false/service_role=true. Authorized admin authenticated browser via server handler should return actor-attributed receipt, fail on store_manager/moderator/guest, and preserve current `product_variants.stock`, `reserved`, package dimensions; no snapshot means rollback unavailable. Save redacted before/after stock and mandatory audit logs. Confirm `auth.uid()` claim scope resets after RPC.
6. Only after exact Lovable imported/deployed SHA and authorized sandbox/test buyer accounts: hosted HitPay sandbox request, redirect/3DS handoff, completed/failed/pending/cancelled, delayed/replayed signed HMAC webhook, full/partial refunds, guest/member discount and shipping quote-to-paid-order receipt, stock hold/release, and Admin/MCP ledger and paid/live vs sandbox reconciliation. Provider config-ready != actual provider settlement. Official reference: https://hitpayapp.com/my/paymentapis (sandbox base `api.sandbox.hit-pay.com`, webhook HMAC-SHA256 `Hitpay-Signature`, register dashboard webhook events, browser return not payment proof).
7. A09 gift campaign after Agent3/Agent5 approval with real per-order stock allocation, global/per-user cap, conflicting unsupported gift capability, PAID/abandoned/refund state transitions, no refundable claim reinstatement unless explicitly designed; no blind SQL replay.

## Rollback / forward recovery
- On failing any migration transaction, ROLLBACK; record exact SQLSTATE and migrations-version row; do not force marked version or silently rerun old script. If an old version number was applied, create a distinct reviewed new timestamp forward migration.
- If R9 is installed but handler integration fails, **disable catalog rollback UI** while investigating; do not grant authenticated EXECUTE. R9 wrapper is safe to stop calling. If privileged function grant drifts, revoke only under approved DBA gate, restore correct role through a new reviewed migration.
- If A03 function is installed but its contract fails, NEVER revert to the original destructive delete/reinsert function. Disable rollback and author forward-only remediation. Preserve inventory and payment ledger; customer checkout remains operational.
- If provider or ledger reconciliation fails, no merchant payment success notification or fulfilled parcel can be created from redirect alone. Investigate immutable provider events; no automatic repeat charge/refund.
- R9 local proof: PGlite SQL bridge 4/4, server receipt/parameter 8/8, actual native PostgreSQL 17.6 concurrency+bridge 7/7, private disposable DB stopped; no real provider webhooks, checkout payment, rollout or live browser acceptance as of this handoff.

## R9 independent reviewer two P2s repaired
- SQL now strictly requires `_receipt->'ok'`, `'restored'`, `'inventory_preserved'` and `'variant_set_checked'` each equal to JSON boolean true; no `->>` string coercion. PGlite negative predecessor mutates a product but returns text `"true"`; wrapper rejects and PostgreSQL rolls back the mutation.
- TypeScript helper normalizes validated UUIDs to lower-case once and compares canonical response; uppercase input test passes without post-commit false failure.
- Native PostgreSQL test executes wrapper under actual SQL `SET LOCAL ROLE service_role`, not simply JWT claim, and proves a forged service-role claim under `SET ROLE authenticated` gets `permission denied`. It sets a nonempty original `request.jwt.claim.sub` and verifies restoration before the transaction ends. Test 7/7 PASS, private disposable DB stopped.

- Final independent scoped Goldfish review PASS for draft, no remaining verified P0/P1/P2 in supplied R9 SQL/handler; review limited to source. Uppercase UUID fixture corrected to contain actual hex letters (avoids vacuous `toUpperCase` assertion), helper9/9 rerun. No target DB/PostgREST/provider signoff.
