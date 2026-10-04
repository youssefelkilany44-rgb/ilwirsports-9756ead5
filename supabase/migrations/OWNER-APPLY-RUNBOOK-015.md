# OWNER APPLY RUNBOOK — Spec 015 (Omni-Store, Proof-of-Presence & Competition Hardening)

**Status:** APPLIED LIVE 2026-10-04 12:49–12:58 UTC (see `evidence/store-first/SQL_APPLY_2026-10-04.md`). Kept as the reference for verification and rollback.
**Owner gate:** the owner applies and verifies them in the approved Supabase environment (Phase C).

## Scope

Do **not** run `supabase db push`, `supabase migration up`, or any SQL against production from
an implementation workspace. This runbook is executed by the owner.

- Branch under review: `feat/015-omni-store`
- Review fixed point: `c3fad8c6c` · review record: `specs/015-omni-store-competition-hardening/evidence/015/review.md`
- All 11 files are **forward-only** and **idempotent** (each applies cleanly twice — proven by
  the PGlite harnesses in `scripts/verify-*.cjs`).

## Preflight (all must hold before the first file)

1. **Confirm the target project** and the backup/PITR window with the owner. Record the
   pre-apply `supabase_migrations.schema_migrations` max version.
2. **Confirm no version collision.** Every 015 version prefix must be unique in the repo
   (T091 fixed a duplicate `20261003108000`):
   `ls supabase/migrations/20261003*.sql` → 11 files, 11 distinct prefixes.
3. **Confirm the prerequisite schema exists**: `public.products` (with `kind`, `billing_model`,
   `inventory_policy`, `delivery_method`, `payment_policy`, `catalog_visible`, `status`),
   `public.orders`, `public.product_variants`, `public.leagues`, `public.league_seasons`,
   `public.league_teams`, `public.league_fixtures`, `public.club_memberships`,
   `public.tournament_registrations`, `public.sessions`, `public.session_participants`,
   `public.user_roles`, `public.has_role(uuid, app_role)`, `public.enqueue_notification(...)`.
4. **Confirm `pg_cron` is installed** if you want the scheduled jobs:
   `SELECT extname FROM pg_extension WHERE extname = 'pg_cron';`
   Every cron block is guarded on this — without it the migration still applies, the job is
   simply not scheduled.
5. **Storage**: the private bucket `store-digital` is created by file 2. Confirm bucket
   creation is permitted in the target project.
6. **HitPay stays in sandbox.** Nothing here touches HitPay keys or mode.

## Exact apply order (with sha256)

Apply **in this order**. Hashes are of the reviewed files at T091.

| # | File | sha256 |
|---|---|---|
| 1 | `20261003100000_omni_store_capabilities.sql` | `fa82dc93f8dd17219bbf6fef7824402171a4c7030b9734a78d7775f9d3d53932` |
| 2 | `20261003101000_product_entitlements.sql` | `4630a94f9fbd8544974ac8a0873e303ba5e2ec30c550703de0b3510cad889040` |
| 3 | `20261003102000_free_claim_rail.sql` | `291b5cede11ab0bc817086a53507fe4c0a295c108e59779d0234333cb3354f3b` |
| 4 | `20261003103000_publish_visibility.sql` | `8f63d030455c85aa10afb8045ba238e0f6b746381afc99a7a6c61952fc125d9c` |
| 5 | `20261003104000_presence_attendance.sql` | `a28113d75b97030cfcd23acb80c249aa94a075489d3ca1cd98ab84de3a90bb48` |
| 6 | `20261003105000_flex_rotating_scan.sql` | `ef50fe87f3b1ab0df6e77e8c2cbc8faeccd1d7dc303a56599d0a390aab550a3f` |
| 7 | `20261003106000_competition_ops.sql` | `f95a30fc7916ec7f5c04d254a7b9a2a881b341e5fc9c9b7357876e2d5da4416a` |
| 8 | `20261003107000_attendance_anomaly_cron.sql` | `002dae8555864b26562d36c51e7774d50b08f138387ab97adedfdb98aa7c7a2b` |
| 9 | `20261003108000_public_view_capabilities.sql` | `5588bcf11ce9195bb68eef36083fc9fcd016b44271e9259613950510e6124b24` |
| 10 | `20261003108500_team_sheet_standings_gate.sql` | `7799ad907e1d6dab06a695fb5a3342862741c27860f5cb631a6815ef0204cbb8` |
| 11 | `20261003109000_badge_min_units.sql` | `1ea3a42cf999388b948d50a97731536d9123aa76c8d6a6cb8f456ace0166a338` |

Verify before applying: `sha256sum supabase/migrations/20261003*.sql` must match the table.

---

### 1 — `20261003100000_omni_store_capabilities.sql`

