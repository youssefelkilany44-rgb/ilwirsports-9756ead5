-- Agent04 R10 candidate. Agent05 assigns the forward migration version.
-- Requires 20261102160000_product_launch_campaign_atomic_queue.sql, current
-- push-delivery-receipts.sql and push-campaign-approval.sql. No activation here.
-- Producer confirmations authorize an audited draft only; canonical approval
-- owns frozen recipients, sendable states, policy and all dispatch reservations.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.omni_mcp_push_draft_receipts (
  nonce text PRIMARY KEY REFERENCES public.mcp_confirm_token_uses(nonce) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  tool text NOT NULL CHECK (tool IN ('admin_send_promo_campaign','admin_broadcast_product_launch')),
  campaign_id uuid NOT NULL UNIQUE REFERENCES public.push_campaigns(id) ON DELETE RESTRICT,
  audit_id uuid NOT NULL UNIQUE REFERENCES public.store_audit_log(id) ON DELETE RESTRICT,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  intent_fingerprint text NOT NULL CHECK (intent_fingerprint ~ '^[a-f0-9]{64}$'),
  created_payload jsonb NOT NULL CHECK (jsonb_typeof(created_payload) = 'object'),
  source_product_id uuid,
  source_snapshot jsonb,
  target_segment text,
  channels_not_queued jsonb NOT NULL CHECK (jsonb_typeof(channels_not_queued) = 'array'),
  reason text NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((tool = 'admin_send_promo_campaign' AND source_product_id IS NULL AND source_snapshot IS NULL AND target_segment IS NULL)
    OR (tool = 'admin_broadcast_product_launch' AND source_product_id IS NOT NULL AND source_snapshot IS NOT NULL
      AND jsonb_typeof(source_snapshot) = 'object' AND target_segment IN ('all_athletes','club_members','tier_pro','tier_elite')))
);
CREATE TABLE public.omni_mcp_product_launch_admissions (
  campaign_id uuid PRIMARY KEY REFERENCES public.omni_mcp_push_draft_receipts(campaign_id) ON DELETE RESTRICT,
  approval_campaign_id uuid NOT NULL UNIQUE REFERENCES public.omni_push_campaign_approvals(campaign_id) ON DELETE RESTRICT,
  admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (approval_campaign_id = campaign_id)
);
ALTER TABLE public.omni_mcp_push_draft_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_mcp_product_launch_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_mcp_push_draft_receipts, public.omni_mcp_product_launch_admissions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.omni_mcp_push_draft_receipts, public.omni_mcp_product_launch_admissions TO service_role;

CREATE FUNCTION public.omni_mcp_push_draft_evidence_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'mcp_push_draft_evidence_immutable'; END;
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_push_draft_evidence_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER omni_mcp_push_draft_evidence_guard BEFORE UPDATE OR DELETE ON public.omni_mcp_push_draft_receipts
  FOR EACH ROW EXECUTE FUNCTION public.omni_mcp_push_draft_evidence_guard();
CREATE TRIGGER omni_mcp_product_launch_admission_guard BEFORE UPDATE OR DELETE ON public.omni_mcp_product_launch_admissions
  FOR EACH ROW EXECUTE FUNCTION public.omni_mcp_push_draft_evidence_guard();

-- A stable projection of the actual owning product, not a client publication claim.
CREATE FUNCTION public.omni_mcp_product_launch_source(p public.products) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object('id',p.id,'title',p.title,'slug',p.slug,'price_cents',p.price_cents,'currency',p.currency,
    'status',p.status,'is_active',p.is_active,'catalog_visible',p.catalog_visible,'archived_at',p.archived_at,'draft_of',p.draft_of)
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_product_launch_source(public.products) FROM PUBLIC, anon, authenticated, service_role;

