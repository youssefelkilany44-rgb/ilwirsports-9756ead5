# lane-SECURITY-v4 — raw DB evidence (SELECT-only, project 30f83fcd-12f5-4c50-9ee3-df47d5332543)

Captured: 2026-10-08 ~12:20–12:40 UTC (run window 2026-10-08 MYT). Executor role: `postgres` (read-only inspection).
All values below are outputs of SELECT queries. No writes performed. No secret values recorded.

## S1 — SECURITY DEFINER ACL census (non-trigger, no inline auth predicate)
```sql
select count(*) total_non_trigger_secdef,
  count(*) filter (where has_function_privilege('anon',p.oid,'EXECUTE')) anon_callable,
  count(*) filter (where has_function_privilege('authenticated',p.oid,'EXECUTE')) auth_callable
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
  and format_type(p.prorettype,null) not in ('trigger','event_trigger')
  and p.prosrc !~* '(auth\.uid|has_role|is_staff|is_suspended|current_setting|auth\.jwt|is_admin)';
```
Result: `total_non_trigger_secdef=129, anon_callable=8, auth_callable=38`

Core P0 targets (all `anon_exec=false, auth_exec=false`):
- `get_cron_secret()`  (SECURITY DEFINER → `select decrypted_secret from vault.decrypted_secrets where name='cron_secret'`)
- `award_golden_session_tier_bonus(_user_id uuid,_session_id uuid,_base integer)`
- `flex_void_match_effects(_match_id uuid)`

Residual anon-callable (8) — read-only metadata/status helpers, no inline auth predicate:
`get_active_membership_tier(uuid)`, `get_player_no_show_count(uuid)`, `get_user_no_show_participant_ids(uuid[])`,
`get_venue_activity_counts(uuid[],uuid)`, `has_role(uuid,app_role)`, `store_public_product_metadata_by_id(uuid)`,
`store_recent_aov_cents(int)`, `store_suggested_gwp_threshold_cents(int)`.

Writers reachable by anon/authenticated with NO auth guard:
```sql
... p.prosrc ~* '(insert[ ]+into|update[ ]+[a-z_\.]*|delete[ ]+from)'
 and p.prosrc !~* '(auth\.uid|has_role|current_setting|auth\.jwt|is_staff|is_admin|_caller|caller)'
 and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))
```
Result: **0 rows**. (Positive control: same predicate WITHOUT the guard-exclusion found `transfer_club_ownership` — its body DOES start with `_caller := auth.uid()` + `Not authenticated` RAISE, so the regex/scan is not a naming mismatch.)

## S2 — default privileges
`pg_default_acl` for schema `public`: only `objtype='S'` (`sandbox_exec=rU/postgres`) and `objtype='r'` (`sandbox_exec=ar/postgres`). **No `objtype='f'` row** → no default EXECUTE grant to PUBLIC/anon/authenticated on future public functions. No `PUBLIC` principal appears in any ACL row.

## S3 — admin holders
`role='admin'` → **2** holders; `role='moderator'` → 1.
- admin `c4e67932-ac7a-4510-a21e-050992e5aaa7` (`y***@gmail.com`) — production owner
- admin `428c162c-ecb1-44e0-98f2-a71fb6274410` (`q***@ilwirsports.app`) — QA admin
- moderator `aba42ecf-bad6-4775-ae41-1e806fcf0796` (`e***@ilwirsports.app`)

## S4 — RLS & PII
- **273 / 273** public tables have `relrowsecurity = true` (negative control: denominator non-zero → not a naming mismatch).
- Target tables all `rls_enabled=true`: orders, order_items, notification_history, fcm_tokens, profiles,
  product_ai_drafts, product_seo_drafts, store_product_input_drafts, wizard_drafts.
- `fcm_tokens` (4 policies): SELECT/UPDATE/DELETE own-row `auth.uid()=user_id` (+admin on SELECT); INSERT own-row check.
- `notification_history` (2 policies): SELECT own-row (+admin), UPDATE own-row.
- `webhook_events` (1 policy): SELECT `has_role(auth.uid(),'admin')` only.
- `profiles` PII column privileges: `anon.phone=false, anon.payout_bank_name=false, authenticated.phone=false, authenticated.payout_bank_name=false`.
- `app_secrets` (key/value): RLS on, **0 policies** → default deny to client roles. `store_settings`: admin-only read/write.

