# T004 — Drift Dispositions for 9 Unapplied Migrations (`REAL_DB` Read-Only)

- **Timestamp**: `2026-10-31T18:33:00+08:00`
- **Agent**: `gemini4argon-20261031-1818-a8f2`
- **Evidence Class**: `REAL_DB` (read-only `SELECT` via `lovable` `query_database` on `30f83fcd-12f5-4c50-9ee3-df47d5332543`) + `SOURCE`

---

## 1. Live Table Row Counts & Lock Risk Baseline

| Table | Live Row Count | Lock Risk (`SET lock_timeout = '8s'`) |
|---|---:|---|
| `public.sessions` | `57` | Low (follow MERGE LAW 4: dry-run rolled-back block + wait for `0` `idle in transaction`) |
| `public.session_participants` | `102` | Low |
| `public.session_reviews` | `0` | Minimal (empty table) |
| `public.session_lineup_spots` | `2` | Minimal |
| `public.products` | `22` | Minimal |
| `public.product_variants` | `54` | Low |
| `public.orders` | `126` | Low |
| `public.payments` | `82` | Low |
| `public.marketing_email_deliveries` | `0` | Minimal (empty table) |

Latest versions recorded in `supabase_migrations.schema_migrations`:
`20261031000000`, `20261028090100`, `20261028090000`, `20261026160000`, `20261026150000`, `20261026140300`, `20261026140200`, `20261026140150`, `20261026140100`, `20261026140000`.

Note on Lovable Drizzle migrations merged from `origin/main` (`9a387626e`):
- `drizzle/migrations/0002_waitlist_promotion_prompt.sql`: **ALREADY LIVE** (`session_participants.promoted_at` exists and `promote_waitlist` / `promote_next_waitlist_player` contain `promoted_at = clock_timestamp()`).
- `drizzle/migrations/0003_league_standings_snapshot_admin_read.sql`: **ALREADY LIVE** (`pg_policies` on `league_standings_snapshot` = `["Admins read league standings snapshot"]`).

---

## 2. Per-Migration Drift Matrix (PIP G6 — 9 Migrations)