**Does:** adds the capability override columns to `public.products`
(`fulfillment_type`, `billing_model`, `inventory_policy`, `delivery_method`, `payment_policy`,
`external_url` (https-only), `requires_package` (default false), `free_claim_limit` (default 1),
`download_limit` (default 5)); **widens** the pre-existing `products_product_kind_check` to the
four catalogue kinds (`physical`/`power_up`/`digital_download`/`external_link`); rebuilds the five
`products_*_check` constraints; and creates `public.store_settings`.

**Preconditions:** none beyond preflight. Re-runs are safe (idempotent column adds; the
`product_kind` CHECK widening is guarded on `pg_constraint`).

**Verify:**
```sql
SELECT column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name='products'
   AND column_name IN ('fulfillment_type','billing_model','inventory_policy','delivery_method',
                       'payment_policy','external_url','requires_package','free_claim_limit','download_limit');
-- expect all 9
SELECT pg_get_constraintdef(oid) FROM pg_constraint
 WHERE conrelid='public.products'::regclass AND conname='products_product_kind_check';
-- expect: product_kind = ANY (ARRAY['physical','power_up','digital_download','external_link'])
SELECT to_regclass('public.store_settings');  -- not null
```

**Rollback:** drop the nine added columns and restore the previous `product_kind` CHECK (plus the
five rebuilt constraints) from the pre-apply schema snapshot. No data loss risk (all added columns
are nullable or defaulted).

---

### 2 — `20261003101000_product_entitlements.sql`

**Does:** creates `product_digital_assets`, `product_entitlements`, `product_download_events`;
the private `store-digital` bucket; `grant_product_entitlements_for_order` /
`revoke_product_entitlements_for_order`; and the `orders` triggers
(`orders_grant_product_entitlements`, `orders_revoke_product_entitlements`).

**Preconditions:** file 1 applied. Storage bucket creation permitted.

**Verify:**
```sql
SELECT to_regclass('public.product_entitlements'),
       to_regclass('public.product_digital_assets'),
       to_regclass('public.product_download_events');
SELECT proname FROM pg_proc WHERE proname IN
  ('grant_product_entitlements_for_order','revoke_product_entitlements_for_order');
SELECT tgname FROM pg_trigger WHERE tgrelid='public.orders'::regclass AND NOT tgisinternal;
SELECT id, public FROM storage.buckets WHERE id='store-digital';   -- public = false
-- SC-2 audit: 0 entitlements without a matching paid/free-claim order
SELECT count(*) FROM public.product_entitlements e
 LEFT JOIN public.orders o ON o.id = e.order_id
 WHERE o.id IS NULL;                                                 -- expect 0
```

**Rollback:** drop the three tables + the two functions + the two triggers; delete the bucket
only if empty. Entitlement rows are grant-only (never re-activated), so dropping loses grants —
take a table snapshot first if any exist.

---

### 3 — `20261003102000_free_claim_rail.sql`

**Does:** creates `public.free_claims` and `public.claim_free_product(...)`; extends the
`orders.payment_mode` CHECK to allow `'free'`.

**Preconditions:** files 1–2 applied.

**Verify:**
```sql
SELECT to_regclass('public.free_claims');
SELECT proname FROM pg_proc WHERE proname='claim_free_product';
SELECT pg_get_constraintdef(oid) FROM pg_constraint
 WHERE conrelid='public.orders'::regclass AND conname LIKE '%payment_mode%';  -- includes 'free'
-- SC-3: 0 HitPay calls for MYR 0 orders (assert in app logs, not SQL)
```

**Rollback:** drop `claim_free_product` + `free_claims`; restore the previous `payment_mode`
CHECK (only if no `payment_mode='free'` rows exist).

---

### 4 — `20261003103000_publish_visibility.sql`

**Does:** creates `publish_product_atomic` and `unpublish_product_atomic` (single-transaction
publish/unpublish with readiness).

**Preconditions:** files 1–3 applied.

**Verify:**
```sql
SELECT proname FROM pg_proc WHERE proname IN
  ('publish_product_atomic','unpublish_product_atomic');
```

**Rollback:** drop the two functions.

---

### 5 — `20261003104000_presence_attendance.sql`  *(largest)*

**Does:** creates `attendance_presence`, `attendance_proofs`, `attendance_anomalies`,
`session_checkin_secrets`, `flex_match_secrets`, `user_devices`; `geo_distance_m`;
the rotating-code ceremony (`mint_attendance_challenge`, `consume_attendance_challenge`,
`checkin_with_rotating_code`, `checkin_with_qr_self`, `get_session_checkin_code`,
`get_session_qr_token`); `attendance_evaluate`; `post_attendance_presence`;
`resolve_attendance_review`; `purge_attendance_presence`; the `ilwir.attendance_stamp_authorized`
boundary trigger; and the 24 h presence TTL.

