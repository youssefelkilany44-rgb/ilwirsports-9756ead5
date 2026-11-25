-- 038 Round 4: Agent05 reserved version 20261124223400 via issue 186 comment 7136040437. Source only; no production apply.
BEGIN;
SET LOCAL lock_timeout='8s';
alter table public.store_audit_log add column if not exists omni_product_request jsonb;
create or replace function public.confirm_store_product_mutation(
  p_product_id uuid, p_actor uuid, p_tool text, p_before jsonb, p_patch jsonb, p_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_row public.products%rowtype;
  audit_row public.store_audit_log%rowtype;
  assignments text;
  field_name text;
  old_operation text;
  original_patch jsonb := p_patch;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool is null or p_tool not in ('store_update_product_draft','store_update_live_product','store_manage_product_media','store_set_product_active') then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256 or jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_before) is distinct from 'object' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool
       or audit_row.entity is distinct from 'products'
       or audit_row.before is distinct from p_before
       or audit_row.omni_product_request is distinct from original_patch then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed',false,'audit_id',audit_row.id);
  end if;
  select * into current_row from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if to_jsonb(current_row) is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;
  for field_name in select jsonb_object_keys(p_patch) loop
    if field_name in ('id','created_at','updated_at','version_id','draft_of')
       or (field_name in ('is_active','status','catalog_visible','archived_at') and p_tool <> 'store_set_product_active')
       or not exists(select 1 from pg_attribute where attrelid='public.products'::regclass and attname=field_name and attnum>0 and not attisdropped) then
      raise exception 'protected_field' using errcode = '22023';
    end if;
    if (to_jsonb(current_row)->field_name) is not distinct from (p_patch->field_name) then
      p_patch := p_patch - field_name;
    end if;
  end loop;
  if p_patch = '{}'::jsonb then
    insert into public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key,omni_product_request)
    values(p_actor,'mcp.'||p_tool,'products',p_product_id,p_before,p_before,p_key,original_patch) returning * into audit_row;
    return jsonb_build_object('changed',false,'audit_id',audit_row.id);
  end if;
  if p_patch ? 'product_kind' and exists(select 1 from public.order_items oi join public.product_variants v on v.id=oi.variant_id where v.product_id=p_product_id) then
    raise exception 'kind_locked' using errcode = '22023';
  end if;
  select string_agg(format('%I = incoming.%I', key, key), ', ' order by key)
    into assignments from jsonb_object_keys(p_patch) key;
  old_operation := current_setting('ilwir.store_mutation', true);
  perform set_config('ilwir.store_mutation', jsonb_build_object('product_id',p_product_id,'actor',p_actor,
    'action','mcp.' || p_tool,'idempotency_key',p_key)::text, true);
  execute format('update public.products p set %s from jsonb_populate_record(null::public.products, $1) incoming where p.id=$2', assignments)
    using p_patch, p_product_id;
  perform set_config('ilwir.store_mutation', coalesce(old_operation,''), true);
  select * into audit_row from public.store_audit_log where idempotency_key=p_key;
  if not found then raise exception 'audit_missing'; end if;
  update public.store_audit_log set omni_product_request=original_patch where id=audit_row.id;
  return jsonb_build_object('changed',true,'audit_id',audit_row.id);
end $$;
revoke all on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) to service_role;

COMMIT;
