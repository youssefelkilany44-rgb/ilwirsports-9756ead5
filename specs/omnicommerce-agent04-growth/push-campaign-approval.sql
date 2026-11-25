-- Spec038 Agent04 R10: explicit push approval over root's canonical audience/receipt engine.
-- Requires root FCM receipt candidate, public.push_campaign_audience_users(jsonb),
-- profiles_private, fcm_tokens, user_roles and existing mcp_confirm_token_uses.
-- Candidate only. No production application or activation. Both policies default OFF.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';

ALTER TABLE public.push_campaigns ADD COLUMN approval_revision bigint NOT NULL DEFAULT 1 CHECK(approval_revision>0);
CREATE TABLE public.omni_push_campaign_policy (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.omni_push_campaign_policy(id,enabled) VALUES(true,false);
CREATE TABLE public.omni_push_campaign_approvals (
 campaign_id uuid PRIMARY KEY REFERENCES public.push_campaigns(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL,
 campaign_revision bigint NOT NULL CHECK(campaign_revision>0),
 approved_payload jsonb NOT NULL CHECK(jsonb_typeof(approved_payload)='object'),
 approved_users uuid[] NOT NULL CHECK(cardinality(approved_users) BETWEEN 1 AND 5000),
 approved_count integer GENERATED ALWAYS AS(cardinality(approved_users)) STORED,
 approval_nonce text NOT NULL UNIQUE CHECK(approval_nonce ~ '^[A-Za-z0-9_-]{22}$'),
 approval_fingerprint text NOT NULL CHECK(approval_fingerprint ~ '^[a-f0-9]{64}$'),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.omni_push_campaign_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_push_campaign_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_push_campaign_policy,public.omni_push_campaign_approvals FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_push_campaign_policy,public.omni_push_campaign_approvals TO service_role;

-- Exact rendered content, semantic audience, media, test flag, actor and schedule.
-- The caller's requested schedule is signed separately from the saved draft.
CREATE FUNCTION public.omni_push_campaign_approval_payload(c jsonb,p_schedule timestamptz) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object(
  'title',c->'title','body',c->'body','url',c->'url',
  'icon_url',c->'icon_url','image_url',c->'image_url',
  'audience',c->'audience','category',c->'category',
  'deep_link_target',c->'deep_link_target','is_test',c->'is_test',
  'created_by',c->'created_by','scheduled_at',CASE WHEN p_schedule IS NULL THEN NULL ELSE to_char(p_schedule AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END
 )
$$;
REVOKE ALL ON FUNCTION public.omni_push_campaign_approval_payload(jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_push_approval_assert_admin(p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor IS NULL THEN RAISE EXCEPTION 'push_approval_forbidden'; END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_approval_forbidden'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.omni_push_approval_assert_admin(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_preview_push_campaign_approval(p_actor uuid,p_campaign_id uuid,p_scheduled_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.push_campaigns; users uuid[]; candidates integer; enabled_now boolean;
BEGIN
 PERFORM public.omni_push_approval_assert_admin(p_actor);
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_campaign_not_found'; END IF;
 IF c.status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'push_campaign_draft_required'; END IF;
 IF p_scheduled_at IS NOT NULL AND (p_scheduled_at<clock_timestamp()+interval '30 seconds' OR p_scheduled_at>clock_timestamp()+interval '90 days') THEN RAISE EXCEPTION 'push_campaign_schedule_invalid'; END IF;
 IF c.category IS NULL OR c.category NOT IN('general','sessions','clubs','tournaments','messages','mentions','deen','store','promos','promo','orders','nearby','drops','achievements','host_updates','referrals') THEN RAISE EXCEPTION 'push_campaign_category_invalid'; END IF;
 IF c.is_test AND (c.created_by IS DISTINCT FROM p_actor OR (c.audience-'registration_ids') IS DISTINCT FROM jsonb_build_object('type','tokens','user_ids',jsonb_build_array(p_actor))) THEN RAISE EXCEPTION 'push_test_self_only'; END IF;

 IF c.audience ? 'registration_ids' THEN
  IF c.audience->>'type' IS DISTINCT FROM 'tokens' OR jsonb_typeof(c.audience->'registration_ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'push_registration_subset_invalid'; END IF;
  IF jsonb_array_length(c.audience->'registration_ids') NOT BETWEEN 1 AND 20 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(c.audience->'registration_ids') value WHERE value IS NULL OR value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RAISE EXCEPTION 'push_registration_subset_invalid'; END IF;
 END IF;
 -- One SQL snapshot, complete up to an explicit refusal ceiling. No cap is
 -- reserved by preview. A missing preference row cannot authorize sends.
 -- Promotions require explicit opt-in; other categories retain the established
 -- explicit opt-out rule plus minimal mode. Provider start rechecks all policy.
 WITH ids AS MATERIALIZED (
  SELECT DISTINCT a.uid FROM public.push_campaign_audience_users(c.audience) AS a(uid)
  WHERE a.uid IS NOT NULL ORDER BY a.uid LIMIT 5001
 ), eligibility AS MATERIALIZED (
  SELECT i.uid,
   p.id IS NOT NULL
   AND EXISTS(SELECT 1 FROM public.fcm_tokens t WHERE t.user_id=i.uid)
   AND (c.category NOT IN('promo','promos','store','drops') OR p.notif_promos IS TRUE)
   AND (c.category NOT IN('store','drops') OR p.notif_drops IS TRUE)
   AND coalesce(to_jsonb(p)->('notif_'||c.category),'null'::jsonb) IS DISTINCT FROM 'false'::jsonb
   AND (p.notif_minimal_mode IS DISTINCT FROM true OR c.category IN('messages','mentions','sessions'))
   AND (NOT c.is_test OR i.uid=p_actor) AS eligible
  FROM ids i LEFT JOIN public.profiles_private p ON p.id=i.uid
 )
 SELECT count(*)::int,coalesce(array_agg(uid ORDER BY uid) FILTER(WHERE eligible),'{}'::uuid[]) INTO candidates,users FROM eligibility;
 IF candidates>5000 THEN RAISE EXCEPTION 'push_audience_over_5000'; END IF;
 SELECT enabled INTO enabled_now FROM public.omni_push_campaign_policy WHERE id;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_approval_policy_unavailable'; END IF;
 RETURN jsonb_build_object('campaign_id',c.id,'revision',c.approval_revision,
  'payload',public.omni_push_campaign_approval_payload(to_jsonb(c),p_scheduled_at),
  'candidate_recipients',candidates,'eligible_recipients',cardinality(users),
  'excluded_recipients',candidates-cardinality(users),'approved_users',users,
  'policy_enabled',enabled_now);
END $$;
REVOKE ALL ON FUNCTION public.omni_preview_push_campaign_approval(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_preview_push_campaign_approval(uuid,uuid,timestamptz) TO service_role;

-- Reconcile an existing nonce without resending, even after the token expires.
CREATE FUNCTION public.omni_get_push_campaign_approval(p_actor uuid,p_campaign_id uuid,p_nonce text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a public.omni_push_campaign_approvals; c public.push_campaigns;
BEGIN
 PERFORM public.omni_push_approval_assert_admin(p_actor);
 SELECT * INTO a FROM public.omni_push_campaign_approvals WHERE campaign_id=p_campaign_id AND approval_nonce=p_nonce AND actor_id=p_actor;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO c FROM public.push_campaigns WHERE id=a.campaign_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_approval_receipt_unavailable'; END IF;
 RETURN jsonb_build_object('campaign_id',a.campaign_id,'campaign_status',c.status,'approved_recipients',a.approved_count,
  'scheduled_at',a.approved_payload->'scheduled_at','approval_fingerprint',a.approval_fingerprint,
  'confirmed_at',a.confirmed_at,'replayed',true);
END $$;
REVOKE ALL ON FUNCTION public.omni_get_push_campaign_approval(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_get_push_campaign_approval(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.omni_confirm_push_campaign_approval(
 p_actor uuid,p_campaign_id uuid,p_revision bigint,p_payload jsonb,p_users uuid[],
 p_scheduled_at timestamptz,p_nonce text,p_fingerprint text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.push_campaigns; current_preview jsonb; current_users uuid[]; prior jsonb; a public.omni_push_campaign_approvals;
BEGIN
 PERFORM public.omni_push_approval_assert_admin(p_actor);
 IF p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{22}$' OR p_fingerprint IS NULL OR p_fingerprint !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'push_approval_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.push.approval:'||p_nonce,0));
 SELECT * INTO a FROM public.omni_push_campaign_approvals WHERE approval_nonce=p_nonce;
 IF FOUND THEN
  IF a.actor_id IS DISTINCT FROM p_actor OR a.campaign_id IS DISTINCT FROM p_campaign_id OR a.campaign_revision IS DISTINCT FROM p_revision OR a.approved_payload IS DISTINCT FROM p_payload OR a.approved_users IS DISTINCT FROM p_users OR a.approval_fingerprint IS DISTINCT FROM p_fingerprint THEN RAISE EXCEPTION 'push_approval_replay_mismatch'; END IF;
  RETURN public.omni_get_push_campaign_approval(p_actor,p_campaign_id,p_nonce);
 END IF;
 PERFORM 1 FROM public.omni_push_campaign_policy WHERE id AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_approval_activation_disabled'; END IF;
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_campaign_not_found'; END IF;
 IF c.status IS DISTINCT FROM 'draft' OR c.approval_revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'push_campaign_changed'; END IF;
 IF p_users IS NULL OR cardinality(p_users) NOT BETWEEN 1 AND 5000 OR EXISTS(SELECT 1 FROM unnest(p_users) u WHERE u IS NULL) OR cardinality(p_users)<>(SELECT count(DISTINCT u) FROM unnest(p_users) u) THEN RAISE EXCEPTION 'push_approval_invalid_audience'; END IF;
 -- Consent writers serialize with existing preference rows; no shared contact
 -- budget is consumed until root's provider-start reservation authority runs.
 PERFORM 1 FROM public.profiles_private WHERE id=ANY(p_users) ORDER BY id FOR SHARE;
 current_preview:=public.omni_preview_push_campaign_approval(p_actor,p_campaign_id,p_scheduled_at);
 SELECT coalesce(array_agg(value::uuid ORDER BY value::uuid),'{}'::uuid[]) INTO current_users FROM jsonb_array_elements_text(current_preview->'approved_users');
 IF (current_preview->>'revision')::bigint IS DISTINCT FROM p_revision OR current_preview->'payload' IS DISTINCT FROM p_payload OR current_users IS DISTINCT FROM p_users THEN RAISE EXCEPTION 'push_campaign_preview_changed'; END IF;
 INSERT INTO public.mcp_confirm_token_uses(nonce,actor_id,tool) VALUES(p_nonce,p_actor,'push_campaign_approval');
 INSERT INTO public.omni_push_campaign_approvals(campaign_id,actor_id,campaign_revision,approved_payload,approved_users,approval_nonce,approval_fingerprint)
 VALUES(p_campaign_id,p_actor,p_revision,p_payload,p_users,p_nonce,p_fingerprint);
 UPDATE public.push_campaigns SET scheduled_at=p_scheduled_at,status=CASE WHEN p_scheduled_at IS NULL THEN 'queued' ELSE 'scheduled' END WHERE id=p_campaign_id;
 RETURN public.omni_get_push_campaign_approval(p_actor,p_campaign_id,p_nonce)||jsonb_build_object('replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.omni_confirm_push_campaign_approval(uuid,uuid,bigint,jsonb,uuid[],timestamptz,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_confirm_push_campaign_approval(uuid,uuid,bigint,jsonb,uuid[],timestamptz,text,text) TO service_role;

-- Root's snapshot AND provider-start boundaries use this frozen recipient set
-- intersected with the current canonical selector. It is never a bool shortcut.
CREATE FUNCTION public.omni_push_campaign_approved_users(p_campaign_id uuid) RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a public.omni_push_campaign_approvals; c public.push_campaigns;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'push_approval_forbidden'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_push_campaign_policy WHERE id AND enabled) THEN RAISE EXCEPTION 'push_approval_activation_disabled'; END IF;
 SELECT * INTO a FROM public.omni_push_campaign_approvals WHERE campaign_id=p_campaign_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_campaign_approval_required'; END IF;
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id;
 IF NOT FOUND OR c.status NOT IN('queued','scheduled','sending') OR c.approval_revision IS DISTINCT FROM a.campaign_revision OR public.omni_push_campaign_approval_payload(to_jsonb(c),c.scheduled_at) IS DISTINCT FROM a.approved_payload THEN RAISE EXCEPTION 'push_campaign_approval_stale'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=a.actor_id AND role::text IN('admin','super_admin')) THEN RAISE EXCEPTION 'push_approver_revoked'; END IF;
 RETURN QUERY SELECT unnest(a.approved_users);
END $$;
REVOKE ALL ON FUNCTION public.omni_push_campaign_approved_users(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_push_campaign_approved_users(uuid) TO service_role;

-- Root's protect_push_campaign_evidence must sort BEFORE this guard so its
-- authenticated edit allowlist sees only requested fields, then revision moves.
CREATE FUNCTION public.omni_push_campaign_approval_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a public.omni_push_campaign_approvals; new_payload jsonb; approved_transition boolean:=false;
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.omni_push_campaign_approvals WHERE campaign_id=OLD.id) THEN RAISE EXCEPTION 'push_approved_campaign_retained'; END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'push_campaign_approval_required'; END IF;
  NEW.approval_revision:=1;
  RETURN NEW;
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT(
  (OLD.status='draft' AND NEW.status IN('queued','scheduled','cancelled'))
  OR (OLD.status IN('queued','scheduled') AND NEW.status IN('sending','sent','failed','cancelled'))
  OR (OLD.status='sending' AND NEW.status IN('sent','failed','cancelled'))
 ) THEN RAISE EXCEPTION 'push_campaign_terminal_or_invalid_transition'; END IF;
 new_payload:=public.omni_push_campaign_approval_payload(to_jsonb(NEW),NEW.scheduled_at);
 SELECT * INTO a FROM public.omni_push_campaign_approvals WHERE campaign_id=OLD.id;
 IF FOUND THEN
  IF public.omni_push_campaign_approval_payload(to_jsonb(NEW),NEW.scheduled_at) IS DISTINCT FROM a.approved_payload THEN RAISE EXCEPTION 'push_approved_campaign_immutable'; END IF;
  approved_transition:=OLD.status='draft' AND NEW.status IN('queued','scheduled') AND OLD.approval_revision=a.campaign_revision;
  IF NEW.status='draft' OR (OLD.status<>'draft' AND NEW.status IN('queued','scheduled') AND NEW.status IS DISTINCT FROM OLD.status) THEN RAISE EXCEPTION 'push_campaign_reapproval_required'; END IF;
 END IF;
 IF NOT approved_transition AND new_payload IS DISTINCT FROM public.omni_push_campaign_approval_payload(to_jsonb(OLD),OLD.scheduled_at) THEN NEW.approval_revision:=OLD.approval_revision+1;
 ELSE NEW.approval_revision:=OLD.approval_revision;
 END IF;
 IF NEW.status IN('queued','scheduled','sending') THEN
  IF a.campaign_id IS NULL OR a.campaign_revision IS DISTINCT FROM NEW.approval_revision OR a.approved_payload IS DISTINCT FROM new_payload THEN RAISE EXCEPTION 'push_campaign_approval_required'; END IF;
  -- Revocation stops entering a sendable state and is checked again by the
  -- canonical provider-start authority. It cannot erase settlement or signed
  -- receipt evidence for a request that already crossed provider-start.
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=a.actor_id AND role::text IN('admin','super_admin')) THEN RAISE EXCEPTION 'push_approver_revoked'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_push_campaign_approval_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER z_push_campaign_approval_guard BEFORE INSERT OR UPDATE OR DELETE ON public.push_campaigns FOR EACH ROW EXECUTE FUNCTION public.omni_push_campaign_approval_guard();
COMMIT;
