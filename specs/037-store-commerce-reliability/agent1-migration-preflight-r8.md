# Spec037 Agent1 R8 — A03 database rollback, A09 gift hold and payment gates
Date: 2026-11-24 MYT. **Source-only. Agent5 owns integration, migration and deploy approval.**

## Canonical migration order (not an execution instruction)
1. Confirm exact target environment, main/Lovable SHAs and **applied** Supabase migration history. Recheck `pg_get_functiondef('public.rollback_store_version(uuid)')` against legacy July 5 body and `pg_proc.proacl`. No prior R8 migration may be marked installed. If another team already shipped corrective DDL, compare SQL and create a new reviewed forward-only repair; do not rewrite installed versions. Freeze deploy and stock change sources during source convergence.
2. A03 `supabase/migrations/20261124030000_spec037_catalog_rollback_inventory_guard.sql`: **PR184 review candidate, not applied**. Has a function-body-only `CREATE OR REPLACE` of the existing rollback RPC with one transaction / `lock_timeout=8s` / `statement_timeout=45s`; owner must approve. Function checks `auth.uid()` and `is_staff`; preserves all prior EXECUTE grants (on target: postgres + service_role; browser anon and authenticated denied). Note **critical operational mismatch**: `src/lib/store-admin.functions.ts` currently uses authenticated `supabase.rpc("rollback_store_version")` but target ACL currently denies authenticated; Agent2/5 must choose a separately reviewed correct admin-only invocation/authorization boundary, NOT casually GRANT EXECUTE to all customers.
3. A17 `supabase/migrations/20261123130000_spec037_atomic_store_sales_snapshot.sql`: canonical PR184 version, NOT #178 older same-version SQL; existing R7 13 PGlite + 7 native PG17 tests. A17 and A03 are separate function replacements and have no direct data migration dependency. Agent5 can order A17 first, A03 second for rollout sequencing, keeping both transactional and independently verified. If A17 already applied under same version, add new forward-only corrective version; do not adjust history to force replay.
4. Agent3 A09 20261123233000_spec037_gift_campaign_claims.sql: **HOLD independent target acceptance**. Agent1's original review found invalid expired order_status (PG22P02), paid stock reservation_released consumption incorrectly releasing gift campaign cap, and physical gift stock bypass. Agent3 advanced PR183 to d3f28924c25a4e53768b85cabaa67e8c5143de15 correcting enum to abandoned, committing paid/refunded gift claims before release checks, adding physical stock gates, and reporting native PostgreSQL gift 15/15. Agent1 re-reviewed current source PR183 #7112137971 but did not rerun Agent3 tests or sign off target per-order reservation proof. Agent5 must manually integrate quote source differences preserving Agent1 capability refusal, independently verify native target RLS/trigger order/mixed checkout/refund and only then run owner-approved A09 staging migration. Do not apply PR183 migration in production merely because its local suite passed.
5. Only after approved migrations, verify production permissions and exact installed source SQL, independent source review, signed sandbox HitPay payment/refund capture, time-zone cohort reconciliation, guest/member browser receipt, real inventory and admin/remote MCP parity. **No real charges, refunds or mode switch without owner authorization.**

## A03 business invariant
- Current production rollback (read-only target definition verified) has `DELETE FROM public.product_variants` then `jsonb_populate_recordset` reinsert from old version snapshot. Old `stock`, `reserved`, dimension/package, variant primary keys could overwrite checkout truth, break linked rows or create phantom stock.
- R8 restores product editorial metadata, matched SKU descriptors and images/collections/sections, **never stock/reserved/package/weight/dimensions**, and never removes or re-inserts variant IDs.
- Under ordinary customer stock UPDATE or new variant INSERT, NOWAIT row locks on the snapshot's existing **parent products** (FK KEY SHARE for new SKU insertion) and **only their variants** fail closed with `CATALOG_ROLLBACK_STOCK_BUSY_RETRY`; NO table-wide variant write lock remains. Unrelated products' stock can change while rollback is open (native two-client regression). Deployment pointer is locked before the audit predecessor read; function is bounded by `lock_timeout=2s` and `statement_timeout=15s`.
- If any historical SKU is missing or new, duplicate or reparented, `CATALOG_ROLLBACK_VARIANT_SET_CHANGED` rejects the whole transaction. No stale old-stock recreation, and audit/deployment pointer cannot be partially persisted.
- **Migration rollback/escape hatch:** if the function replacement fails its single transaction rolls back entirely. If installed but admin rollback breaks, immediately disable/hide the rollback UI and treat it as unavailable, *do not* restore the prior unsafe function. Correct via a reviewed new forward-only migration. Do not independently revoke target ACL or change live stock. Keep audit receipts.

