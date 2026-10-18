-- 021 T044 / FR-029 — link and unlink a package on named variants, with one durable audit row per change.
-- Owner decision 2026-10-19: link sets product_variants.package_id for variants of this product, to a package of this
-- product. Unlink sets it to null, and is refused on a product that requires a package. Forward-only. Owner applies after
-- Phase C with lock_timeout <= 8 s (OD-3). Service role only; the caller passes the verified staff actor.
set lock_timeout = '8s';

-- The variant/package pairs the preview was computed on, ordered by variant id.
create or replace function public.product_variant_package_snapshot(p_product_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', v.id, 'package_id', v.package_id) order by v.id),
    '[]'::jsonb)
  from public.product_variants v
  where v.product_id = p_product_id
$$;

revoke all on function public.product_variant_package_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.product_variant_package_snapshot(uuid) to service_role;

create or replace function public.confirm_store_variant_packages(
  p_product_id uuid,
  p_actor uuid,
  p_action text,
  p_before jsonb,
  p_change jsonb,
  p_key text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  audit_row public.store_audit_log%rowtype;
  prod public.products%rowtype;
  current_snapshot jsonb;
  target_ids uuid[];
  target_package uuid;
  owned_count integer;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action not in ('link', 'unlink') then
    raise exception 'unknown_action' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256
     or jsonb_typeof(p_change) <> 'object' or jsonb_typeof(p_before) <> 'array' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.store_manage_product_packages.' || p_action then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed', false, 'audit_id', audit_row.id);
  end if;

  select * into prod from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  current_snapshot := public.product_variant_package_snapshot(p_product_id);
  if current_snapshot is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;

  if jsonb_typeof(p_change->'variant_ids') <> 'array' or jsonb_array_length(p_change->'variant_ids') = 0 then
    raise exception 'no_variants' using errcode = '22023';
  end if;
  select array_agg(x::uuid) into target_ids from jsonb_array_elements_text(p_change->'variant_ids') x;
  -- Every named variant must belong to this product (a foreign id is refused, not skipped).
  select count(*) into owned_count from public.product_variants v
   where v.id = any(target_ids) and v.product_id = p_product_id;
  if owned_count <> array_length(target_ids, 1) then
    raise exception 'not_owned' using errcode = '22023';
  end if;

  if p_action = 'link' then
    target_package := (p_change->>'package_id')::uuid;
    if not exists (select 1 from public.product_packages k where k.id = target_package and k.product_id = p_product_id) then
      raise exception 'not_owned' using errcode = '22023';
    end if;
    update public.product_variants set package_id = target_package
     where id = any(target_ids) and product_id = p_product_id;
  else
    -- A product that requires a package keeps one on every variant, so unlink is refused there.
    if prod.requires_package then
      raise exception 'requires_package' using errcode = '22023';
    end if;
    update public.product_variants set package_id = null
     where id = any(target_ids) and product_id = p_product_id;
  end if;

  -- The single audit row for this change, in the same transaction. A failed insert rolls the change back.
  insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key)
  values (
    p_actor,
    'mcp.store_manage_product_packages.' || p_action,
    'products',
    p_product_id,
    p_before,
    jsonb_build_object('via', 'mcp', 'change', p_change),
    p_key
  )
  returning * into audit_row;
  return jsonb_build_object('changed', true, 'audit_id', audit_row.id);
end $$;

revoke all on function public.confirm_store_variant_packages(uuid, uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.confirm_store_variant_packages(uuid, uuid, text, jsonb, jsonb, text) to service_role;
