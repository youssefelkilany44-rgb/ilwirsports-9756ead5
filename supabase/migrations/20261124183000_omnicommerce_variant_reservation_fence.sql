-- Forward-only fix: protect existing variant-set replacement against checkout holds.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '25s';
-- Unapplied candidate corrected per issue 186 Agent05 R3 hold. Preserve before/after shape.
ALTER TABLE public.store_audit_log ADD COLUMN IF NOT EXISTS omni_variant_request jsonb;
create or replace function public.confirm_store_variant_set(
  p_product_id uuid,
  p_actor uuid,
  p_tool text,
  p_before jsonb,
  p_variants jsonb,
  p_clear boolean,
  p_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  audit_row public.store_audit_log%rowtype;
  current_snapshot jsonb;
  after_snapshot jsonb;
  item jsonb;
  item_id uuid;
  allowed_keys text[] := array['id', 'sku', 'size', 'color', 'stock', 'price_cents', 'package_id'];
  key_name text;
  keep_ids uuid[] := '{}';
  dropped_ids uuid[];
  new_audit_id uuid;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool <> 'store_set_variants' then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256
     or p_clear is null or jsonb_typeof(p_variants) IS DISTINCT FROM 'array' or jsonb_typeof(p_before) IS DISTINCT FROM 'array' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool
       or audit_row.entity is distinct from 'product_variants'
       or audit_row.before is distinct from p_before
       or audit_row.omni_variant_request is distinct from jsonb_build_object('variants',p_variants,'clear',p_clear) then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed', false, 'audit_id', audit_row.id);
  end if;

  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Checkout changes reserved on variant rows, without taking the product lock.
  -- Lock all owned rows in canonical order before taking the snapshot.
  perform 1 from public.product_variants where product_id = p_product_id order by id for update;
  select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) into current_snapshot
  from public.product_variants v where v.product_id = p_product_id;
  if current_snapshot is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;

  -- An empty list replaces the whole set with nothing, which must be an explicit choice.
  if jsonb_array_length(p_variants) = 0 and not coalesce(p_clear, false) then
    raise exception 'empty_requires_clear' using errcode = '22023';
  end if;

  -- Validate every incoming item before the first write.
  for item in select value from jsonb_array_elements(p_variants) loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'invalid_variant' using errcode = '22023';
    end if;
    for key_name in select jsonb_object_keys(item) loop
      if not (key_name = any(allowed_keys)) then
        raise exception 'unknown_field' using errcode = '22023';
      end if;
    end loop;
    if item ? 'id' then
      item_id := (item->>'id')::uuid;
      if not exists (select 1 from public.product_variants where id = item_id and product_id = p_product_id) then
        raise exception 'not_owned' using errcode = '42501';
      end if;
      if exists (select 1 from public.product_variants
        where id = item_id and reserved > (item->>'stock')::integer) then
        raise exception 'inventory_reserved_stock' using errcode = '22023';
      end if;
      keep_ids := keep_ids || item_id;
    end if;
  end loop;

  -- Refuse to drop any variant that has order history, across the whole product, before writing anything.
  select coalesce(array_agg(v.id), '{}') into dropped_ids
  from public.product_variants v
  where v.product_id = p_product_id and not (v.id = any(keep_ids));
  if exists (select 1 from public.product_variants where id = any(dropped_ids) and reserved > 0) then
    raise exception 'inventory_reserved_stock' using errcode = '22023';
  end if;
  if exists (select 1 from public.order_items oi where oi.variant_id = any(dropped_ids)) then
    raise exception 'variant_has_orders' using errcode = '22023';
  end if;

  -- Owned fields are replaced as a set. A duplicate SKU raises a unique violation, which rolls back the call.
  for item in select value from jsonb_array_elements(p_variants) loop
    if item ? 'id' then
      update public.product_variants v set
        sku = nullif(btrim(item->>'sku'), ''),
        size = nullif(item->>'size', ''),
        color = nullif(item->>'color', ''),
        stock = (item->>'stock')::integer,
        price_cents = (item->>'price_cents')::integer,
        package_id = nullif(item->>'package_id', '')::uuid
      where v.id = (item->>'id')::uuid and v.product_id = p_product_id;
    else
      insert into public.product_variants(product_id, sku, size, color, stock, price_cents, package_id)
      values (p_product_id, nullif(btrim(item->>'sku'), ''), nullif(item->>'size', ''), nullif(item->>'color', ''),
        (item->>'stock')::integer, (item->>'price_cents')::integer, nullif(item->>'package_id', '')::uuid);
    end if;
  end loop;

  -- A concurrent order that lands after the check is caught by the FK (order_items.variant_id ON DELETE RESTRICT).
  begin
    delete from public.product_variants where id = any(dropped_ids);
  exception when foreign_key_violation then
    raise exception 'variant_has_orders' using errcode = '22023';
  end;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) into after_snapshot
  from public.product_variants v where v.product_id = p_product_id;
  if after_snapshot = current_snapshot then
    return jsonb_build_object('changed', false, 'audit_id', null);
  end if;

  insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key, omni_variant_request)
  values (p_actor, 'mcp.' || p_tool, 'product_variants', p_product_id, current_snapshot, after_snapshot, p_key, jsonb_build_object('variants',p_variants,'clear',p_clear))
  returning id into new_audit_id;

  return jsonb_build_object('changed', true, 'audit_id', new_audit_id,
    'variant_count', jsonb_array_length(after_snapshot));
end
$$;

revoke all on function public.confirm_store_variant_set(uuid, uuid, text, jsonb, jsonb, boolean, text)
  from public, anon, authenticated;
grant execute on function public.confirm_store_variant_set(uuid, uuid, text, jsonb, jsonb, boolean, text)
  to service_role;

COMMIT;
