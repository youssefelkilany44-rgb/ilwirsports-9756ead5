-- R5-07: existing notification_campaigns scheduler + existing email and promo ledgers.
-- No new cron, no provider call or activation. Agent05 reserves migration version.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
ALTER TABLE public.promo_delivery_reservations DROP CONSTRAINT promo_delivery_reservations_source_check;
ALTER TABLE public.promo_delivery_reservations ADD CONSTRAINT promo_delivery_reservations_source_check CHECK(source IN ('campaign_dispatch','store_launch_direct','enqueue_notification','marketing_email'));
CREATE OR REPLACE FUNCTION public.reserve_promo_delivery_slots_rows(
  p_user_ids uuid[],
  p_event_key text,
  p_source text,
  p_campaign_id uuid DEFAULT NULL,
  p_require_store_drops boolean DEFAULT false
)
RETURNS TABLE(user_id uuid, allowed boolean, reason text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_user_id uuid;
  v_pref public.profiles_private%ROWTYPE;
  v_found boolean;
  v_local_time time;
  v_timezone text;
  v_event_count integer;
  v_event_seen boolean;
  v_require_store_drops boolean;
  v_now timestamptz := clock_timestamp();
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PROMO_RESERVATION_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_event_key IS NULL OR length(btrim(p_event_key)) = 0
     OR length(p_event_key) > 240
     OR p_source IS NULL
     OR p_source NOT IN ('campaign_dispatch', 'store_launch_direct', 'enqueue_notification')
     OR p_user_ids IS NULL
     OR p_require_store_drops IS NULL THEN
    RAISE EXCEPTION 'PROMO_RESERVATION_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;
  v_require_store_drops := p_require_store_drops
    OR p_source = 'store_launch_direct'
    OR p_event_key LIKE 'store_launch:%'
    OR (p_source = 'enqueue_notification' AND p_event_key LIKE 'enqueue:store_launch:%');

  -- Stable lock order prevents deadlocks for overlapping bulk reservations.
  FOR v_user_id IN
    SELECT DISTINCT u.id
      FROM pg_catalog.unnest(p_user_ids) AS u(id)
     WHERE u.id IS NOT NULL
     ORDER BY u.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('ilwir.promo_delivery:' || v_user_id::text, 0)
    );

    IF EXISTS (
      SELECT 1 FROM public.promo_delivery_reservations r
       WHERE r.user_id = v_user_id AND r.event_key = p_event_key
    ) THEN
      user_id := v_user_id; allowed := false; reason := 'duplicate'; RETURN NEXT;
      CONTINUE;
    END IF;

    SELECT pp.* INTO v_pref
      FROM public.profiles_private pp
     WHERE pp.id = v_user_id
     FOR SHARE;
    v_found := FOUND;
    IF NOT v_found
       OR v_pref.notif_promos IS DISTINCT FROM true
       OR (v_require_store_drops AND v_pref.notif_drops IS DISTINCT FROM true) THEN
      user_id := v_user_id; allowed := false; reason := 'preference_disabled'; RETURN NEXT;
      CONTINUE;
    END IF;
    IF v_pref.notif_minimal_mode IS DISTINCT FROM false THEN
      user_id := v_user_id; allowed := false; reason := 'minimal_mode'; RETURN NEXT;
      CONTINUE;
    END IF;

    IF (v_pref.notif_quiet_start IS NULL) <> (v_pref.notif_quiet_end IS NULL) THEN
      user_id := v_user_id; allowed := false; reason := 'invalid_quiet_hours'; RETURN NEXT;
      CONTINUE;
    END IF;
    IF v_pref.notif_quiet_start IS NOT NULL AND v_pref.notif_quiet_end IS NOT NULL
       AND v_pref.notif_quiet_start <> v_pref.notif_quiet_end THEN
      v_timezone := coalesce(nullif(v_pref.reminder_timezone, ''), 'Asia/Kuala_Lumpur');
      BEGIN
        v_local_time := (v_now AT TIME ZONE v_timezone)::time;
      EXCEPTION WHEN OTHERS THEN
        user_id := v_user_id; allowed := false; reason := 'invalid_timezone'; RETURN NEXT;
        CONTINUE;
      END;
      IF (v_pref.notif_quiet_start < v_pref.notif_quiet_end
          AND v_local_time >= v_pref.notif_quiet_start
          AND v_local_time < v_pref.notif_quiet_end)
         OR (v_pref.notif_quiet_start > v_pref.notif_quiet_end
          AND (v_local_time >= v_pref.notif_quiet_start
               OR v_local_time < v_pref.notif_quiet_end)) THEN
        user_id := v_user_id; allowed := false; reason := 'quiet_hours'; RETURN NEXT;
        CONTINUE;
      END IF;
    END IF;

    -- Legacy history is consulted during rollout. Campaigns whose old history
    -- rows lacked a dedupe key are normalized through deep_link_target so a
    -- store campaign and store_launch:<product-id> share the same event key.
    WITH historical AS (
      SELECT r.event_key
        FROM public.promo_delivery_reservations r
       WHERE r.user_id = v_user_id
         AND r.reserved_at > v_now - interval '24 hours'
      UNION ALL
      SELECT CASE
        WHEN h.dedupe_key LIKE 'store_launch:%' THEN h.dedupe_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN h.campaign_id IS NOT NULL THEN 'campaign:' || h.campaign_id::text
        WHEN h.dedupe_key IS NOT NULL THEN 'enqueue:' || h.dedupe_key
        ELSE 'legacy-history:' || h.id::text
      END
        FROM public.notification_history h
        LEFT JOIN public.push_campaigns c ON c.id = h.campaign_id
       WHERE h.user_id = v_user_id
         AND h.category IN ('promo', 'promos', 'store', 'drops')
         AND h.status <> 'cancelled'
         AND h.created_at > v_now - interval '24 hours'
      UNION ALL
      SELECT CASE
        WHEN d.dedup_key LIKE 'store_launch:%' THEN d.dedup_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN d.campaign_id IS NOT NULL THEN 'campaign:' || d.campaign_id::text
        WHEN d.dedup_key IS NOT NULL THEN 'enqueue:' || d.dedup_key
        ELSE 'legacy-delivery:' || d.id::text
      END
        FROM public.notification_deliveries d
        LEFT JOIN public.push_campaigns c ON c.id = d.campaign_id
       WHERE d.user_id = v_user_id
         AND d.category = 'promo'::public.notification_category
         AND d.skipped_reason IS NULL
         AND d.sent_at > v_now - interval '24 hours'
    )
    SELECT count(DISTINCT h.event_key)::integer
      INTO v_event_count
      FROM historical h;

    -- A pre-migration attempt for this same logical event is a duplicate even
    -- when it is older than the rolling cap window.
    WITH historical AS (
      SELECT CASE
        WHEN h.dedupe_key LIKE 'store_launch:%' THEN h.dedupe_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN h.campaign_id IS NOT NULL THEN 'campaign:' || h.campaign_id::text
        WHEN h.dedupe_key IS NOT NULL THEN 'enqueue:' || h.dedupe_key
        ELSE 'legacy-history:' || h.id::text
      END AS event_key
        FROM public.notification_history h
        LEFT JOIN public.push_campaigns c ON c.id = h.campaign_id
       WHERE h.user_id = v_user_id
         AND h.category IN ('promo', 'promos', 'store', 'drops')
         AND h.status <> 'cancelled'
      UNION ALL
      SELECT CASE
        WHEN d.dedup_key LIKE 'store_launch:%' THEN d.dedup_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN d.campaign_id IS NOT NULL THEN 'campaign:' || d.campaign_id::text
        WHEN d.dedup_key IS NOT NULL THEN 'enqueue:' || d.dedup_key
        ELSE 'legacy-delivery:' || d.id::text
      END AS event_key
        FROM public.notification_deliveries d
        LEFT JOIN public.push_campaigns c ON c.id = d.campaign_id
       WHERE d.user_id = v_user_id
         AND d.category = 'promo'::public.notification_category
         AND d.skipped_reason IS NULL
    )
    SELECT EXISTS(SELECT 1 FROM historical h WHERE h.event_key = p_event_key)
      INTO v_event_seen;
    IF v_event_seen THEN
      user_id := v_user_id; allowed := false; reason := 'duplicate'; RETURN NEXT;
      CONTINUE;
    END IF;

    -- A marketing email consumes the shared promotional window; do not send
    -- a second channel after that email. Existing push-only limit stays two.
    IF coalesce(v_event_count, 0) >= 2 OR EXISTS (
      SELECT 1 FROM public.promo_delivery_reservations r
       WHERE r.user_id=v_user_id AND r.source='marketing_email' AND r.reserved_at>v_now-interval '24 hours'
    ) THEN
      user_id := v_user_id; allowed := false; reason := 'cap_reached'; RETURN NEXT;
      CONTINUE;
    END IF;

    INSERT INTO public.promo_delivery_reservations(user_id, event_key, source, campaign_id)
    VALUES (v_user_id, p_event_key, p_source, p_campaign_id);
    user_id := v_user_id; allowed := true; reason := 'reserved'; RETURN NEXT;
  END LOOP;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_promo_delivery_slots_rows(uuid[], text, text, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;


CREATE TABLE public.omni_marketing_email_approvals(
 campaign_id uuid PRIMARY KEY REFERENCES public.notification_campaigns(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(),
 approval_nonce text NOT NULL UNIQUE CHECK(approval_nonce ~ '^[A-Za-z0-9_-]{22}$'),
 approval_fingerprint text NOT NULL CHECK(approval_fingerprint ~ '^[a-f0-9]{64}$'),
 approved_payload jsonb NOT NULL CHECK(jsonb_typeof(approved_payload)='object' AND length(approved_payload::text)<=40000),
 approved_users uuid[] NOT NULL CHECK(cardinality(approved_users) BETWEEN 1 AND 500),
 approved_count int GENERATED ALWAYS AS (cardinality(approved_users)) STORED,
 scheduled_for timestamptz NOT NULL,
 cursor_pos int NOT NULL DEFAULT 0 CHECK(cursor_pos>=0 AND cursor_pos<=cardinality(approved_users)),
 lease_token uuid, lease_until timestamptz,recipient_user_id uuid, send_started_at timestamptz,
 accepted int NOT NULL DEFAULT 0 CHECK(accepted>=0),
 skipped int NOT NULL DEFAULT 0 CHECK(skipped>=0),
 failed int NOT NULL DEFAULT 0 CHECK(failed>=0),
 ambiguous int NOT NULL DEFAULT 0 CHECK(ambiguous>=0),
 CHECK((lease_token IS NULL AND lease_until IS NULL AND recipient_user_id IS NULL AND send_started_at IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND recipient_user_id IS NOT NULL))
);
ALTER TABLE public.omni_marketing_email_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.omni_marketing_email_approvals FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.omni_marketing_email_approvals TO service_role;
CREATE TABLE public.omni_marketing_email_policy(id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT false);
INSERT INTO public.omni_marketing_email_policy(id,enabled) VALUES(true,false);
ALTER TABLE public.omni_marketing_email_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_marketing_email_policy FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_marketing_email_policy TO service_role;
-- Prevent legacy admin announcement edits from changing the channel or approved copy.
CREATE FUNCTION public.omni_marketing_email_immutable_campaign()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.campaign_type='marketing_email' OR NEW.campaign_type='marketing_email' THEN
  IF current_user IN ('anon','authenticated') THEN RAISE EXCEPTION 'marketing_campaign_service_authority_required'; END IF;
  IF OLD.campaign_type IS DISTINCT FROM NEW.campaign_type OR OLD.category IS DISTINCT FROM NEW.category
   OR OLD.title IS DISTINCT FROM NEW.title OR OLD.body IS DISTINCT FROM NEW.body OR OLD.link IS DISTINCT FROM NEW.link
   OR OLD.audience IS DISTINCT FROM NEW.audience OR OLD.scheduled_for IS DISTINCT FROM NEW.scheduled_for OR (OLD.created_by IS DISTINCT FROM NEW.created_by AND NEW.created_by IS NOT NULL)
   THEN RAISE EXCEPTION 'marketing_campaign_immutable'; END IF;
  IF OLD.status::text IN ('cancelled','failed','sent') AND NEW.status IS DISTINCT FROM OLD.status THEN RAISE EXCEPTION 'marketing_campaign_terminal'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_marketing_email_immutable_campaign() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_marketing_email_immutable_campaign BEFORE UPDATE ON public.notification_campaigns FOR EACH ROW EXECUTE FUNCTION public.omni_marketing_email_immutable_campaign();


CREATE FUNCTION public.omni_marketing_email_eligibility(uid uuid,now_at timestamptz)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE reason text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.marketing_email_consent WHERE user_id=uid AND opted_in AND unsubscribed_at IS NULL) THEN reason='consent_withdrawn';
 ELSIF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=uid AND email IS NOT NULL AND email_confirmed_at IS NOT NULL) THEN reason='email_unverified';
 ELSIF EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE user_id=uid AND status='suppressed') OR EXISTS(SELECT 1 FROM auth.users u JOIN public.suppressed_emails s ON lower(trim(s.email))=lower(trim(u.email)) WHERE u.id=uid) THEN reason='suppressed';
 ELSIF EXISTS(SELECT 1 FROM public.promo_delivery_reservations WHERE user_id=uid AND reserved_at>now_at-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE user_id=uid AND status IN('queued','sent') AND created_at>now_at-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.notification_history WHERE user_id=uid AND category IN('promo','promos','store','drops') AND status<>'cancelled' AND created_at>now_at-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.notification_deliveries WHERE user_id=uid AND category::text='promo' AND skipped_reason IS NULL AND sent_at>now_at-interval '24 hours')
 THEN reason='frequency_cap';

 END IF; RETURN reason; END $$;