**Preconditions:** file 1 applied (for product-kind-agnostic pieces it does not depend on 2–4,
but apply in order).

**Verify:**
```sql
SELECT to_regclass('public.attendance_presence'), to_regclass('public.attendance_proofs'),
       to_regclass('public.attendance_anomalies'), to_regclass('public.session_checkin_secrets'),
       to_regclass('public.flex_match_secrets'), to_regclass('public.user_devices');
SELECT proname FROM pg_proc WHERE proname IN
  ('geo_distance_m','checkin_with_rotating_code','post_attendance_presence','resolve_attendance_review');
-- FR-G02: proofs store distance/accuracy/decision, NOT raw coordinates
SELECT column_name FROM information_schema.columns
 WHERE table_name='attendance_proofs' AND column_name IN ('lat','lng');  -- expect 0 rows
```

**Rollback:** drop the six tables + their functions + the boundary trigger. Attendance proofs
are audit data — snapshot `attendance_proofs` before dropping.

---

### 6 — `20261003105000_flex_rotating_scan.sql`

**Does:** `flex_scan_attempts` + `flex_scan_consumptions` ledgers; issuer geo columns on
`flex_match_secrets`; `get_flex_scan_code`, `report_flex_scan_geo`,
`record_flex_scan(uuid,text,jsonb)` v2, the old `(uuid,uuid)` upgrade wrapper, and
`purge_flex_issuer_geo()` + cron (T091).

**Preconditions:** file 5 applied (`flex_match_secrets` must exist).

**Verify:**
```sql
SELECT to_regclass('public.flex_scan_attempts'), to_regclass('public.flex_scan_consumptions');
SELECT proname FROM pg_proc WHERE proname IN
  ('get_flex_scan_code','report_flex_scan_geo','record_flex_scan','purge_flex_issuer_geo');
-- cron scheduled (only if pg_cron present)
SELECT jobname, schedule FROM cron.job WHERE jobname='purge-flex-issuer-geo';
```

**Rollback:** drop the two ledgers + the four functions; drop the three issuer geo columns.

---

### 7 — `20261003106000_competition_ops.sql`

**Does:** rewrites `join_session`'s four English refusals to stable codes
(`SESSION_CLOSED`/`SESSION_LOCKED`/`PHONE_REQUIRED`/`CATEGORY_RESTRICTED`) by reading the live
definition; creates `qualifier_rules`; creates `expire_stale_pending_registrations()` + a 15-min
cron.

**Preconditions:** `public.join_session(uuid)` must exist with the `ILWIR_JOIN_LIFECYCLE_GUARD_V1`
marker (from `20260926100000`). The part-1 DO-block **fails loudly** if the anchor phrases are
absent — do not force it; re-check the live body with
`SELECT pg_get_functiondef('public.join_session(uuid)'::regprocedure);`

**Verify:**
```sql
SELECT position('SESSION_CLOSED' IN pg_get_functiondef('public.join_session(uuid)'::regprocedure)) > 0;
SELECT to_regclass('public.qualifier_rules');
SELECT proname FROM pg_proc WHERE proname='expire_stale_pending_registrations';
SELECT jobname, schedule FROM cron.job WHERE jobname='expire-stale-pending-registrations';
```

**Rollback:** re-run `20260926100000` to restore the English messages (the codes are a
message-only rewrite); drop `qualifier_rules` and `expire_stale_pending_registrations`.

---

### 8 — `20261003107000_attendance_anomaly_cron.sql`

**Does:** `attendance_anomalies_fact_key_uniq` index; `purge_attendance_presence()`;
`attendance_anomaly_sweep()`; admin RLS on `attendance_anomalies`; crons
`attendance-anomaly-sweep` (every 5 min) and `attendance-presence-purge` (daily).

**Preconditions:** file 5 applied (`attendance_anomalies` must exist).

**Verify:**
```sql
SELECT indexname FROM pg_indexes WHERE tablename='attendance_anomalies' AND indexname='attendance_anomalies_fact_key_uniq';
SELECT proname FROM pg_proc WHERE proname IN ('attendance_anomaly_sweep','purge_attendance_presence');
SELECT jobname FROM cron.job WHERE jobname IN ('attendance-anomaly-sweep','attendance-presence-purge');
-- service_role-only execution
SELECT has_function_privilege('authenticated','public.attendance_anomaly_sweep()','EXECUTE');  -- false
```

**Rollback:** unschedule the two jobs; drop the two functions + the index.

---

### 9 — `20261003108000_public_view_capabilities.sql`

**Does:** `CREATE OR REPLACE VIEW public.store_public_products` carrying the capability columns;
re-asserts `REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER` and `GRANT SELECT` to
anon/authenticated.

**Preconditions:** file 1 applied (the capability columns must exist).

