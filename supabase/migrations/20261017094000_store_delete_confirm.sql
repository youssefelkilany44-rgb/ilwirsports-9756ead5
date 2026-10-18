-- 021 T039 / PIP 08-03, 08-06 — confirmed safe delete for the MCP preview/confirm protocol.
-- Forward-only and idempotent. Owner applies after the 20261017092000 safe-delete migration (lock_timeout 8s).
-- One transaction: staff re-check, stale-preview refusal, durable idempotency key and exactly ONE audit
-- row. The audit row is written by the existing products trigger (log_store_change) from the operation
-- envelope, so no second row can be added by a wrapper. Executable by service_role only.
set lock_timeout = '8s';

create or replace function public.confirm_store_product_delete(
  p_product_id uuid,
  p_actor uuid,
  p_tool text,
  p_before jsonb,
  p_key text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_row public.products%rowtype;
  audit_row public.store_audit_log%rowtype;
  old_operation text;
begin
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool <> 'store_delete_product' then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256 or jsonb_typeof(p_before) <> 'object' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;

  -- Per-key lock serializes retries that race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('outcome', 'deleted', 'changed', false, 'audit_id', audit_row.id);
  end if;

  select * into current_row from public.products where id = p_product_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found', 'changed', false, 'audit_id', null);
  end if;
  if to_jsonb(current_row) is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;

  -- Whole-product history check, no sample cap. A late order is still caught by the FK backstop below.
  if exists (
    select 1 from public.order_items oi
    join public.product_variants v on v.id = oi.variant_id
    where v.product_id = p_product_id
  ) then
    return jsonb_build_object('outcome', 'has_orders', 'changed', false, 'audit_id', null);
  end if;

  old_operation := current_setting('ilwir.store_mutation', true);
  perform set_config('ilwir.store_mutation', jsonb_build_object('product_id', p_product_id,
    'actor', p_actor, 'action', 'mcp.' || p_tool, 'idempotency_key', p_key)::text, true);
  begin
    delete from public.products where id = p_product_id;
  exception when foreign_key_violation then
    perform set_config('ilwir.store_mutation', coalesce(old_operation, ''), true);
    return jsonb_build_object('outcome', 'has_orders', 'changed', false, 'audit_id', null);
  end;
  perform set_config('ilwir.store_mutation', coalesce(old_operation, ''), true);

  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if not found then raise exception 'audit_missing'; end if;
  return jsonb_build_object('outcome', 'deleted', 'changed', true, 'audit_id', audit_row.id);
end
$$;

revoke all on function public.confirm_store_product_delete(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.confirm_store_product_delete(uuid, uuid, text, jsonb, text) to service_role;