## Verified test receipts
- 2026-11-24 new `src/test/spec037-catalog-rollback-stock.pglite.test.ts` **8/8**: old snapshot stock=900 reserved=0, current stock=3 reserved=2 survives rollback, price/size change; added/deleted/duplicate UUID variant set refusal; nonstaff and NULL-staff denial; incomplete snapshot refused; drifted authenticated EXECUTE grant refused; existing service-role ACL preserved. Required `products.product_kind NOT NULL` omitted from historical JSON reproduced a real old INSERT/ON CONFLICT constraint failure, repaired to existing-product UPDATE-only.
- New `src/test/spec037-catalog-rollback-postgres.integration.test.ts` **6/6 on final ACL-verified SQL** (final post-legacy-product fix rerun pending): genuine PostgreSQL17.6 two-client disposable DB/schema, exact SQL function with only `public.` substituted: uncommitted stock update/variant insert refuses rollback; stock=1/reserved=3 preserved after settlement; unmatched new SKU denied; unrelated product variant update still commits during a held rollback transaction. Fixture previously fixed JSONB parameter double-encoding using text cast. Server stopped.
- Existing R7 A17 PGlite 13/13, native PostgreSQL7/7, 99 quote preview, 28 savings and 79 refund/HitPay regression **historical R7 SHA**; new source must rerun relevant regressions.
- Target read-only payment health: mode sandbox, sandbox credentials configured, LIVE vault noted separately; `ready_meaning=credentials_configured_not_payment_verified`. `store_sales_report` Nov1-Nov24 MYT reports 0 merchandise paid orders. **Not signed HitPay 3DS/success/partial-refund provider evidence.**
- All external signed HitPay sandbox journeys and full customer live-browser acceptance remain **BLOCKED** pending Agent5 verified source deploy and test facility, not a claim of success.

## Deployment preflight and acceptance evidence
Read-only:
```sql
SELECT version, name FROM supabase_migrations.schema_migrations
WHERE version IN ('20261123130000','20261124030000','20261123233000') ORDER BY version;
SELECT pg_get_functiondef('public.rollback_store_version(uuid)'::regprocedure);
SELECT proname, proacl, prosecdef FROM pg_proc
WHERE oid='public.rollback_store_version(uuid)'::regprocedure;
SELECT has_function_privilege('anon','public.rollback_store_version(uuid)','EXECUTE') AS guest,
       has_function_privilege('authenticated','public.rollback_store_version(uuid)','EXECUTE') AS customer,
       has_function_privilege('service_role','public.rollback_store_version(uuid)','EXECUTE') AS service_role;
SELECT pid,state,wait_event,now()-xact_start AS txn_age
FROM pg_stat_activity WHERE datname=current_database()
AND pid<>pg_backend_pid() AND (state='idle in transaction' OR wait_event_type='Lock');
```
Dry run only under **approved target clone** or reviewed rollback transaction:
```sql
BEGIN;
SET LOCAL lock_timeout='8s';
SET LOCAL statement_timeout='45s';
-- Execute reviewed exact forward function replacement SQL body, no COMMIT;
-- check pg_get_functiondef/ACL and known test-only version matching.
ROLLBACK;
```
After approved rollout, separately confirm current merchandise stock/reservations totals unchanged (READ-ONLY before/after); ensure real role-admin restore works only for privileged staff, SKU mismatch aborts, live checkout doesn't pause behind rollback. Signed sandbox issuer/3DS/cancellation/replay/refund/payout receipts required, not the proxy's config boolean.

## R8 final database review and migration preflight addendum (2026-11-24 MYT)
- **Review concern P1 global stock lock:** REMOVED. Final SQL locks only affected existing parent products and their existing variant rows with FOR UPDATE NOWAIT, plus the single deployment pointer row. A variant INSERT on those products obtains FK KEY SHARE and is serialized. Unrelated product variant stock remains writable, verified in native PG two-client test.
- **Review concern P1 staff:** boolean SQL NULL treated as unauthorized with IS DISTINCT FROM TRUE; explicit test.
- **Review concern P1 incomplete snapshot:** all products, variants, images, collections and sections must be JSON arrays; missing or wrongly typed part is a transaction failure, never wipe/archival by missing key.
- **Review concern P1 audit:** read and NOWAIT-lock store_deployment.active_version_id before doing any metadata mutations. A competing publish/rollback makes an explicit BUSY error.
- **Review P2 duplicate UUID:** group variant identities by parsed UUID to reject alternate textual case/format duplicates.
- **Review P2 grants:** migration first checks predecessor function exists and inherited ACL is exactly owner plus service_role, without PUBLIC/anon/authenticated/custom executor. ABORT on ACL drift. It does not widen the auth boundary.
- **Additional RED verified:** old INSERT ... ON CONFLICT for snapshot products with a newer required product_kind NOT NULL column failed. Final SQL operates only on existing product rows via UPDATE...FROM JSONB; mandatory live product identity checks fail closed if historical product is missing. New billing/fulfilment/payment policy fields are never overwritten by an older editorial snapshot.
- **Final test receipt:** PGlite 8/8 and real native PostgreSQL17.6 6/6, exact SQL in disposable schema, including unrelated SKU update during held rollback. No actual target migration and no customer/provider writes.
- **Migration preflight extra:** confirm orders/variants FK is enforced (target product_variants_product_id_fkey verified); compare targeted product IDs, current stock/reserved, installed existing function+ACL and open transactions. A03 function sets lock_timeout 2s, statement_timeout 15s at function level. Refused rollback must NOT automatically retry repeatedly during ongoing stock activity.

## Agent5 gate: final same-transaction ACL recheck
Independent Goldfish follow-up P2: a custom/authorized GRANT could race between preflight DO and CREATE OR REPLACE and be inherited. Final migration repeats owner/service_role-only ACL proof AFTER replacement and BEFORE COMMIT. Genuine two-session PG17 test: client A begins migration through precheck, client B GRANT EXECUTE TO authenticated, client A replaces function and explicitly REVOKEs PUBLIC/anon/authenticated, postcheck accepts only the owner/service_role ACL and A COMMITs; customer EXECUTE is false BEFORE cleanup. A residual drift instead raises ACL_DRIFT_STOP and rolls back. Test final 6/6 PASS. Do not split the migration across independent transactions or disable post-DDL gate.
