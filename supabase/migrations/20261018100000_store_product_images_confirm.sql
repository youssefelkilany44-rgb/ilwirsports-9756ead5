-- 021 converge T068 / FR-030 — product photo-row actions on the preview/confirm protocol, one durable audit row per change.
-- Forward-only. Owner applies after Phase C with lock_timeout <= 8s (OD-3). Service role only; the caller passes the
-- verified staff actor, because server callers have auth.uid() = NULL.
set lock_timeout = '8s';

-- The image snapshot the preview was computed on. Ordered by position then id, so the same rows always give the same
-- JSON. Used both by the confirm (stale check) and by the authority when it computes the diff hash.
create or replace function public.product_image_snapshot(p_product_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', i.id, 'url', i.url, 'alt', i.alt, 'position', i."position")
              order by i."position", i.id),
    '[]'::jsonb)
  from public.product_images i
  where i.product_id = p_product_id
$$;

revoke all on function public.product_image_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.product_image_snapshot(uuid) to service_role;

create or replace function public.confirm_store_product_images(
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
  current_count integer;
  order_count integer;
  target_id uuid;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action not in ('add', 'remove', 'set_alt', 'reorder', 'make_primary') then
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
       or audit_row.action is distinct from 'mcp.store_manage_product_media.' || p_action then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed', false, 'audit_id', audit_row.id);
  end if;

  select * into prod from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  current_snapshot := public.product_image_snapshot(p_product_id);
  if current_snapshot is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;
  current_count := jsonb_array_length(current_snapshot);

  if p_action = 'add' then
    insert into public.product_images(product_id, url, alt, "position")
    values (
      p_product_id,
      p_change->>'url',
      p_change->>'alt',
      coalesce((select max(i."position") from public.product_images i where i.product_id = p_product_id), -1) + 1
    );

  elsif p_action = 'remove' then
    target_id := (p_change->>'image_id')::uuid;
    if not exists (select 1 from jsonb_array_elements(current_snapshot) e where (e->>'id')::uuid = target_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    -- A live product never loses its last photo (catalog truth), checked against the locked count.
    if prod.is_active and current_count <= 1 then
      raise exception 'last_live_image' using errcode = '22023';
    end if;
    delete from public.product_images where id = target_id and product_id = p_product_id;

  elsif p_action = 'set_alt' then
    target_id := (p_change->>'image_id')::uuid;
    if not exists (select 1 from jsonb_array_elements(current_snapshot) e where (e->>'id')::uuid = target_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    update public.product_images set alt = p_change->>'alt' where id = target_id and product_id = p_product_id;

  elsif p_action = 'make_primary' then
    target_id := (p_change->>'image_id')::uuid;
    if not exists (select 1 from jsonb_array_elements(current_snapshot) e where (e->>'id')::uuid = target_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    -- The target takes position 0; every other photo keeps its relative order.
    update public.product_images p
       set "position" = x.rn
      from (
        select i.id, row_number() over (order by case when i.id = target_id then 0 else 1 end, i."position", i.id) - 1 as rn
        from public.product_images i
        where i.product_id = p_product_id
      ) x
     where p.id = x.id;

  else -- reorder: p_change.order must list every current photo exactly once.
    if jsonb_typeof(p_change->'order') <> 'array' then
      raise exception 'bad_order' using errcode = '22023';
    end if;
    order_count := jsonb_array_length(p_change->'order');
    if order_count <> current_count
       or (select count(distinct o) from jsonb_array_elements_text(p_change->'order') o) <> current_count
       or (select count(*) from jsonb_array_elements_text(p_change->'order') o
           where o in (select e->>'id' from jsonb_array_elements(current_snapshot) e)) <> current_count then
      raise exception 'bad_order' using errcode = '22023';
    end if;
    for i in 0 .. current_count - 1 loop
      update public.product_images set "position" = i
       where id = (p_change->'order'->>i)::uuid and product_id = p_product_id;
    end loop;
  end if;

  -- The single audit row for this change, in the same transaction as the write. A failed insert rolls the write back.
  insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key)
  values (
    p_actor,
    'mcp.store_manage_product_media.' || p_action,
    'products',
    p_product_id,
    p_before,
    jsonb_build_object('via', 'mcp', 'change', p_change),
    p_key
  )
  returning * into audit_row;
  return jsonb_build_object('changed', true, 'audit_id', audit_row.id);
end $$;

revoke all on function public.confirm_store_product_images(uuid, uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.confirm_store_product_images(uuid, uuid, text, jsonb, jsonb, text) to service_role;
