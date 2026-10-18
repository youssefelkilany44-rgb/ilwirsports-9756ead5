-- 021 FR-021 / FR-030 — safe product delete and idempotent store audit.
-- Forward-only. Owner applies after Phase C with lock_timeout ≤ 8s (OD-3).
-- delete_store_product_if_unordered runs as service_role only: the caller passes the verified
-- actor, because server callers have auth.uid() = NULL. The FK order_items.variant_id
-- ON DELETE RESTRICT is the backstop for an order committed after the EXISTS check.
set lock_timeout = '8s';

alter table public.store_audit_log add column if not exists idempotency_key text;

create unique index if not exists store_audit_log_idem_uq
  on public.store_audit_log (idempotency_key)
  where idempotency_key is not null;

-- The existing products audit trigger remains authoritative. A transaction-local
-- operation envelope supplies its identity, so an RPC never adds a duplicate audit.
create or replace function public.log_store_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  operation jsonb;
begin
  operation := nullif(current_setting('ilwir.store_mutation', true), '')::jsonb;
  if operation is not null and TG_TABLE_NAME = 'products'
     and operation->>'product_id' = coalesce(NEW.id, OLD.id)::text then
    insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key)
    values ((operation->>'actor')::uuid, operation->>'action', TG_TABLE_NAME,
      coalesce(NEW.id, OLD.id),
      case when TG_OP <> 'INSERT' then to_jsonb(OLD) end,
      case when TG_OP <> 'DELETE' then to_jsonb(NEW) end,
      operation->>'idempotency_key');
  else
    insert into public.store_audit_log(actor, action, entity, entity_id, before, after)
    values (auth.uid(), lower(TG_OP), TG_TABLE_NAME, coalesce(NEW.id, OLD.id),
      case when TG_OP <> 'INSERT' then to_jsonb(OLD) end,
      case when TG_OP <> 'DELETE' then to_jsonb(NEW) end);
  end if;
  return coalesce(NEW, OLD);
end $$;
revoke all on function public.log_store_change() from public, anon, authenticated;

drop trigger if exists audit_products on public.products;
create trigger audit_products after insert or update or delete on public.products
for each row execute function public.log_store_change();

create or replace function public.confirm_store_product_mutation(
  p_product_id uuid, p_actor uuid, p_tool text, p_before jsonb, p_patch jsonb, p_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_row public.products%rowtype;
  audit_row public.store_audit_log%rowtype;
  assignments text;
  field_name text;
  old_operation text;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool not in ('store_update_product_draft','store_update_live_product','store_manage_product_media','store_set_product_active') then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256 or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool then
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
  if p_patch = '{}'::jsonb then return jsonb_build_object('changed',false,'audit_id',null); end if;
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
  return jsonb_build_object('changed',true,'audit_id',audit_row.id);
end $$;
revoke all on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) to service_role;

create or replace function public.delete_store_product_if_unordered(p_product_id uuid, p_actor uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.products where id = p_product_id for update;
  if not found then return 'not_found'; end if;
  if exists (
    select 1
    from public.order_items oi
    join public.product_variants v on v.id = oi.variant_id
    where v.product_id = p_product_id
  ) then
    return 'has_orders';
  end if;
  -- The single audit row is written by log_store_change from this envelope, so it carries the
  -- verified actor. auth.uid() is NULL for service-role callers, so it cannot be used here.
  perform set_config('ilwir.store_mutation', jsonb_build_object('product_id', p_product_id,
    'actor', p_actor, 'action', 'store.product_delete')::text, true);
  begin
    delete from public.products where id = p_product_id;
  exception when foreign_key_violation then
    perform set_config('ilwir.store_mutation', '', true);
    return 'has_orders';
  end;
  perform set_config('ilwir.store_mutation', '', true);
  return 'deleted';
end
$$;

revoke all on function public.delete_store_product_if_unordered(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_store_product_if_unordered(uuid, uuid) to service_role;
