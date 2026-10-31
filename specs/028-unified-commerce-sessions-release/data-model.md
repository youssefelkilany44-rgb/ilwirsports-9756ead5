# Spec 028 — Data model

## Live-verified (2026-10-31)
- `hitpay_settings`: id, mode, updated_at, updated_by, hitpay_enabled, whatsapp_enabled, duitnow_enabled, whatsapp_number, duitnow_qr_image_url, duitnow_account_name, duitnow_account_number, sandbox_webhook_url, live_webhook_url, domain_rules (jsonb).
- `public_payment_methods`: 1 row; RLS on; policy "Public reads payment methods"; SELECT anon/authenticated. (Note: platform role `sandbox_exec` also has INSERT/SELECT — leave as is.)
- `payments`: … receipt_ocr, receipt_confidence, receipt_status, receipt_analyzed_at; status enum: pending, succeeded, failed, refunded, pending_review.
- `orders`: see PIP; has carrier, tracking_number, tracking_url, commerce_quote, paid_at, member_tier_snapshot, guest_email/token/expires_at, payment_mode. No metadata, no production lock.
- `order_status` enum: pending, paid, shipped, delivered, cancelled, refunded, packed, pending_review, failed, abandoned, refund_requested.
- `products`: catalog_visible, metadata (jsonb), compare_at_price_cents, is_active, video_url, video_poster_url, video_aspect, video_width, video_height. **No** product_type / tier_restriction → use `metadata.product_kind` (verify key used by `store_create_product_from_json`) and `metadata.tier_restriction`.
- `product_variants`: id, product_id, sku, size, color, stock, price_cents, sort, gtin, mpn, package_id, reserved.
- Sessions: `sessions.include_host`, `session_participants.attended_at/promoted_at`, `session_match_state`, `session_lineup_spots`, `session_polls`, `session_poll_results`, `session_chat_messages`, `session_teams`.
- Audit: `admin_audit_log`, `store_audit_log`, `payment_audit_logs` (payment_id NOT NULL).
- Entitlements: `order_entitlements`, `product_entitlements`. Marketing: `marketing_email_consent`, `marketing_email_deliveries`, `notification_campaigns`, `push_campaigns`.

## M1 `supabase/migrations/20261101090000_payment_rail_effective_availability.sql`
Before writing: run quickstart Q8 (sync fn definition) and Q9 (get fn return type). Fill the two `-- VERIFY` spots; if unsure → ESCALATE.
```sql
set lock_timeout = '8s';

alter table public.public_payment_methods
  add column if not exists hitpay_ready   boolean not null default false,
  add column if not exists duitnow_ready  boolean not null default false,
  add column if not exists whatsapp_ready boolean not null default false;

-- Re-create sync_public_payment_methods() by COPYING its current body from Q8
-- and adding these assignments where the row is written (s = hitpay_settings row):
--   hitpay_ready   = s.hitpay_enabled  -- VERIFY: AND secret meta exists for s.mode (Q12)
--   duitnow_ready  = s.duitnow_enabled
--                    and nullif(btrim(s.duitnow_qr_image_url), '')   is not null
--                    and nullif(btrim(s.duitnow_account_number), '') is not null
--                    and nullif(btrim(s.duitnow_account_name), '')   is not null
--   whatsapp_ready = s.whatsapp_enabled
--                    and length(regexp_replace(coalesce(s.whatsapp_number, ''), '\D', '', 'g')) between 10 and 15
-- Keep: security definer, set search_path = '', same owner, same grants.

-- get_public_payment_methods(): VERIFY with Q9.
--   If it returns setof public.public_payment_methods → no change needed.
--   If it returns an explicit TABLE(...) or jsonb → add the 3 ready fields;
--   a changed return type needs DROP FUNCTION + CREATE + re-GRANT EXECUTE to anon, authenticated, service_role.

-- Re-sync once:
--   if sync fn is a normal fn:   select public.sync_public_payment_methods();
--   if it is a trigger fn:       update public.hitpay_settings set mode = mode;

revoke all on function public.sync_public_payment_methods() from public, anon, authenticated;
```
Read-back: Q10 must show `duitnow_ready = false` while `has_qr=false`.

## M2 `supabase/migrations/20261101091000_order_production_lock.sql`
```sql
set lock_timeout = '8s';

alter table public.orders
  add column if not exists production_locked_at timestamptz null,
  add column if not exists production_locked_by uuid null;

comment on column public.orders.production_locked_at is 'Spec 028 D4: manufacturing/printing locked; additive, no enum change';

create or replace function public.admin_set_order_production_lock(
  p_actor uuid, p_order_id uuid, p_locked boolean)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare v_row public.orders;
begin
  if p_locked then
    update public.orders
       set production_locked_at = now(), production_locked_by = p_actor, updated_at = now()
     where id = p_order_id and status = 'paid'::public.order_status and production_locked_at is null
    returning * into v_row;
  else
    update public.orders
       set production_locked_at = null, production_locked_by = null, updated_at = now()
     where id = p_order_id and status = 'paid'::public.order_status and production_locked_at is not null
    returning * into v_row;
  end if;
  if v_row.id is null then
    raise exception 'order_lock_conflict' using errcode = 'P0001',
      hint = 'Order must be paid and currently in the opposite lock state';
  end if;
  -- Audit: copy the admin_audit_log insert used inside admin_update_payment_rail (Q13),
  -- action 'order.production_lock' / 'order.production_unlock', target p_order_id.
  return v_row;
end $$;

revoke all on function public.admin_set_order_production_lock(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_order_production_lock(uuid, uuid, boolean) to service_role;
```
If `order_status` lives in another schema, Q14 tells you; adjust the cast.

## M3 `supabase/migrations/20261101092000_realtime_session_lineup_spots.sql`
```sql
set lock_timeout = '8s';

alter table public.session_lineup_spots replica identity full; -- DELETE payloads carry session_id

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_lineup_spots'
  ) then
    execute 'alter publication supabase_realtime add table public.session_lineup_spots';
  end if;
end $$;
```
Realtime respects RLS: read back select policies (Q15) and record them; do not widen them.
