# Spec 028 — Quickstart: runtime-proof recipes

DB tool: Lovable MCP `query_database` (project `30f83fcd-12f5-4c50-9ee3-df47d5332543`) or Supabase SQL editor. **Phase B: SELECT only.** Writes only in Phase C with owner OK.

## SQL read-backs
```sql
-- Q1 migration head + unapplied check
select version, name from supabase_migrations.schema_migrations order by version desc limit 15;
-- Q2 hitpay_settings columns
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='hitpay_settings' order by ordinal_position;
-- Q3 rail state (no secrets)
select mode, hitpay_enabled, duitnow_enabled, whatsapp_enabled,
       duitnow_qr_image_url is not null as has_qr, duitnow_account_number is not null as has_acct,
       whatsapp_number is not null as has_wa, domain_rules, updated_at from public.hitpay_settings;
-- Q4 projection
select * from public.public_payment_methods;
-- Q5 RPC security
select p.proname, p.prosecdef, p.proconfig, pg_get_function_identity_arguments(p.oid) args,
       array(select grantee from information_schema.routine_privileges r where r.routine_name=p.proname and r.privilege_type='EXECUTE') grantees
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('admin_update_payment_rail','admin_update_domain_rule','admin_update_whatsapp_duitnow','get_public_payment_methods','sync_public_payment_methods','admin_set_order_production_lock');
-- Q6 realtime publication
select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1;
-- Q7 drift probe (adapt object names per migration file)
select table_name, column_name from information_schema.columns where table_schema='public' and (table_name, column_name) in (('sessions','include_host'),('session_participants','promoted_at'));
select to_regclass('public.marketing_email_deliveries'), to_regclass('public.product_parcels'), to_regclass('public.whatsapp_preferences'), to_regclass('public.session_series');
-- Q8 sync fn body
select pg_get_functiondef('public.sync_public_payment_methods()'::regprocedure);
-- Q9 get fn return type
select pg_get_function_result('public.get_public_payment_methods()'::regprocedure);
-- Q10 readiness after M1
select hitpay_ready, duitnow_ready, whatsapp_ready from public.public_payment_methods;
-- Q11 admin_audit_log columns
select column_name, data_type, is_nullable from information_schema.columns where table_schema='public' and table_name='admin_audit_log' order by ordinal_position;
-- Q12 secret meta columns
select column_name from information_schema.columns where table_schema='public' and table_name='hitpay_secret_meta';
-- Q13 audit insert pattern
select pg_get_functiondef('public.admin_update_payment_rail(uuid,text,boolean)'::regprocedure);
-- Q14 enum schema
select n.nspname, t.typname from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='order_status';
-- Q15 lineup RLS
select policyname, roles, cmd, qual from pg_policies where tablename='session_lineup_spots';
-- Q16 stuck transactions (must be 0 before/after apply)
select count(*) from pg_stat_activity where state='idle in transaction';
-- Q17 recent payment audits
select * from public.admin_audit_log where action like 'payment.%' order by created_at desc limit 10;
```

## Click paths (DEPLOYED_BROWSER, 375 px)
- CP1 Rails: admin `/admin/store/settings` toggle DuitNow off → second device `/checkout` → DuitNow tile disappears ≤ 2 s without reload.
- CP2 Not-configured: with QR empty → admin tile amber "Enabled · Not configured"; checkout never shows DuitNow.
- CP3 HitPay sandbox: `/store` → product → add → drawer → checkout → HitPay sandbox pay → `/checkout/success` shows order number + QR; `/admin/orders` dings.
- CP4 Manual: DuitNow upload → "In review" → `/admin/payments` queue → Approve & Fulfil → buyer order shows Paid.
- CP5 Orders: Paid → Lock production → Packed → Shipped (J&T no.) → Delivered; tracking link opens J&T.
- CP6 Sessions signed-out: `/sessions/<id>` loads, no boundary, console free of `SUPABASE_SERVICE_ROLE_KEY` and 401 on `session_match_state`.
- CP7 Host: `/sessions/<id>/host` Quick Kickoff → Launch Arena → +1 Goal → spectator device updates; landscape layout; end → review link share.
- CP8 Exports: `/admin/store/products` preflight → download TikTok + Shopee → open in Excel, compare sheet/header rows to owner templates.

## MCP calls (ILWIR Sports connector; reconnect first if it fails)
`echo` → `get_my_profile` → list tools and count = 155 → `admin_get_store_analytics {time_range:'7d'}` → `admin_generate_pillar_copy {...}` (read-only) → mutation tools only on a draft product with confirm token, then read back `store_audit_log`.

## Build identity
`https://ilwirsports.app/version.json` → `commit` must equal pushed SHA before Phase D.
