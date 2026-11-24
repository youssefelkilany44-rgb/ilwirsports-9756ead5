-- Spec038 forward-only visibility intent fence. Requires reserved 20261124224200. Agent05 reserves and applies.
BEGIN;
SET LOCAL lock_timeout='8s';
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
  stored_patch jsonb;
  archive_request boolean;
  draft_patch constant jsonb := '{"is_active":false,"status":"draft","catalog_visible":false}'::jsonb;
  restore_patch jsonb;
begin
  if p_actor is null or not coalesce(public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager'),false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool is null or p_tool not in ('store_update_product_draft','store_update_live_product','store_manage_product_media','store_set_product_active') then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256 or jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_before) is distinct from 'object' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  archive_request := p_tool='store_set_product_active' AND p_patch->>'status'='archived';
  IF archive_request AND p_patch IS DISTINCT FROM '{"is_active":false,"status":"archived","catalog_visible":false}'::jsonb THEN
    RAISE EXCEPTION 'archive_timestamp_server_owned' USING ERRCODE='22023';
  END IF;
  -- Existing generic mutation, delete, variants, images and packages all take the operation-key lock before product rows.
  -- The audit trigger only inserts the audit row; it does not reacquire operation-key locks.
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    stored_patch := audit_row.omni_product_request;
    IF archive_request AND (jsonb_typeof(audit_row.after->'archived_at') IS DISTINCT FROM 'string'
      OR audit_row.after->>'status' IS DISTINCT FROM 'archived'
      OR audit_row.after->'is_active' IS DISTINCT FROM 'false'::jsonb
      OR audit_row.after->'catalog_visible' IS DISTINCT FROM 'false'::jsonb) THEN
      RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='22023';
    END IF;
    -- Compatibility for an already committed pre-fix archive receipt only.
    -- Never accept a new caller-supplied timestamp; legacy proof must match
    -- the actual archived_at in the immutable receipt.
    IF archive_request AND stored_patch ? 'archived_at' THEN
      BEGIN
        IF jsonb_typeof(stored_patch->'archived_at') IS DISTINCT FROM 'string'
           OR (stored_patch->>'archived_at')::timestamptz IS DISTINCT FROM (audit_row.after->>'archived_at')::timestamptz THEN
          RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='22023';
        END IF;
      EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
        RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='22023';
      END;
      stored_patch := stored_patch-'archived_at';
    END IF;
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool
       or audit_row.entity is distinct from 'products'
       or audit_row.before is distinct from p_before
       or stored_patch is distinct from original_patch then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed',false,'audit_id',audit_row.id);
  end if;
  select * into current_row from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if to_jsonb(current_row) is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;
  -- New visibility writes may never publish or edit arbitrary metadata.
  -- Exact legacy replay was already handled above, before current-state checks.
  IF p_tool='store_set_product_active' AND NOT archive_request THEN
    IF current_row.status='archived' THEN
      restore_patch := draft_patch || '{"archived_at":null}'::jsonb;
      IF EXISTS(SELECT 1 FROM public.products WHERE slug=current_row.slug AND id<>p_product_id) THEN
        restore_patch := restore_patch || jsonb_build_object('slug',current_row.slug||'-'||left(p_product_id::text,6));
      END IF;
      IF original_patch IS DISTINCT FROM restore_patch THEN
        RAISE EXCEPTION 'restore_required' USING ERRCODE='22023';
      END IF;
    ELSE
      IF current_row.archived_at IS NOT NULL OR original_patch IS DISTINCT FROM draft_patch THEN
        RAISE EXCEPTION 'invalid_visibility_intent' USING ERRCODE='22023';
      END IF;
    END IF;
  END IF;
  -- The first committer creates the timestamp AFTER acquiring the operation
  -- and product locks. Repeated archive with a valid stamp stays a no-op.
  IF archive_request AND (current_row.status IS DISTINCT FROM 'archived' OR current_row.archived_at IS NULL) THEN
    p_patch := p_patch || jsonb_build_object('archived_at',clock_timestamp());
  END IF;
  for field_name in select jsonb_object_keys(p_patch) loop
    if field_name in ('id','created_at','updated_at','version_id','draft_of','payment_rails')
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
  BEGIN
    execute format('update public.products p set %s from jsonb_populate_record(null::public.products, $1) incoming where p.id=$2', assignments)
      using p_patch, p_product_id;
  EXCEPTION WHEN unique_violation THEN
    IF p_tool='store_set_product_active' AND current_row.status='archived' AND NOT archive_request THEN
      RAISE EXCEPTION 'stale_preview' USING ERRCODE='40001';
    END IF;
    RAISE;
  END;
  perform set_config('ilwir.store_mutation', coalesce(old_operation,''), true);
  select * into audit_row from public.store_audit_log where idempotency_key=p_key;
  if not found then raise exception 'audit_missing'; end if;
  update public.store_audit_log set omni_product_request=original_patch where id=audit_row.id;
  return jsonb_build_object('changed',true,'audit_id',audit_row.id);
end $$;
revoke all on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text) to service_role;

COMMIT;
