-- OmniCommerce Agent 03 candidate; production apply HOLD for Agent 05.
-- Depends on store_homepage_sections and store_audit_log.idempotency_key.
-- This mutation stages only; it never alters the active Store Version.
SET lock_timeout = '4s';
CREATE OR REPLACE FUNCTION public.confirm_store_homepage_section_edit(
  p_actor uuid, p_section_id uuid, p_expected_updated_at timestamptz,
  p_patch jsonb, p_receipt_key text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = off SET lock_timeout = '4s'
AS $$
DECLARE
  v_before public.store_homepage_sections%ROWTYPE;
  v_after public.store_homepage_sections%ROWTYPE;
  v_prior public.store_audit_log%ROWTYPE;
  v_request jsonb;
  v_receipt uuid;
  v_status text;
  v_publish_at timestamptz;
BEGIN
  IF p_actor IS NULL OR NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false)
     OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false)
     OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN
    RAISE EXCEPTION 'theme_forbidden' USING ERRCODE='42501';
  END IF;
  IF p_section_id IS NULL OR p_expected_updated_at IS NULL OR p_receipt_key IS NULL
    OR p_receipt_key !~ '^theme-section:[0-9a-f]{64}$'
    OR p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' OR p_patch = '{}'::jsonb
    OR octet_length(p_patch::text) > 32768 THEN
    RAISE EXCEPTION 'theme_invalid_patch' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_patch) AS k(key)
    WHERE key NOT IN ('title','sort','kind','payload','status','publish_at'))
    OR (p_patch ? 'payload' AND jsonb_typeof(p_patch->'payload') <> 'object')
    OR (p_patch ? 'status' AND coalesce(p_patch->>'status','') NOT IN ('draft','scheduled','archived'))
    OR (p_patch ? 'sort' AND (p_patch->>'sort')::integer NOT BETWEEN 0 AND 9999)
    OR (p_patch ? 'title' AND length(coalesce(p_patch->>'title','')) > 120) THEN
    RAISE EXCEPTION 'theme_invalid_patch' USING ERRCODE='22023';
  END IF;
  v_request := jsonb_build_object('expected_updated_at',p_expected_updated_at,'patch',p_patch);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_receipt_key,0));
  SELECT * INTO v_prior FROM public.store_audit_log WHERE idempotency_key=p_receipt_key;
  IF FOUND THEN
    IF v_prior.actor IS DISTINCT FROM p_actor OR v_prior.entity_id IS DISTINCT FROM p_section_id
       OR v_prior.action IS DISTINCT FROM 'mcp.theme_section_edit'
       OR v_prior.after->'request' IS DISTINCT FROM v_request THEN
      RAISE EXCEPTION 'theme_idempotency_conflict' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('changed',false,'replayed',true,'audit_id',v_prior.id,'section',v_prior.after->'section');
  END IF;
  SELECT * INTO v_before FROM public.store_homepage_sections WHERE id=p_section_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'theme_not_found' USING ERRCODE='P0002'; END IF;
  IF v_before.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'theme_stale_preview' USING ERRCODE='40001';
  END IF;
  v_status := coalesce(p_patch->>'status',CASE WHEN v_before.status='published' THEN 'draft' ELSE v_before.status::text END);
  v_publish_at := CASE WHEN p_patch ? 'publish_at' THEN (p_patch->>'publish_at')::timestamptz ELSE v_before.publish_at END;
  IF v_status='scheduled' AND v_publish_at IS NULL THEN
    RAISE EXCEPTION 'theme_schedule_required' USING ERRCODE='22023';
  END IF;
  UPDATE public.store_homepage_sections SET
    title=CASE WHEN p_patch ? 'title' THEN p_patch->>'title' ELSE v_before.title END,
    kind=coalesce(p_patch->>'kind',v_before.kind::text)::public.store_section_kind,
    sort=coalesce((p_patch->>'sort')::integer,v_before.sort),
    payload=CASE WHEN p_patch ? 'payload' THEN p_patch->'payload' ELSE v_before.payload END,
    status=v_status::public.store_entity_status,
    publish_at=v_publish_at,
    updated_at=clock_timestamp()
  WHERE id=p_section_id RETURNING * INTO v_after;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key)
  VALUES(p_actor,'mcp.theme_section_edit','store_homepage_sections',p_section_id,to_jsonb(v_before),
    jsonb_build_object('section',to_jsonb(v_after),'request',v_request),p_receipt_key)
  RETURNING id INTO v_receipt;
  RETURN jsonb_build_object('changed',true,'replayed',false,'audit_id',v_receipt,'section',to_jsonb(v_after));
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_store_homepage_section_edit(uuid,uuid,timestamptz,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_store_homepage_section_edit(uuid,uuid,timestamptz,jsonb,text) TO service_role;
RESET lock_timeout;