| # | Migration File | Source Location | Objects Defined | Live DB Probe Result (`REAL_DB`) | Disposition | Lock / Apply Notes for Phase C (`C2`/`C3`) |
|---|---|---|---|---|---|---|
| 1 | `20261026170000_guest_review_claim.sql` | `supabase/migrations/` | `session_reviews.claim_token_hash` col + partial index; 9-arg `submit_guest_session_review(..., p_claim_token_hash)`; `claim_guest_session_review(text)` | `claim_token_hash` = `null` (absent); `claim_guest_session_review` = `null` (absent); only legacy 8-arg `submit_guest_session_review` exists | **NEEDS-APPLY** | Touches `session_reviews` (`0` rows). Note: creates 9-arg overload alongside 8-arg legacy fn (`p_claim_token_hash DEFAULT NULL`); verify callers pass named args or drop 8-arg if PostgREST ambiguity occurs. |
| 2 | `20261026180000_league_staff_stage_rpcs.sql` | Git commit `44cd285d9` (`work/p2-03`) | 5 SECURITY DEFINER RPCs: `league_staff_approve_registration`, `league_staff_reject_registration`, `league_staff_write_fixtures`, `league_staff_enter_result`, `league_staff_close_season` | All 5 `proname` rows = `null` (absent live) | **NEEDS-APPLY** (when `work/p2-03` merges in Phase C `C1`) | Functions + GRANT/REVOKE only; zero table DDL, zero lock risk on data tables. |
| 3 | `20261026181000_league_create_review_status.sql` | Git commit `27703ee7d` (`work/p2-02`) | 12-arg `create_league_with_lifecycle_audit(..., p_review_status text)` + drops 11-arg overload | Live `create_league_with_lifecycle_audit` has `nargs = 11` (missing `p_review_status`) | **NEEDS-APPLY** (ONLY together with `work/p2-02` TS code in Phase C `C1`/`C3`) | **ORDERING HAZARD**: Drops 11-arg signature! Must apply in lockstep with `work/p2-02` server callers passing `p_review_status`. |
| 4 | `20261028100000_whatsapp_opt_in_and_log.sql` | `supabase/migrations/` | Tables `whatsapp_preferences`, `whatsapp_message_log` + RLS + RPC `prune_whatsapp_message_log()` | `to_regclass` for both tables = `null`; `prune_whatsapp_message_log` = `null` | **NEEDS-APPLY** | New tables only (`CREATE TABLE IF NOT EXISTS`); zero lock on existing tables. |
| 5 | `20261028110000_session_include_host_seat.sql` | `supabase/migrations/` | `CREATE OR REPLACE FUNCTION public.set_session_include_host(uuid, boolean, uuid)` + REVOKE/GRANT | `sessions.include_host` column **EXISTS** live (`boolean NOT NULL`), but RPC `set_session_include_host` = `null` (absent) | **NEEDS-APPLY** | Function-only DDL; `sessions.include_host` column already present live, so zero table rewrite. |
| 6 | `20261028120000_session_series.sql` | `supabase/migrations/` | `sessions.series_id`, `sessions.series_index`, unique index `sessions_series_unique`, RPC `create_session_series` | `sessions.series_index` = `null`; `sessions_series_unique` = `null`; `create_session_series` = `null` | **NEEDS-APPLY** | `ALTER TABLE public.sessions` (`57` rows) + partial unique index; fast under `SET lock_timeout = '8s'`. |
| 7 | `20261028130000_waitlist_promotion_prompt.sql` | `supabase/migrations/` (mirrored by `drizzle/migrations/0002_waitlist_promotion_prompt.sql`) | `session_participants.promoted_at timestamptz`; updates `promote_waitlist()` and `promote_next_waitlist_player(uuid)` | `promoted_at` column **EXISTS** live; both functions **ALREADY CONTAIN** `promoted_at = clock_timestamp()` | **NO-OP-COMPATIBLE** | Already applied via Lovable Drizzle `0002`. File uses `ADD COLUMN IF NOT EXISTS` + `CREATE OR REPLACE FUNCTION`, so recording/re-running is idempotent. |
| 8 | `20261029120000_marketing_email_delivery_idempotency.sql` | `supabase/migrations/` | Partial unique index `marketing_email_deliveries_campaign_user_live_idx` on `marketing_email_deliveries` | Table `marketing_email_deliveries` exists (`0` rows), index `marketing_email_deliveries_campaign_user_live_idx` = `null` | **NEEDS-APPLY** | `0` rows in `marketing_email_deliveries`; instant index creation under `SET lock_timeout = '8s'`. |
| 9 | `20261030100000_product_parcels.sql` | `supabase/migrations/` | Parcel cols `weight_g`, `length_cm`, `width_cm`, `height_cm` + positive CHECK constraints on `products` and `product_variants` | `products.weight_g` = `null`; `product_variants.weight_g` = `null` (absent on both tables; note there is no standalone `product_parcels` table) | **NEEDS-APPLY** | Touches `products` (`22` rows) and `product_variants` (`54` rows); nullable columns + CHECK constraints, sub-100ms under `SET lock_timeout = '8s'`. |

---

## 3. Recommended Phase C (`C3`) Chronological Apply Sequence

1. `20261026170000_guest_review_claim.sql` (`NEEDS-APPLY`)
2. `20261026180000_league_staff_stage_rpcs.sql` (`NEEDS-APPLY`, with `work/p2-03`)
3. `20261026181000_league_create_review_status.sql` (`NEEDS-APPLY`, **with `work/p2-02` code**)
4. `20261028100000_whatsapp_opt_in_and_log.sql` (`NEEDS-APPLY`)
5. `20261028110000_session_include_host_seat.sql` (`NEEDS-APPLY`)
6. `20261028120000_session_series.sql` (`NEEDS-APPLY`)
7. `20261028130000_waitlist_promotion_prompt.sql` (`NO-OP-COMPATIBLE` — already live via Drizzle `0002`)
8. `20261029120000_marketing_email_delivery_idempotency.sql` (`NEEDS-APPLY`)
9. `20261030100000_product_parcels.sql` (`NEEDS-APPLY`)
10. Spec 028 `M1` `20261101090000_payment_rail_effective_availability.sql`
11. Spec 028 `M2` `20261101091000_order_production_lock.sql`
12. Spec 028 `M3` `20261101092000_realtime_session_lineup_spots.sql`
13. Spec 028 `M4` `20261101093000_rail_scoping_and_product_rails.sql`
14. Spec 028 `M5` `20261101094000_product_license_codes.sql`