-- The legacy admission scope observes all active non-test promos. New launch
-- drafts reserve that scope, and later approvals refresh it to actual admission
-- time. No per-recipient delivery cap or reservation is consumed here.
CREATE FUNCTION public.omni_mcp_product_launch_cap_count(p_exclude uuid DEFAULT NULL) RETURNS bigint
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  WITH horizon AS MATERIALIZED (SELECT clock_timestamp() AS now_at)
  SELECT count(*) FROM public.push_campaigns c CROSS JOIN horizon
  LEFT JOIN public.omni_mcp_push_draft_receipts r ON r.campaign_id = c.id
  LEFT JOIN public.omni_mcp_product_launch_admissions a ON a.campaign_id = c.id
  WHERE c.id IS DISTINCT FROM p_exclude AND c.category = 'promos' AND c.is_test = false
    AND ((c.status IN ('queued','sending','sent','scheduled')
      AND greatest(c.created_at,a.admitted_at) >= horizon.now_at - interval '24 hours')
      OR (c.status = 'draft' AND r.tool = 'admin_broadcast_product_launch'
        AND r.created_at >= horizon.now_at - interval '24 hours'))
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_product_launch_cap_count(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.omni_preview_mcp_product_launch_cap(p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n bigint;
BEGIN
  PERFORM public.omni_push_approval_assert_admin(p_actor);
  BEGIN n := public.omni_mcp_product_launch_cap_count(NULL);
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'mcp_product_launch_cap_unavailable'; END;
  RETURN jsonb_build_object('recent_campaigns',n,'limit',1);
END;
$$;
REVOKE ALL ON FUNCTION public.omni_preview_mcp_product_launch_cap(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omni_preview_mcp_product_launch_cap(uuid) TO service_role;

CREATE FUNCTION public.omni_get_mcp_push_draft(
  p_actor uuid, p_tool text, p_nonce text, p_fingerprint text, p_intent_fingerprint text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.omni_mcp_push_draft_receipts; c public.push_campaigns; n public.mcp_confirm_token_uses;
BEGIN
  PERFORM public.omni_push_approval_assert_admin(p_actor);
  IF p_tool IS NULL OR p_tool NOT IN ('admin_send_promo_campaign','admin_broadcast_product_launch')
    OR p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{22}$'
    OR p_fingerprint IS NULL OR p_fingerprint !~ '^[a-f0-9]{64}$'
    OR p_intent_fingerprint IS NULL OR p_intent_fingerprint !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'mcp_push_draft_input_invalid';
  END IF;
  SELECT * INTO r FROM public.omni_mcp_push_draft_receipts WHERE nonce = p_nonce;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.mcp_confirm_token_uses WHERE nonce = p_nonce) THEN
      RAISE EXCEPTION 'mcp_push_draft_token_used';
    END IF;
    RETURN NULL;
  END IF;
  IF r.actor_id IS DISTINCT FROM p_actor OR r.tool IS DISTINCT FROM p_tool
    OR r.fingerprint IS DISTINCT FROM p_fingerprint OR r.intent_fingerprint IS DISTINCT FROM p_intent_fingerprint THEN
    RAISE EXCEPTION 'mcp_push_draft_replay_mismatch';
  END IF;
  SELECT * INTO n FROM public.mcp_confirm_token_uses WHERE nonce = r.nonce;
  IF NOT FOUND OR n.actor_id IS DISTINCT FROM r.actor_id OR n.tool IS DISTINCT FROM r.tool OR n.campaign_id IS DISTINCT FROM r.campaign_id THEN
    RAISE EXCEPTION 'mcp_push_draft_receipt_unavailable';
  END IF;
  SELECT * INTO c FROM public.push_campaigns WHERE id = r.campaign_id;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.store_audit_log a WHERE a.id = r.audit_id AND a.actor = r.actor_id
      AND a.action = CASE WHEN r.tool = 'admin_broadcast_product_launch' THEN 'store.product_launch_draft_saved' ELSE 'campaign.promo_draft_saved' END
      AND a.after->>'campaign_id' = r.campaign_id::text AND a.after->>'fingerprint' = r.fingerprint
      AND a.after->>'confirmation_scope' = 'save_draft_only'
  ) THEN RAISE EXCEPTION 'mcp_push_draft_receipt_unavailable'; END IF;
  RETURN jsonb_build_object('campaign_id',c.id,'campaign_status',c.status,'scheduled_at',c.scheduled_at,
    'requested_scheduled_at',r.created_payload->'scheduled_at','audit_id',r.audit_id,'fingerprint',r.fingerprint,
    'intent_fingerprint',r.intent_fingerprint,'source_product_id',r.source_product_id,
    'channels_not_queued',r.channels_not_queued,'target_segment',r.target_segment,'reason',r.reason,'replayed',true);
END;
$$;
REVOKE ALL ON FUNCTION public.omni_get_mcp_push_draft(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omni_get_mcp_push_draft(uuid,text,text,text,text) TO service_role;

CREATE FUNCTION public.omni_save_mcp_push_draft(
  p_actor uuid, p_tool text, p_nonce text, p_fingerprint text, p_intent_fingerprint text,
  p_payload jsonb, p_source_product_id uuid, p_source_snapshot jsonb,
  p_target_segment text, p_channels_not_queued jsonb, p_reason text, p_trace_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.omni_mcp_push_draft_receipts; c public.push_campaigns; p public.products;
  current_source jsonb; expected_audience jsonb; audit uuid; requested_at timestamptz; audience_count integer;
BEGIN
  PERFORM public.omni_push_approval_assert_admin(p_actor);
  IF p_tool IS NULL OR p_tool NOT IN ('admin_send_promo_campaign','admin_broadcast_product_launch')
    OR p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{22}$'
    OR p_fingerprint IS NULL OR p_fingerprint !~ '^[a-f0-9]{64}$'
    OR p_intent_fingerprint IS NULL OR p_intent_fingerprint !~ '^[a-f0-9]{64}$'
    OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 500
    OR p_trace_id IS NULL OR length(p_trace_id) NOT BETWEEN 1 AND 120
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR (p_payload - ARRAY['title','body','url','icon_url','image_url','audience','category','deep_link_target','is_test','created_by','scheduled_at']) <> '{}'::jsonb
    OR NOT (p_payload ?& ARRAY['title','body','url','icon_url','image_url','audience','category','deep_link_target','is_test','created_by','scheduled_at'])
    OR jsonb_typeof(p_payload->'title') IS DISTINCT FROM 'string'
    OR length(btrim(p_payload->>'title')) < 1 OR length(p_payload->>'title') > 80 OR p_payload->>'title' ~ E'[\r\n]'
    OR jsonb_typeof(p_payload->'body') IS DISTINCT FROM 'string' OR length(btrim(p_payload->>'body')) < 1 OR length(p_payload->>'body') > 240
    OR p_payload->>'category' IS DISTINCT FROM 'promos' OR p_payload->'is_test' IS DISTINCT FROM 'false'::jsonb
    OR p_payload->>'created_by' IS DISTINCT FROM p_actor::text
    OR p_payload->'icon_url' IS DISTINCT FROM 'null'::jsonb OR p_payload->'image_url' IS DISTINCT FROM 'null'::jsonb
    OR jsonb_typeof(p_payload->'audience') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_channels_not_queued) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'mcp_push_draft_input_invalid';
  END IF;
  IF jsonb_array_length(p_channels_not_queued) > 3 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_channels_not_queued) e
    WHERE jsonb_typeof(e) <> 'string' OR e #>> '{}' NOT IN ('email','in_app','whatsapp')
  ) OR (SELECT count(DISTINCT e) FROM jsonb_array_elements(p_channels_not_queued) e) <> jsonb_array_length(p_channels_not_queued) THEN
    RAISE EXCEPTION 'mcp_push_draft_input_invalid';
  END IF;
  IF p_payload->'url' IS DISTINCT FROM 'null'::jsonb AND (
    jsonb_typeof(p_payload->'url') IS DISTINCT FROM 'string' OR length(p_payload->>'url') > 500
    OR p_payload->>'url' !~ '^(https://ilwirsports[.]app/|/[^/])'
    OR p_payload->>'url' ~ '[[:space:]\\<>"'']'
  ) THEN RAISE EXCEPTION 'mcp_push_draft_input_invalid'; END IF;
  IF p_payload->'scheduled_at' IS DISTINCT FROM 'null'::jsonb THEN
    IF jsonb_typeof(p_payload->'scheduled_at') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'mcp_push_draft_input_invalid'; END IF;
    BEGIN requested_at := (p_payload->>'scheduled_at')::timestamptz;
    EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'mcp_push_draft_schedule_invalid'; END;
  END IF;
  -- This nonce lock serializes same-token retries. The existing unique ledger is
  -- still authoritative against other tools using a different advisory key.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.mcp_push_draft:' || p_nonce,0));
  SELECT * INTO r FROM public.omni_mcp_push_draft_receipts WHERE nonce = p_nonce;
  IF FOUND THEN
    IF r.created_payload IS DISTINCT FROM p_payload OR r.source_product_id IS DISTINCT FROM p_source_product_id
      OR r.source_snapshot IS DISTINCT FROM p_source_snapshot OR r.target_segment IS DISTINCT FROM p_target_segment
      OR r.channels_not_queued IS DISTINCT FROM p_channels_not_queued OR r.reason IS DISTINCT FROM p_reason THEN
      RAISE EXCEPTION 'mcp_push_draft_replay_mismatch';
    END IF;
    RETURN public.omni_get_mcp_push_draft(p_actor,p_tool,p_nonce,p_fingerprint,p_intent_fingerprint);
  END IF;
  IF EXISTS (SELECT 1 FROM public.mcp_confirm_token_uses WHERE nonce = p_nonce) THEN RAISE EXCEPTION 'mcp_push_draft_token_used'; END IF;
  IF requested_at IS NOT NULL AND (requested_at < clock_timestamp()+interval '30 seconds' OR requested_at > clock_timestamp()+interval '90 days') THEN
    RAISE EXCEPTION 'mcp_push_draft_schedule_invalid';
  END IF;
  IF p_tool = 'admin_broadcast_product_launch' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.product_launch_campaign_cap',0));
    SELECT * INTO p FROM public.products WHERE id = p_source_product_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'mcp_product_launch_source_invalid'; END IF;
    current_source := public.omni_mcp_product_launch_source(p);
    IF p.status IS DISTINCT FROM 'published' OR p.is_active IS DISTINCT FROM true OR p.catalog_visible IS DISTINCT FROM true
      OR p.archived_at IS NOT NULL OR p.draft_of IS NOT NULL OR nullif(btrim(p.slug),'') IS NULL
      OR nullif(btrim(p.title),'') IS NULL OR p.price_cents IS NULL OR p.price_cents < 0
      OR p.price_cents > 9007199254740991 OR p.currency IS NULL OR p.currency NOT IN ('MYR','SGD','USD') THEN
      RAISE EXCEPTION 'mcp_product_launch_source_invalid';
    END IF;
    IF current_source IS DISTINCT FROM p_source_snapshot THEN RAISE EXCEPTION 'mcp_product_launch_source_changed'; END IF;
    expected_audience := CASE p_target_segment
      WHEN 'all_athletes' THEN '{"type":"all"}'::jsonb WHEN 'club_members' THEN '{"type":"club_members"}'::jsonb
      WHEN 'tier_pro' THEN '{"type":"tiers","tiers":["pro","elite"]}'::jsonb WHEN 'tier_elite' THEN '{"type":"tiers","tiers":["elite"]}'::jsonb ELSE NULL END;
    IF expected_audience IS NULL OR p_payload->'audience' IS DISTINCT FROM expected_audience
      OR p_payload->>'title' IS DISTINCT FROM p.title || ' — New Drop'
      OR p_payload->>'url' IS DISTINCT FROM '/product/' || p.slug
      OR p_payload->'deep_link_target' IS DISTINCT FROM jsonb_build_object('type','store','id',p.id) THEN
      RAISE EXCEPTION 'mcp_push_draft_input_invalid';
    END IF;
    BEGIN
      IF public.omni_mcp_product_launch_cap_count(NULL) >= 1 THEN RAISE EXCEPTION 'mcp_product_launch_cap_reached'; END IF;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM = 'mcp_product_launch_cap_reached' THEN RAISE; END IF;
      RAISE EXCEPTION 'mcp_product_launch_cap_unavailable';
    END;
  ELSIF p_source_product_id IS NOT NULL OR p_source_snapshot IS NOT NULL OR p_target_segment IS NOT NULL
    OR p_channels_not_queued <> '[]'::jsonb
    OR p_payload->'deep_link_target' IS DISTINCT FROM '{"type":"store","id":null}'::jsonb THEN
    RAISE EXCEPTION 'mcp_push_draft_input_invalid';
  END IF;
  -- Validate the existing canonical selector without freezing an audience or
  -- reserving any contact. Dispatch approval performs its own complete snapshot.
  SELECT count(*)::integer INTO audience_count FROM (
    SELECT DISTINCT uid FROM public.push_campaign_audience_users(p_payload->'audience') a(uid) LIMIT 5001
  ) bounded;
  IF audience_count > 5000 THEN RAISE EXCEPTION 'mcp_push_draft_audience_over_5000'; END IF;
  INSERT INTO public.push_campaigns(title,body,url,icon_url,image_url,audience,category,deep_link_target,is_test,scheduled_at,created_by,status)
  VALUES (p_payload->>'title',p_payload->>'body',p_payload->>'url',NULL,NULL,p_payload->'audience','promos',
    p_payload->'deep_link_target',false,requested_at,p_actor,'draft') RETURNING * INTO c;
  BEGIN
    INSERT INTO public.store_audit_log(actor,action,entity,entity_id,after)
    VALUES (p_actor,CASE WHEN p_tool = 'admin_broadcast_product_launch' THEN 'store.product_launch_draft_saved' ELSE 'campaign.promo_draft_saved' END,
      CASE WHEN p_source_product_id IS NULL THEN 'push_campaigns' ELSE 'products' END,coalesce(p_source_product_id,c.id),
      jsonb_build_object('tool',p_tool,'campaign_id',c.id,'fingerprint',p_fingerprint,'intent_fingerprint',p_intent_fingerprint,
        'confirmation_scope','save_draft_only','status','draft','channels_queued','[]'::jsonb,'channels_not_queued',p_channels_not_queued,
        'target_segment',p_target_segment,'source_product_id',p_source_product_id,'source_snapshot',p_source_snapshot,
        'payload',p_payload,'reason',p_reason,'trace_id',p_trace_id)) RETURNING id INTO audit;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'mcp_push_draft_audit_failed'; END;
  IF audit IS NULL THEN RAISE EXCEPTION 'mcp_push_draft_audit_failed'; END IF;
  INSERT INTO public.mcp_confirm_token_uses(nonce,actor_id,tool,campaign_id) VALUES (p_nonce,p_actor,p_tool,c.id);
  INSERT INTO public.omni_mcp_push_draft_receipts(nonce,actor_id,tool,campaign_id,audit_id,fingerprint,intent_fingerprint,
    created_payload,source_product_id,source_snapshot,target_segment,channels_not_queued,reason)
  VALUES (p_nonce,p_actor,p_tool,c.id,audit,p_fingerprint,p_intent_fingerprint,p_payload,p_source_product_id,p_source_snapshot,p_target_segment,p_channels_not_queued,p_reason);
  RETURN public.omni_get_mcp_push_draft(p_actor,p_tool,p_nonce,p_fingerprint,p_intent_fingerprint) || jsonb_build_object('replayed',false);
END;
$$;
REVOKE ALL ON FUNCTION public.omni_save_mcp_push_draft(uuid,text,text,text,text,jsonb,uuid,jsonb,text,jsonb,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omni_save_mcp_push_draft(uuid,text,text,text,text,jsonb,uuid,jsonb,text,jsonb,text,text) TO service_role;

-- At provider start the root calls the private source hook below before any
-- final eligibility/time check: campaign -> attempt -> product SHARE -> shared
-- recipient cap/preferences/reservation -> optional journey. Approval uses
-- campaign -> launch-cap advisory -> product SHARE. This helper never acquires
-- a campaign, nonce, cap or receipt lock, so neither path adds a reverse edge.
CREATE FUNCTION public.omni_mcp_product_launch_assert_source(p_campaign_id uuid, p_payload jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.omni_mcp_push_draft_receipts; p public.products;
BEGIN
  SELECT * INTO r FROM public.omni_mcp_push_draft_receipts WHERE campaign_id = p_campaign_id AND tool = 'admin_broadcast_product_launch';
  IF NOT FOUND THEN RETURN; END IF;
  IF (r.created_payload - 'scheduled_at') IS DISTINCT FROM (p_payload - 'scheduled_at') THEN
    RAISE EXCEPTION 'mcp_product_launch_draft_immutable';
  END IF;
  SELECT * INTO p FROM public.products WHERE id = r.source_product_id FOR SHARE;
  IF NOT FOUND OR public.omni_mcp_product_launch_source(p) IS DISTINCT FROM r.source_snapshot THEN
    RAISE EXCEPTION 'mcp_product_launch_source_changed';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_product_launch_assert_source(uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- Optional root integration contract. Call only after locking the campaign and
-- delivery attempt, before checking current registration/consent/approval and
-- before the final promotional clock/cap fence. The retained attempt trigger
-- then rechecks a product lock already held by this transaction; it cannot
-- introduce a new source-row wait after the final lease/quiet checks.
-- No admission, reservation, contact, nonce or attempt is created here.
CREATE FUNCTION public.omni_mcp_push_producer_source_allowed(p_campaign_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns;
BEGIN
  SELECT * INTO c FROM public.push_campaigns WHERE id = p_campaign_id;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.omni_mcp_product_launch_assert_source(c.id,public.omni_push_campaign_approval_payload(to_jsonb(c),NULL));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_push_producer_source_allowed(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.omni_mcp_product_launch_campaign_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.omni_mcp_push_draft_receipts WHERE campaign_id = OLD.id AND tool = 'admin_broadcast_product_launch') THEN RETURN NEW; END IF;
  IF public.omni_push_campaign_approval_payload(to_jsonb(NEW),NULL) IS DISTINCT FROM public.omni_push_campaign_approval_payload(to_jsonb(OLD),NULL) THEN
    RAISE EXCEPTION 'mcp_product_launch_draft_immutable';
  END IF;
  -- scheduled -> queued is worker bookkeeping, not a provider start. Do not
  -- abort a batch's due-schedule promotion for a product-specific source change.
  IF NEW.status IS DISTINCT FROM OLD.status AND (
    (OLD.status = 'draft' AND NEW.status IN ('queued','scheduled')) OR NEW.status = 'sending'
  ) THEN
    IF OLD.status = 'draft' THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.product_launch_campaign_cap',0));
    END IF;
    PERFORM public.omni_mcp_product_launch_assert_source(OLD.id,public.omni_push_campaign_approval_payload(to_jsonb(NEW),NULL));
    IF OLD.status = 'draft' THEN
      -- Sample time only after every blocking cap/source lock has been acquired.
      IF public.omni_mcp_product_launch_cap_count(OLD.id) >= 1 THEN RAISE EXCEPTION 'mcp_product_launch_cap_reached'; END IF;
      INSERT INTO public.omni_mcp_product_launch_admissions(campaign_id,approval_campaign_id) VALUES (OLD.id,OLD.id);
    END IF;
  END IF;
  -- Counter updates, terminal settlement and late signed device evidence do not
  -- re-authorize a send and must survive later product revocation.
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_product_launch_campaign_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zy_mcp_product_launch_campaign_guard BEFORE UPDATE ON public.push_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.omni_mcp_product_launch_campaign_guard();

CREATE FUNCTION public.omni_mcp_product_launch_start_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns;
BEGIN
  IF NEW.state = 'provider_started' AND OLD.state IS DISTINCT FROM NEW.state THEN
    SELECT * INTO c FROM public.push_campaigns WHERE id = NEW.campaign_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'mcp_push_draft_receipt_unavailable'; END IF;
    -- Defense in depth. The canonical start authority has already acquired
    -- this same product SHARE lock through the private source hook.
    PERFORM public.omni_mcp_product_launch_assert_source(c.id,public.omni_push_campaign_approval_payload(to_jsonb(c),NULL));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.omni_mcp_product_launch_start_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zy_mcp_product_launch_start_guard BEFORE UPDATE ON public.push_delivery_attempts
  FOR EACH ROW EXECUTE FUNCTION public.omni_mcp_product_launch_start_guard();

-- Retain the old signature for an actionable fail-closed upgrade path. Its token
-- did not authorize a frozen recipient set or the new explicit draft contract.
-- Historical reconciliation remains read-only and unchanged.
CREATE OR REPLACE FUNCTION public.admin_queue_product_launch_campaign(
  p_actor_id uuid, p_confirm_nonce text, p_product_id uuid, p_title text, p_body text, p_url text,
  p_audience jsonb, p_target_segment text, p_scheduled_at timestamptz, p_reason text,
  p_channels_queued jsonb, p_channels_not_queued jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.omni_push_approval_assert_admin(p_actor_id);
  RAISE EXCEPTION 'PRODUCT_LAUNCH_CANONICAL_DRAFT_REQUIRED';
END;
$$;
REVOKE ALL ON FUNCTION public.admin_queue_product_launch_campaign(uuid,text,uuid,text,text,text,jsonb,text,timestamptz,text,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_queue_product_launch_campaign(uuid,text,uuid,text,text,text,jsonb,text,timestamptz,text,jsonb,jsonb) TO service_role;
COMMIT;

-- Recovery / Down: forward repair only. Keep both push activation gates OFF and
-- preserve receipts, nonces, audits, source/start guards and cap admissions.
-- Roll application traffic back only to a version that saves drafts or clearly
-- refuses this action. Never restore the historical direct-queue RPC, delete
-- evidence, or drop guards to make an older producer appear successful.