## S6 — HitPay webhook status → BLOCKED (owner)
Most recent `webhook_events` (provider='hitpay'):
- 2026-10-08 08:38:41Z · http 500 · `no HitPay salt configured (HITPAY_SALT / HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT)`
- 2026-10-07 12:18:28Z · http 200 · `Invalid signature for order unknown, topic succeeded` (webhook_rejected)
- 2026-10-07 12:18:27Z · http 401 · `Invalid signature (tried 2 salts, header delivery — set HITPAY_<MODE>_WEBHOOK_SALT ...)`
Handler `src/routes/api.public.webhooks.hitpay.ts:22,25,36,39` uses `createHmac("sha256", salt)` + `timingSafeEqual` with length check → timing-safe. Blocked solely on missing env salt (D-096). **Not touched per rule 3.**

## Guards — generic admin write guard (`session_guard_required`)
`admin_insert` / `admin_update` / `admin_delete` with `dry_run:true` (admin token) on:
`sessions`, `session_participants`, `participant_payments`, `flex_matches` → **all 12/12 blocked** with
`[session_guard_required] Sessions, rosters, attendance, payments and Flex results can't be written with generic admin tools…`
**Negative control** `admin_update dry_run` on `venues` → `{"dry_run":true,"would_update":1,"trace_id":null}` (NOT blocked).
See `mcp-guards-results.json`.

## C13 — non-host / non-staff MCP refusals (+ SQL before/after)
| test | token | tool | result |
|---|---|---|---|
| C13a | qa-member | `host_cancel_session` (admin-hosted session 219aa7bb, no confirm) | `[forbidden] Only the session host (or an ILWIR admin) can do that.` |
| C13b | qa-member | `store_manage_promo_code(upsert NONSTAFF-TEST)` | `[forbidden] Staff access required…` |
| C13c | qa-member | `store_list_orders` | `[forbidden] Staff access required…` |
| C13d | qa-member | `store_bulk_update_products` | `[forbidden] Staff access required…` |
| C13e | qa-member | `admin_store_overview` | `[forbidden] Staff access required…` |

SQL after: `session 219aa7bb status='scheduled'` (unchanged); `discount_codes where code='NONSTAFF-TEST'` = **0**;
`venues where name='SEC-PROBE-NO-WRITE'` = **0** → **no rows changed**.

## Flex results RLS — active PostgREST test (qa-member JWT)
- Control `sessions?select=id&limit=3` → 200, 3 rows (token valid).
- `flex_match_results?select=id&limit=50` → 200, **5 rows**, all from season `d5fb560d` (member).
  Forbidden result `f6d173a1-…` (season `f30c0e88`, member is NOT a member, organizer = qa-admin) → **absent**.
- Policy `flex_match_results readable in season` (SELECT, `{authenticated}`): `is_flex_season_member(mm.season_id, auth.uid()) OR l.organizer_id=auth.uid() OR has_role(...,'admin') OR has_role(...,'super_admin')`.
- `is_flex_season_member('d5fb560d…', member)=true`, `('f30c0e88…', member)=false`. See `rest-rls-results.json`.

## Cron secret — active PostgREST test (qa-member JWT)
- `vault`: `has_schema_privilege('authenticated','vault','USAGE')=false`, anon=false. `has_table_privilege('authenticated','vault.decrypted_secrets','SELECT')=false`; service_role=true.
- REST `decrypted_secrets?select=name` as member → **404** `Could not find the table 'public.decrypted_secrets' in the schema cache` (vault not exposed).
- `get_cron_secret()` EXECUTE: anon=false, authenticated=false, service_role=true.
- `flex_match_secrets` as member → **403** `permission denied for table flex_match_secrets`.
- Negative control: `select count(*) from vault.decrypted_secrets where name='cron_secret'` = **1** (secret really exists → the deny is meaningful, not an empty-table artifact).

## Storage
Buckets: public `avatars, branding, club-media, store-assets, venue-photos`; private `chat-media, dm-media, gallery-media, manual-payments, store-digital`.
`public` SELECT policies on any private bucket = **0**. `storage.objects`/`buckets` RLS enabled. `manual-payments` = host/owner-only. `store-digital` = 0 policies (default deny).

## XSS / secrets scan
- `dangerouslySetInnerHTML` (3): `arena-engine.tsx:363` (static CSS), `chart.tsx:73` (chart style), `blog.$slug.tsx:159` (`renderMd` — escapes `&<>"` first, `safeHref` blocks `javascript:/vbscript:/data:` → safe).
- Hardcoded-secret regex over `src/`: only synthetic test fixtures (`sk_live_ABCDEF…`, `AIzaSyD-LongOpaque…`, `hunter2`) and PEM *validation strings* — no real credentials.