**Verify:**
```sql
SELECT column_name FROM information_schema.columns
 WHERE table_name='store_public_products'
   AND column_name IN ('product_kind','external_url','requires_package','download_limit');
SELECT has_table_privilege('anon','public.store_public_products','SELECT');       -- true
SELECT has_table_privilege('anon','public.store_public_products','INSERT');       -- false
```

**Rollback:** restore the previous view definition from the pre-apply snapshot.

---

### 10 — `20261003108500_team_sheet_standings_gate.sql`

**Does:** `recompute_league_standings(uuid)` — recomputes only from **sheet-confirmed** fixtures,
legacy behaviour preserved for already-confirmed rows.

**Preconditions:** `public.league_standings`, `league_fixtures` (with `sheet_status`) exist.

**Verify:**
```sql
SELECT proname FROM pg_proc WHERE proname='recompute_league_standings';
-- pinned search_path is the contract form
SELECT pg_get_functiondef('public.recompute_league_standings(uuid)'::regprocedure) LIKE '%search_path=%';
-- T094: staff/system only (fired by the SECURITY DEFINER trigger; the app never calls it)
SELECT has_function_privilege('authenticated','public.recompute_league_standings(uuid)','EXECUTE');  -- false
SELECT has_function_privilege('service_role','public.recompute_league_standings(uuid)','EXECUTE');   -- true
```

**Rollback:** restore the previous `recompute_league_standings` body and re-grant `authenticated` if a
client call site is ever introduced (there is none today).

> **Note:** this file was `20261003108000_team_sheet_standings_gate.sql` before T091. It was
> renamed to `…108500` because it shared the `20261003108000` version with file 9, and Supabase
> de-dupes migrations by version prefix — the second file could have been silently skipped.

---

### 11 — `20261003109000_badge_min_units.sql`

**Does:** `refresh_store_best_sellers(...)` with the best-seller floor of 10 units + cron
`refresh-store-best-sellers`.

**Preconditions:** `public.orders`, `public.order_items` (or the sales source) exist.

**Verify:**
```sql
SELECT proname FROM pg_proc WHERE proname='refresh_store_best_sellers';
SELECT jobname FROM cron.job WHERE jobname='refresh-store-best-sellers';
```

**Rollback:** unschedule the job; drop the function.

---

## Post-apply verification (all files)

```sql
-- every expected object present
SELECT to_regclass('public.store_settings'), to_regclass('public.product_entitlements'),
       to_regclass('public.free_claims'), to_regclass('public.qualifier_rules'),
       to_regclass('public.attendance_proofs'), to_regclass('public.flex_scan_consumptions');

-- scheduled jobs
SELECT jobname, schedule, active FROM cron.job
 WHERE jobname IN ('purge-flex-issuer-geo','expire-stale-pending-registrations',
                   'attendance-anomaly-sweep','attendance-presence-purge','refresh-store-best-sellers');

-- SC-2: no orphan entitlements
SELECT count(*) FROM public.product_entitlements e
 LEFT JOIN public.orders o ON o.id = e.order_id WHERE o.id IS NULL;   -- 0

-- privilege posture: system functions are service_role-only
SELECT has_function_privilege('authenticated','public.expire_stale_pending_registrations()','EXECUTE'), -- false
       has_function_privilege('authenticated','public.purge_flex_issuer_geo()','EXECUTE'),              -- false
       has_function_privilege('authenticated','public.attendance_anomaly_sweep()','EXECUTE');           -- false
```

Then re-run each PGlite harness locally to confirm the applied shape matches the reviewed shape:
`for f in scripts/verify-*.cjs; do node "$f"; done` → 24/24.

## Owner decisions to settle before (or at) apply

From `evidence/015/review.md`:

1. **Flex issuer-geo retention** — the migration now nulls the issuer's raw coordinates after
   24 h (`purge_flex_issuer_geo`). A strict reading of FR-G02 ("never raw coordinates") would
   prefer nulling immediately after the first successful consume. The ceremony needs the issuer's
   point at scan time, so zero retention requires changing the ceremony. **Decision: keep 24 h, or
   tighten.**
2. **Free-claim holder idempotency (FR-D02)** — a same-email repeat with a fresh idempotency key
   currently raises `FREE_CLAIM_LIMIT` rather than returning the first entitlement. Safety holds
   (no duplicate). **Decision: leave, or make holder-idempotent (changes the RPC error contract).**
3. **Splash scope (FR-I01)** — the splash requires installed display-mode; a browser tab on `/`
   never shows it. **Decision: keep, or relax.**

## Rollback strategy (whole set)

Every file is forward-only and idempotent. If a single file fails mid-set, stop and fix forward —
do not `DELETE FROM supabase_migrations.schema_migrations`. To fully revert 015, restore the
pre-apply snapshot (PITR) rather than hand-dropping objects, because file 2's entitlement
triggers and file 5's attendance boundary trigger are load-bearing for correctness.