REVOKE ALL ON FUNCTION public.omni_marketing_email_eligibility(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.omni_marketing_email_preview(p_users uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_users IS NULL OR cardinality(p_users)>500 OR EXISTS(SELECT 1 FROM unnest(p_users) x WHERE x IS NULL) OR cardinality(p_users)<>(SELECT count(DISTINCT x) FROM unnest(p_users) x) THEN RAISE EXCEPTION 'invalid_marketing_audience'; END IF;
 RETURN (WITH e AS MATERIALIZED (SELECT id,public.omni_marketing_email_eligibility(id,now()) AS reason FROM unnest(p_users) id)
 SELECT jsonb_build_object('consented_recipients',count(*) FILTER(WHERE reason IS DISTINCT FROM 'consent_withdrawn'),'frequency_cap_suppressed',count(*) FILTER(WHERE reason='frequency_cap'),'other_suppressed',count(*) FILTER(WHERE reason IN('email_unverified','suppressed')),'eligible_user_ids',coalesce(jsonb_agg(id ORDER BY id) FILTER(WHERE reason IS NULL),'[]'::jsonb)) FROM e);
END $$;
REVOKE ALL ON FUNCTION public.omni_marketing_email_preview(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_marketing_email_preview(uuid[]) TO service_role;

CREATE FUNCTION public.omni_create_marketing_email_campaign(p_actor uuid,p_title text,p_body text,p_link text,p_audience jsonb,p_locale text,p_users uuid[],p_due timestamptz,p_nonce text,p_fingerprint text,p_candidates uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid uuid; payload jsonb; prior public.omni_marketing_email_approvals; candidate uuid; current_eligible uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_marketing_email_policy WHERE id AND enabled) THEN RAISE EXCEPTION 'marketing_campaign_disabled'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'campaign_admin_required'; END IF;
 IF p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{22}$' OR p_fingerprint IS NULL OR p_fingerprint !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid_marketing_approval'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.email.approval:'||p_nonce,0));
 SELECT * INTO prior FROM public.omni_marketing_email_approvals WHERE approval_nonce=p_nonce;
 IF FOUND THEN
  IF prior.actor_id<>p_actor OR prior.approval_fingerprint<>p_fingerprint OR prior.approved_users IS DISTINCT FROM p_users OR prior.approved_payload IS DISTINCT FROM jsonb_build_object('title',p_title,'body',p_body,'link',p_link,'audience',p_audience,'locale',p_locale) THEN RAISE EXCEPTION 'marketing_approval_replay_mismatch'; END IF;
  RETURN jsonb_build_object('campaign_id',prior.campaign_id,'status','queued','approved_recipients',prior.approved_count,'scheduled_for',prior.scheduled_for,'replayed',true);
 END IF;
 IF p_title IS NULL OR length(trim(p_title)) NOT BETWEEN 1 AND 120 OR p_body IS NULL OR length(trim(p_body)) NOT BETWEEN 1 AND 1000
 OR p_title ~ '[[:cntrl:]]' OR p_locale IS NULL OR p_locale NOT IN('en','ms','ar','id','tr','ur','fr') OR p_due IS NULL
 OR p_due<now()-interval '1 minute' OR p_due>now()+interval '90 days'
 OR jsonb_typeof(p_audience) IS DISTINCT FROM 'object' OR p_users IS NULL OR cardinality(p_users) NOT BETWEEN 1 AND 500
 OR EXISTS(SELECT 1 FROM unnest(p_users) x WHERE x IS NULL)
 OR cardinality(p_users)<>(SELECT count(DISTINCT x) FROM unnest(p_users) x)
 OR (p_link IS NOT NULL AND (length(p_link)>500 OR p_link !~ '^https://ilwirsports[.]app/[^[:space:]]*$'))
 THEN RAISE EXCEPTION 'invalid_marketing_campaign'; END IF;
 -- The verified server-side confirmation binds candidate IDs, counts and exact eligible IDs.
 -- Serialize with the reservation authority and take existing consent locks in deterministic order.
 -- Never silently enlarge or shrink the confirmed recipient list.
 IF p_candidates IS NULL OR cardinality(p_candidates) NOT BETWEEN 1 AND 500 OR EXISTS(SELECT 1 FROM unnest(p_candidates) x WHERE x IS NULL) OR cardinality(p_candidates)<>(SELECT count(DISTINCT x) FROM unnest(p_candidates) x) THEN RAISE EXCEPTION 'invalid_marketing_audience'; END IF;
 FOR candidate IN SELECT x FROM unnest(p_candidates) x ORDER BY x LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.promo_delivery:'||candidate::text,0));
  PERFORM 1 FROM public.marketing_email_consent WHERE user_id=candidate FOR SHARE;
 END LOOP;
 SELECT coalesce(array_agg(x ORDER BY x),'{}'::uuid[]) INTO current_eligible FROM unnest(p_candidates) x WHERE public.omni_marketing_email_eligibility(x,clock_timestamp()) IS NULL;
 IF current_eligible IS DISTINCT FROM (SELECT array_agg(x ORDER BY x) FROM unnest(p_users) x) THEN RAISE EXCEPTION 'marketing_audience_changed'; END IF;
 payload=jsonb_build_object('title',p_title,'body',p_body,'link',p_link,'audience',p_audience,'locale',p_locale);
 -- Redeem the verified server-side HMAC nonce atomically with the campaign.
 INSERT INTO public.mcp_confirm_token_uses(nonce,actor_id,tool) VALUES(p_nonce,p_actor,'marketing_email_campaign');
 INSERT INTO public.notification_campaigns(title,body,link,audience,category,campaign_type,status,scheduled_for,recipient_count,created_by)
 VALUES(p_title,p_body,p_link,p_audience,'promos','marketing_email','queued',p_due,cardinality(p_users),p_actor) RETURNING id INTO cid;
 INSERT INTO public.omni_marketing_email_approvals(campaign_id,actor_id,approved_payload,approved_users,scheduled_for,approval_nonce,approval_fingerprint)
 VALUES(cid,p_actor,payload,p_users,p_due,p_nonce,p_fingerprint);
 RETURN jsonb_build_object('campaign_id',cid,'status','queued','approved_recipients',cardinality(p_users),'scheduled_for',p_due);
END $$;

-- Existing cron uses only approved, due campaigns, including expired cancelled
-- leases requiring reconciliation. Unapproved rows cannot starve the queue.
CREATE FUNCTION public.omni_marketing_email_due_campaigns(p_limit integer DEFAULT 3)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(id ORDER BY updated_at,id),'[]'::jsonb) FROM (
  SELECT c.id,c.updated_at FROM public.notification_campaigns c
  JOIN public.omni_marketing_email_approvals a ON a.campaign_id=c.id
  WHERE c.campaign_type='marketing_email' AND a.scheduled_for<=now()
   AND ((c.status::text IN('queued','sending') AND (a.lease_until IS NULL OR a.lease_until<=now()))
     OR (c.status::text='cancelled' AND a.lease_until<=now()))
  ORDER BY c.updated_at,c.id LIMIT least(greatest(coalesce(p_limit,3),1),10)
 ) q
$$;
REVOKE ALL ON FUNCTION public.omni_marketing_email_due_campaigns(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_marketing_email_due_campaigns(integer) TO service_role;

CREATE FUNCTION public.omni_marketing_email_claim_next(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.notification_campaigns; a public.omni_marketing_email_approvals; uid uuid; t time; reason text; now_at timestamptz:=clock_timestamp();
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_marketing_email_policy WHERE id AND enabled) THEN RETURN jsonb_build_object('state','disabled'); END IF;
 SELECT * INTO c FROM public.notification_campaigns WHERE id=p_id AND campaign_type='marketing_email' FOR UPDATE SKIP LOCKED;
 IF NOT FOUND OR c.status::text NOT IN ('queued','sending','cancelled') THEN RETURN jsonb_build_object('state','idle'); END IF;
 SELECT * INTO a FROM public.omni_marketing_email_approvals WHERE campaign_id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','unapproved'); END IF;
 IF c.status::text='cancelled' AND a.lease_token IS NULL THEN RETURN jsonb_build_object('state','idle'); END IF;
 IF c.status::text<>'cancelled' AND (c.title IS DISTINCT FROM a.approved_payload->>'title' OR c.body IS DISTINCT FROM a.approved_payload->>'body' OR c.link IS DISTINCT FROM a.approved_payload->>'link'
 OR c.audience IS DISTINCT FROM a.approved_payload->'audience' OR c.scheduled_for IS DISTINCT FROM a.scheduled_for OR c.created_by IS DISTINCT FROM a.actor_id)
 THEN UPDATE public.notification_campaigns SET status='failed',error='approved_campaign_changed',finished_at=now_at WHERE id=p_id; RETURN jsonb_build_object('state','changed'); END IF;
 IF a.scheduled_for>now_at THEN RETURN jsonb_build_object('state','idle'); END IF;
 IF a.lease_token IS NOT NULL THEN
  IF a.lease_until>now_at THEN RETURN jsonb_build_object('state','busy'); END IF;
  -- A worker may have called the provider. Never resend an ambiguous reservation.
  UPDATE public.marketing_email_deliveries SET status='failed',error_code=CASE WHEN a.send_started_at IS NULL THEN 'reservation_expired_before_send' ELSE 'provider_outcome_unknown' END
  WHERE campaign_id=p_id AND user_id=a.recipient_user_id AND status='queued';
  UPDATE public.omni_marketing_email_approvals SET ambiguous=ambiguous+(a.send_started_at IS NOT NULL)::int,failed=failed+(a.send_started_at IS NULL)::int,lease_token=NULL,lease_until=NULL,recipient_user_id=NULL,send_started_at=NULL WHERE campaign_id=p_id RETURNING * INTO a;
 END IF;
 IF c.status::text='cancelled' THEN RETURN jsonb_build_object('state','cancelled'); END IF;
 IF a.ambiguous>0 THEN
  UPDATE public.notification_campaigns SET status='failed',error='provider_outcome_unknown',finished_at=now_at WHERE id=p_id;
  RETURN jsonb_build_object('state','done','accepted',a.accepted,'skipped',a.skipped,'failed',a.failed,'ambiguous',a.ambiguous);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=a.actor_id AND role::text IN('admin','super_admin')) THEN
  UPDATE public.notification_campaigns SET status='failed',error='approver_authority_revoked',finished_at=now_at WHERE id=p_id; RETURN jsonb_build_object('state','approver_revoked'); END IF;
 IF a.cursor_pos>=cardinality(a.approved_users) THEN
  UPDATE public.notification_campaigns SET status=CASE WHEN a.failed+a.ambiguous>0 THEN 'failed'::public.broadcast_status ELSE 'sent'::public.broadcast_status END,
   sent_count=a.accepted,skipped_count=a.skipped,finished_at=now_at,error=CASE WHEN a.failed+a.ambiguous>0 THEN 'delivery_attempts_require_review' ELSE NULL END WHERE id=p_id;
  RETURN jsonb_build_object('state','done','accepted',a.accepted,'skipped',a.skipped,'failed',a.failed,'ambiguous',a.ambiguous);
 END IF;
 t=(now_at AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF t>=time '22:00' OR t<time '08:00' THEN RETURN jsonb_build_object('state','quiet_hours'); END IF;
 uid=a.approved_users[a.cursor_pos+1];
 PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.promo_delivery:'||uid::text,0));
 -- Shared user lock with existing FCM reservation authority. All known contact
 -- reservations and historical accepted/queued promo attempts count conservatively.
 PERFORM 1 FROM public.marketing_email_consent WHERE user_id=uid AND opted_in AND unsubscribed_at IS NULL FOR SHARE;
 reason=public.omni_marketing_email_eligibility(uid,now_at);
 IF reason IS NULL AND (EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE user_id=uid AND campaign_id=p_id)
 OR EXISTS(SELECT 1 FROM public.promo_delivery_reservations WHERE user_id=uid AND event_key='marketing_email:'||p_id))
 THEN reason='duplicate'; END IF;
 IF reason IS NOT NULL THEN
  UPDATE public.omni_marketing_email_approvals SET cursor_pos=cursor_pos+1,skipped=skipped+1 WHERE campaign_id=p_id;
  UPDATE public.notification_campaigns SET status='sending',started_at=coalesce(started_at,now_at),skipped_count=skipped_count+1 WHERE id=p_id;
  RETURN jsonb_build_object('state','skipped','reason',reason);
 END IF;
 INSERT INTO public.promo_delivery_reservations(user_id,event_key,source,campaign_id) VALUES(uid,'marketing_email:'||p_id,'marketing_email',p_id);
 INSERT INTO public.marketing_email_deliveries(campaign_id,user_id,status) VALUES(p_id,uid,'queued');
 UPDATE public.omni_marketing_email_approvals SET cursor_pos=cursor_pos+1,lease_token=gen_random_uuid(),lease_until=now_at+interval '2 minutes',recipient_user_id=uid WHERE campaign_id=p_id RETURNING * INTO a;
 UPDATE public.notification_campaigns SET status='sending',started_at=coalesce(started_at,now_at) WHERE id=p_id;
 RETURN jsonb_build_object('state','ready','campaign_id',p_id,'user_id',uid,'lease_token',a.lease_token,'payload',a.approved_payload);
END $$;

-- Single-use provider-start fence, with verified address equality and consent
-- re-read immediately before the network call. Network IO stays outside the DB.
CREATE FUNCTION public.omni_marketing_email_validate_lease(p_id uuid,p_token uuid,p_user uuid,p_email text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.notification_campaigns; a public.omni_marketing_email_approvals; t time;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_marketing_email_policy WHERE id AND enabled) THEN RETURN false; END IF;
 SELECT * INTO c FROM public.notification_campaigns WHERE id=p_id AND campaign_type='marketing_email' AND status='sending' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO a FROM public.omni_marketing_email_approvals WHERE campaign_id=p_id AND lease_token=p_token AND recipient_user_id=p_user AND lease_until>clock_timestamp() AND send_started_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 t=(clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF t>=time '22:00' OR t<time '08:00' THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=a.actor_id AND role::text IN('admin','super_admin')) THEN RETURN false; END IF;
 PERFORM 1 FROM public.marketing_email_consent WHERE user_id=p_user AND opted_in AND unsubscribed_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM auth.users WHERE id=p_user AND email=p_email AND email_confirmed_at IS NOT NULL FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.marketing_email_deliveries d WHERE d.user_id=p_user AND d.status='suppressed') OR EXISTS(SELECT 1 FROM public.suppressed_emails s WHERE lower(trim(s.email))=lower(trim(p_email))) THEN RETURN false; END IF;
 -- Blocking consent/auth reads may outlast the earlier lease or quiet-hour check.
 t=(clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF a.lease_until<=clock_timestamp() OR t>=time '22:00' OR t<time '08:00' THEN RETURN false; END IF;
 -- Capture a fresh clock again at the write, using the same instant for the
 -- recorded start and both admission bounds. Never renew an expired lease.
 WITH send_clock AS MATERIALIZED (SELECT clock_timestamp() AS started_at)
 UPDATE public.omni_marketing_email_approvals AS approval
 SET send_started_at=send_clock.started_at
 FROM send_clock
 WHERE approval.campaign_id=p_id AND approval.lease_token=p_token
  AND approval.recipient_user_id=p_user AND approval.send_started_at IS NULL
  AND approval.lease_until>send_clock.started_at
  AND (send_clock.started_at AT TIME ZONE 'Asia/Kuala_Lumpur')::time>=time '08:00'
  AND (send_clock.started_at AT TIME ZONE 'Asia/Kuala_Lumpur')::time<time '22:00';
 RETURN FOUND;
END $$;

CREATE FUNCTION public.omni_marketing_email_settle(p_id uuid,p_token uuid,p_user uuid,p_outcome text,p_provider_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.notification_campaigns; a public.omni_marketing_email_approvals; delivery_status text;
BEGIN
 IF p_outcome IS NULL OR p_outcome NOT IN('accepted','suppressed','skipped','failed','ambiguous')
 OR (p_outcome='accepted' AND (p_provider_id IS NULL OR length(p_provider_id) NOT BETWEEN 1 AND 240))
 OR (p_outcome<>'accepted' AND p_provider_id IS NOT NULL) THEN RAISE EXCEPTION 'invalid_marketing_receipt'; END IF;
 SELECT * INTO c FROM public.notification_campaigns WHERE id=p_id FOR UPDATE;
 SELECT * INTO a FROM public.omni_marketing_email_approvals WHERE campaign_id=p_id AND lease_token=p_token AND recipient_user_id=p_user AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'marketing_lease_lost'; END IF;
 IF p_outcome IN('accepted','suppressed','ambiguous') AND a.send_started_at IS NULL THEN RAISE EXCEPTION 'marketing_send_not_started'; END IF;
 IF p_outcome IN('failed','skipped') AND a.send_started_at IS NOT NULL THEN RAISE EXCEPTION 'marketing_send_outcome_uncertain'; END IF;
 delivery_status=CASE p_outcome WHEN 'accepted' THEN 'sent' WHEN 'suppressed' THEN 'suppressed' ELSE 'failed' END;
 UPDATE public.marketing_email_deliveries SET status=delivery_status,provider_message_id=p_provider_id,error_code=CASE WHEN p_outcome='accepted' THEN NULL ELSE p_outcome END
 WHERE campaign_id=p_id AND user_id=p_user AND status='queued';
 IF NOT FOUND THEN RAISE EXCEPTION 'marketing_delivery_missing'; END IF;
 UPDATE public.omni_marketing_email_approvals SET accepted=accepted+(p_outcome='accepted')::int,skipped=skipped+(p_outcome IN('skipped','suppressed'))::int,
 failed=failed+(p_outcome='failed')::int,ambiguous=ambiguous+(p_outcome='ambiguous')::int,lease_token=NULL,lease_until=NULL,recipient_user_id=NULL,send_started_at=NULL
 WHERE campaign_id=p_id RETURNING * INTO a;
 UPDATE public.notification_campaigns SET sent_count=a.accepted,skipped_count=a.skipped,
 status=CASE WHEN p_outcome='ambiguous' AND status::text<>'cancelled' THEN 'failed'::public.broadcast_status ELSE status END,
 error=CASE WHEN p_outcome='ambiguous' THEN 'provider_outcome_unknown' ELSE error END,
 finished_at=CASE WHEN p_outcome='ambiguous' AND status::text<>'cancelled' THEN clock_timestamp() ELSE finished_at END WHERE id=p_id;
 RETURN jsonb_build_object('state','recorded','provider_accepted',p_outcome='accepted','device_or_inbox_delivered',NULL);
END $$;

CREATE FUNCTION public.omni_cancel_marketing_email_campaign(p_id uuid,p_actor uuid,p_version timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.notification_campaigns; a public.omni_marketing_email_approvals;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN('admin','super_admin')) THEN RAISE EXCEPTION 'campaign_admin_required'; END IF;
 SELECT * INTO c FROM public.notification_campaigns WHERE id=p_id AND campaign_type='marketing_email' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','not_found'); END IF;
 IF c.updated_at IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'marketing_campaign_changed'; END IF;
 SELECT * INTO a FROM public.omni_marketing_email_approvals WHERE campaign_id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','unapproved'); END IF;
 IF c.status::text NOT IN('queued','sending') THEN RETURN jsonb_build_object('state',c.status); END IF;
 IF a.lease_token IS NOT NULL AND a.send_started_at IS NULL THEN
  UPDATE public.marketing_email_deliveries SET status='failed',error_code='cancelled_before_send' WHERE campaign_id=p_id AND user_id=a.recipient_user_id AND status='queued';
  UPDATE public.omni_marketing_email_approvals SET skipped=skipped+1,lease_token=NULL,lease_until=NULL,recipient_user_id=NULL,send_started_at=NULL WHERE campaign_id=p_id RETURNING * INTO a;
 END IF;
 UPDATE public.notification_campaigns SET status='cancelled',finished_at=clock_timestamp(),skipped_count=a.skipped WHERE id=p_id;
 RETURN jsonb_build_object('state','cancelled','in_flight_outcome_pending',a.lease_token IS NOT NULL);
END $$;

REVOKE ALL ON FUNCTION public.omni_create_marketing_email_campaign(uuid,text,text,text,jsonb,text,uuid[],timestamptz,text,text,uuid[]),public.omni_marketing_email_claim_next(uuid),public.omni_marketing_email_validate_lease(uuid,uuid,uuid,text),public.omni_marketing_email_settle(uuid,uuid,uuid,text,text),public.omni_cancel_marketing_email_campaign(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_create_marketing_email_campaign(uuid,text,text,text,jsonb,text,uuid[],timestamptz,text,text,uuid[]),public.omni_marketing_email_claim_next(uuid),public.omni_marketing_email_validate_lease(uuid,uuid,uuid,text),public.omni_marketing_email_settle(uuid,uuid,uuid,text,text),public.omni_cancel_marketing_email_campaign(uuid,uuid,timestamptz) TO service_role;
COMMIT;
