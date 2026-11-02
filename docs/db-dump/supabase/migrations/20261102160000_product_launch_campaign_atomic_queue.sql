-- R028-13 follow-up: serialize this MCP product-launch tool's promo-cap checks,
-- campaign insert, confirmation nonce, and required audit in one transaction.
-- Other promo campaign writers do not call this RPC, so this does not claim a
-- cross-path global cap. Forward-only; never apply manually during traffic.
SET lock_timeout = '8s';

ALTER TABLE public.mcp_confirm_token_uses
  ADD COLUMN IF NOT EXISTS campaign_id uuid;

COMMENT ON COLUMN public.mcp_confirm_token_uses.campaign_id IS
  'Campaign created by an atomic MCP confirmation, when that confirmation queues a campaign.';

CREATE OR REPLACE FUNCTION public.admin_queue_product_launch_campaign(
  p_actor_id uuid,
  p_confirm_nonce text,
  p_product_id uuid,
  p_title text,
  p_body text,
  p_url text,
  p_audience jsonb,
  p_target_segment text,
  p_scheduled_at timestamptz,
  p_reason text,
  p_channels_queued jsonb,
  p_channels_not_queued jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claim_role text;
  v_product public.products%ROWTYPE;
  v_existing public.mcp_confirm_token_uses%ROWTYPE;
  v_campaign public.push_campaigns%ROWTYPE;
  v_audit_id uuid;
  v_recent_promos integer;
BEGIN
  v_claim_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_claim_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_actor_id IS NULL OR NOT coalesce(
    public.has_role(p_actor_id, 'admin'::public.app_role), false
  ) THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_confirm_nonce IS NULL OR p_confirm_nonce !~ '^[A-Za-z0-9_-]{22}$'
     OR p_title IS NULL OR length(btrim(p_title)) = 0 OR length(p_title) > 500
     OR p_body IS NULL OR length(btrim(p_body)) = 0 OR length(p_body) > 500
     OR p_target_segment IS NULL
     OR p_target_segment NOT IN ('all_athletes', 'club_members', 'tier_pro', 'tier_elite')
     OR jsonb_typeof(p_channels_queued) IS DISTINCT FROM 'array'
     OR p_channels_queued <> '["push"]'::jsonb
     OR jsonb_typeof(p_channels_not_queued) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_audience) IS DISTINCT FROM 'object'
     OR p_reason IS NULL OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;
  IF (p_target_segment = 'all_athletes' AND p_audience <> '{"type":"all"}'::jsonb)
     OR (p_target_segment = 'club_members' AND p_audience <> '{"type":"club_members"}'::jsonb)
     OR (p_target_segment = 'tier_pro' AND p_audience <> '{"type":"tiers","tiers":["pro","elite"]}'::jsonb)
     OR (p_target_segment = 'tier_elite' AND p_audience <> '{"type":"tiers","tiers":["elite"]}'::jsonb) THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_AUDIENCE_INVALID' USING ERRCODE = '22023';
  END IF;

  -- Only invocations of this RPC share this lock. Existing campaign creation
  -- paths are intentionally not represented as participating in this cap.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir.product_launch_campaign_cap', 0)
  );

  SELECT * INTO v_existing
  FROM public.mcp_confirm_token_uses
  WHERE nonce = p_confirm_nonce;
  IF FOUND THEN
    IF v_existing.actor_id IS DISTINCT FROM p_actor_id
       OR v_existing.tool IS DISTINCT FROM 'admin_broadcast_product_launch'
       OR v_existing.campaign_id IS NULL THEN
      RAISE EXCEPTION 'PRODUCT_LAUNCH_CONFIRM_TOKEN_USED' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_campaign
    FROM public.push_campaigns
    WHERE id = v_existing.campaign_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'campaign_reconciliation_required',
        'campaign_id', v_existing.campaign_id,
        'message', 'The confirmation was previously recorded, but its campaign row is missing.'
      );
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'campaign_id', v_campaign.id,
      'status', v_campaign.status,
      'scheduled_at', v_campaign.scheduled_at,
      'already_queued', true
    );
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;
  IF NOT FOUND OR v_product.status IS DISTINCT FROM 'published'
     OR v_product.is_active IS DISTINCT FROM true
     OR v_product.catalog_visible IS DISTINCT FROM true
     OR v_product.archived_at IS NOT NULL
     OR v_product.draft_of IS NOT NULL
     OR v_product.slug IS NULL
     OR p_title IS DISTINCT FROM v_product.title || ' — New Drop'
     OR p_url IS DISTINCT FROM '/product/' || v_product.slug THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_PRODUCT_NOT_PUBLISHED' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    SELECT count(*)::integer INTO v_recent_promos
    FROM public.push_campaigns
    WHERE category = 'promos'
      AND is_test = false
      AND status IN ('queued', 'sending', 'sent', 'scheduled')
      AND created_at >= now() - interval '24 hours';
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'PROMO_DAILY_CAP_UNAVAILABLE' USING ERRCODE = 'P0001';
  END;
  IF v_recent_promos >= 1 THEN
    RAISE EXCEPTION 'PROMO_DAILY_CAP_REACHED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.push_campaigns (
    title, body, url, category, status, scheduled_at, audience,
    deep_link_target, created_by, is_test
  ) VALUES (
    p_title,
    p_body,
    p_url,
    'promos',
    CASE WHEN p_scheduled_at IS NULL THEN 'queued' ELSE 'scheduled' END,
    p_scheduled_at,
    p_audience,
    jsonb_build_object('type', 'store', 'id', v_product.id),
    p_actor_id,
    false
  )
  RETURNING * INTO v_campaign;

  BEGIN
    INSERT INTO public.store_audit_log (
      actor, action, entity, entity_id, after
    ) VALUES (
      p_actor_id,
      'store.broadcast_product_launch',
      'products',
      v_product.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'channels_queued', p_channels_queued,
        'channels_not_queued', p_channels_not_queued,
        'target_segment', p_target_segment,
        'scheduled_at', v_campaign.scheduled_at,
        'status', v_campaign.status,
        'reason', p_reason
      )
    ) RETURNING id INTO v_audit_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_AUDIT_WRITE_FAILED' USING ERRCODE = 'P0001';
  END;
  IF v_audit_id IS NULL THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_AUDIT_WRITE_FAILED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool, campaign_id)
  VALUES (p_confirm_nonce, p_actor_id, 'admin_broadcast_product_launch', v_campaign.id);

  RETURN jsonb_build_object(
    'ok', true,
    'campaign_id', v_campaign.id,
    'status', v_campaign.status,
    'scheduled_at', v_campaign.scheduled_at,
    'already_queued', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reconcile_product_launch_campaign_confirmation(
  p_actor_id uuid,
  p_confirm_nonce text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claim_role text;
  v_token public.mcp_confirm_token_uses%ROWTYPE;
  v_campaign public.push_campaigns%ROWTYPE;
  v_audit_after jsonb;
BEGIN
  v_claim_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_claim_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_actor_id IS NULL OR NOT coalesce(
    public.has_role(p_actor_id, 'admin'::public.app_role), false
  ) THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_confirm_nonce IS NULL OR p_confirm_nonce !~ '^[A-Za-z0-9_-]{22}$' THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_CONFIRM_TOKEN_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_token
  FROM public.mcp_confirm_token_uses
  WHERE nonce = p_confirm_nonce;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;
  IF v_token.actor_id IS DISTINCT FROM p_actor_id
     OR v_token.tool IS DISTINCT FROM 'admin_broadcast_product_launch' THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_CONFIRM_TOKEN_USED' USING ERRCODE = '22023';
  END IF;
  IF v_token.campaign_id IS NULL THEN
    RETURN jsonb_build_object(
      'found', true,
      'ok', false,
      'code', 'campaign_reconciliation_required'
    );
  END IF;

  SELECT * INTO v_campaign
  FROM public.push_campaigns
  WHERE id = v_token.campaign_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', true,
      'ok', false,
      'code', 'campaign_reconciliation_required',
      'campaign_id', v_token.campaign_id
    );
  END IF;

  SELECT a.after INTO v_audit_after
  FROM public.store_audit_log a
  WHERE a.actor = p_actor_id
    AND a.action = 'store.broadcast_product_launch'
    AND a.entity_id = (v_campaign.deep_link_target ->> 'id')::uuid
    AND a.after ->> 'campaign_id' = v_campaign.id::text
  ORDER BY a.created_at DESC
  LIMIT 1;
  IF v_audit_after IS NULL THEN
    RETURN jsonb_build_object(
      'found', true,
      'ok', false,
      'code', 'campaign_reconciliation_required',
      'campaign_id', v_campaign.id
    );
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'ok', true,
    'campaign_id', v_campaign.id,
    'status', v_campaign.status,
    'scheduled_at', v_campaign.scheduled_at,
    'channels_queued', v_audit_after -> 'channels_queued',
    'channels_not_queued', v_audit_after -> 'channels_not_queued',
    'target_segment', v_audit_after ->> 'target_segment',
    'already_queued', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_queue_product_launch_campaign(
  uuid, text, uuid, text, text, text, jsonb, text, timestamptz, text, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_queue_product_launch_campaign(
  uuid, text, uuid, text, text, text, jsonb, text, timestamptz, text, jsonb, jsonb
) TO service_role;
REVOKE ALL ON FUNCTION public.admin_reconcile_product_launch_campaign_confirmation(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reconcile_product_launch_campaign_confirmation(uuid, text)
  TO service_role;
