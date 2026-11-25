-- Agent04 reviewed candidate; Agent05 reserves/applies the forward migration.
-- Requires existing push_campaigns, notification_history, fcm_tokens, topic and
-- audience tables. PG17+. No legacy timestamp/counter is promoted to proof.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.fcm_tokens ADD COLUMN IF NOT EXISTS registration_version uuid NOT NULL DEFAULT gen_random_uuid();
CREATE OR REPLACE FUNCTION public.rotate_fcm_registration_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.registration_version := gen_random_uuid(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS fcm_registration_version ON public.fcm_tokens;
CREATE TRIGGER fcm_registration_version BEFORE INSERT OR UPDATE ON public.fcm_tokens
FOR EACH ROW EXECUTE FUNCTION public.rotate_fcm_registration_version();

CREATE OR REPLACE FUNCTION public.fcm_registration_topic_cleanup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF TG_OP = 'DELETE' OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.token IS DISTINCT FROM OLD.token THEN
  DELETE FROM public.fcm_topic_subscriptions WHERE token = OLD.token AND user_id = OLD.user_id;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS fcm_registration_topic_cleanup ON public.fcm_tokens;
CREATE TRIGGER fcm_registration_topic_cleanup AFTER UPDATE OR DELETE ON public.fcm_tokens
FOR EACH ROW EXECUTE FUNCTION public.fcm_registration_topic_cleanup();

CREATE OR REPLACE FUNCTION public.delete_stale_fcm_registration(
 p_id uuid, p_user_id uuid, p_token text, p_registration_version uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE removed uuid;
BEGIN
 DELETE FROM public.fcm_tokens WHERE id=p_id AND user_id=p_user_id AND token=p_token
  AND registration_version=p_registration_version RETURNING id INTO removed;
 -- The AFTER DELETE trigger removes only this deleted owner's topic rows in
 -- the same transaction. A failed CAS never touches subscriptions.
 RETURN removed IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.delete_stale_fcm_registration(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_stale_fcm_registration(uuid,uuid,text,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.rotate_fcm_registration_version(),public.fcm_registration_topic_cleanup() FROM PUBLIC,anon,authenticated;

-- Topics are account-owned local membership. Dispatch expands these rows to
-- current registrations; provider topic fan-out is not an authorization boundary.
CREATE OR REPLACE FUNCTION public.set_fcm_topic_membership(p_token text,p_topic text,p_subscribe boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE who uuid:=auth.uid(); owner_id uuid;
BEGIN
 IF who IS NULL OR p_token IS NULL OR length(p_token)>4096 OR p_topic IS NULL OR length(p_topic)>64 OR p_topic!~'^[A-Za-z0-9_.~%-]+$' OR p_subscribe IS NULL THEN RAISE EXCEPTION 'fcm_topic_request_invalid'; END IF;
 SELECT user_id INTO owner_id FROM public.fcm_tokens WHERE token=p_token FOR UPDATE;
 IF NOT FOUND OR owner_id<>who THEN RAISE EXCEPTION 'fcm_topic_token_not_owned' USING ERRCODE='42501'; END IF;
 IF p_subscribe THEN
  INSERT INTO public.fcm_topic_subscriptions(user_id,token,topic) VALUES(who,p_token,p_topic)
   ON CONFLICT(token,topic) DO UPDATE SET user_id=EXCLUDED.user_id;
 ELSE DELETE FROM public.fcm_topic_subscriptions WHERE user_id=who AND token=p_token AND topic=p_topic;
 END IF;
 RETURN true;
END $$;
REVOKE INSERT,UPDATE,DELETE ON public.fcm_topic_subscriptions FROM authenticated;
REVOKE ALL ON FUNCTION public.set_fcm_topic_membership(text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_fcm_topic_membership(text,text,boolean) TO authenticated;

ALTER TABLE public.notification_history
 ADD COLUMN IF NOT EXISTS push_metrics_version smallint NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS push_state text NOT NULL DEFAULT 'legacy_ambiguous',
 ADD COLUMN IF NOT EXISTS push_received_at timestamptz,
 ADD COLUMN IF NOT EXISTS push_displayed_at timestamptz,
 ADD COLUMN IF NOT EXISTS push_opened_at timestamptz,
 ADD COLUMN IF NOT EXISTS push_clicked_at timestamptz;
ALTER TABLE public.notification_history ALTER COLUMN delivered_at DROP NOT NULL;
ALTER TABLE public.notification_history ALTER COLUMN delivered_at DROP DEFAULT;
-- Inbox read/click remains a user action. Push evidence is service-owned.
REVOKE UPDATE ON public.notification_history FROM authenticated;
GRANT UPDATE(opened_at,clicked_at) ON public.notification_history TO authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS notification_history_push_recipient_once
 ON public.notification_history(campaign_id,user_id) WHERE push_metrics_version=2 AND campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notification_history_push_received ON public.notification_history(push_received_at)
 WHERE push_metrics_version=2 AND push_received_at IS NOT NULL;

ALTER TABLE public.push_campaigns
 ADD COLUMN IF NOT EXISTS push_metrics_version smallint NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS audience_snapshot_at timestamptz,
 ADD COLUMN IF NOT EXISTS audience_complete boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS audience_device_count integer,
 ADD COLUMN IF NOT EXISTS audience_recipient_count integer,
 ADD COLUMN IF NOT EXISTS eligible_device_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS eligible_recipient_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS recipients_prepared_at timestamptz,
 ADD COLUMN IF NOT EXISTS preparation_token uuid,
 ADD COLUMN IF NOT EXISTS preparation_lease_until timestamptz,
 ADD COLUMN IF NOT EXISTS dispatch_payload jsonb,
 ADD COLUMN IF NOT EXISTS provider_started_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS provider_accepted_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS permanent_failure_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS uncertain_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS received_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS displayed_count integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.push_delivery_attempts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign_id uuid NOT NULL REFERENCES public.push_campaigns(id) ON DELETE CASCADE,
 notification_id uuid REFERENCES public.notification_history(id) ON DELETE RESTRICT,
 recipient_id uuid NOT NULL,
 registration_id uuid NOT NULL,
 registration_version uuid NOT NULL,
 platform text NOT NULL,
 preferences_snapshot jsonb,
 preferences_at_claim jsonb,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','claimed','provider_started','provider_accepted','permanent_failure','uncertain','not_attempted','skipped')),
 claim_token uuid,
 claimed_at timestamptz,
 lease_until timestamptz,
 provider_started_at timestamptz,
 provider_accepted_at timestamptz,
 provider_message_id text,
 error_code text,
 finished_at timestamptz,
 received_at timestamptz,
 displayed_at timestamptz,
 opened_at timestamptz,
 clicked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campaign_id,registration_id)
);
CREATE INDEX IF NOT EXISTS push_delivery_campaign_state ON public.push_delivery_attempts(campaign_id,state,id);
CREATE INDEX IF NOT EXISTS push_delivery_notification ON public.push_delivery_attempts(notification_id);
CREATE INDEX IF NOT EXISTS push_delivery_expired_starts ON public.push_delivery_attempts(lease_until,campaign_id) WHERE state='provider_started';
CREATE TABLE IF NOT EXISTS public.push_tracking_receipts(
 delivery_id uuid NOT NULL REFERENCES public.push_delivery_attempts(id) ON DELETE CASCADE,
 event_type text NOT NULL CHECK(event_type IN ('received','displayed','opened','clicked','route_resolved','route_failed','installed')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(delivery_id,event_type)
);
ALTER TABLE public.push_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tracking_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_delivery_attempts,public.push_tracking_receipts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.push_delivery_attempts,public.push_tracking_receipts TO service_role;

CREATE OR REPLACE FUNCTION public.push_recipient_preferences(p_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object(
  'notif_minimal_mode',p.notif_minimal_mode,'notif_sessions',p.notif_sessions,'notif_clubs',p.notif_clubs,
  'notif_messages',p.notif_messages,'notif_mentions',p.notif_mentions,'notif_nearby',p.notif_nearby,
  'notif_drops',p.notif_drops,'notif_achievements',p.notif_achievements,'notif_promos',p.notif_promos,
  'notif_orders',p.notif_orders,'notif_deen',p.notif_deen,'notif_host_updates',p.notif_host_updates,
  'notif_referrals',p.notif_referrals,'notif_quiet_start',p.notif_quiet_start,'notif_quiet_end',p.notif_quiet_end,
  'reminder_timezone',p.reminder_timezone)
 FROM public.profiles_private p WHERE p.id=p_user
$$;

-- STABLE: every subquery uses the outer INSERT statement's MVCC snapshot.
-- No PostgREST row cap, OFFSET scan, or independently changing count is used.
CREATE OR REPLACE FUNCTION public.push_campaign_audience_users(a jsonb) RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 CASE a->>'type'
 WHEN 'all','members' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.fcm_tokens;
 WHEN 'topic' THEN RETURN QUERY SELECT DISTINCT t.user_id FROM public.fcm_tokens t JOIN public.fcm_topic_subscriptions ts ON ts.token=t.token AND ts.user_id=t.user_id WHERE ts.topic=a->>'topic';
 WHEN 'tokens' THEN RETURN QUERY SELECT DISTINCT x.value::uuid FROM jsonb_array_elements_text(a->'user_ids') x
  WHERE a->'registration_ids' IS NULL OR EXISTS(SELECT 1 FROM public.fcm_tokens t WHERE t.user_id=x.value::uuid AND t.id IN(SELECT value::uuid FROM jsonb_array_elements_text(a->'registration_ids')));
 WHEN 'admins' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.user_roles WHERE role::text IN ('admin','super_admin');
 WHEN 'countries' THEN RETURN QUERY SELECT id FROM public.profiles_private WHERE preferred_country IN (SELECT jsonb_array_elements_text(a->'countries'));
 WHEN 'cities' THEN RETURN QUERY SELECT id FROM public.profiles_private WHERE preferred_city IN (SELECT jsonb_array_elements_text(a->'cities'));
 WHEN 'sports' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.user_sports WHERE sport_id IN (SELECT value::uuid FROM jsonb_array_elements_text(a->'sport_ids'));
 WHEN 'tiers' THEN RETURN QUERY
  WITH ranked AS (SELECT user_id,max(CASE tier::text WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 WHEN 'free' THEN 1 ELSE 0 END) r
   FROM public.memberships WHERE status::text IN ('active','cancelled') AND (period_end IS NULL OR period_end>now()) GROUP BY user_id)
  SELECT p.id FROM public.profiles p LEFT JOIN ranked m ON m.user_id=p.id
  WHERE (CASE coalesce(nullif(m.r,0),1) WHEN 4 THEN 'elite' WHEN 3 THEN 'pro' WHEN 2 THEN 'plus' ELSE 'free' END)
   IN (SELECT jsonb_array_elements_text(a->'tiers'));
 WHEN 'store_buyers' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.orders WHERE user_id IS NOT NULL AND status::text IN ('paid','packed','shipped','delivered');
 WHEN 'club' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.club_members WHERE club_id=(a->>'club_id')::uuid;
 WHEN 'club_members' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.club_members;
 WHEN 'tournament_participants' THEN RETURN QUERY SELECT DISTINCT captain_id FROM public.tournament_teams WHERE tournament_id=(a->>'tournament_id')::uuid AND captain_id IS NOT NULL;
 WHEN 'session' THEN RETURN QUERY SELECT DISTINCT user_id FROM public.session_participants WHERE session_id=(a->>'session_id')::uuid AND status::text IN ('joined','waitlist','attended');
 ELSE RAISE EXCEPTION 'push_audience_invalid';
 END CASE;
END $$;

CREATE OR REPLACE FUNCTION public.read_push_audience_preview(p_audience jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('users',count(DISTINCT t.user_id),'devices',count(*),'type',p_audience->>'type','complete',true,'within_device_limit',count(*)<=20000)
 FROM public.fcm_tokens t WHERE t.user_id IN (SELECT public.push_campaign_audience_users(p_audience))
 AND (p_audience->'registration_ids' IS NULL OR t.id IN(SELECT value::uuid FROM jsonb_array_elements_text(p_audience->'registration_ids')))
 AND (p_audience->>'type'<>'topic' OR EXISTS(SELECT 1 FROM public.fcm_topic_subscriptions s WHERE s.token=t.token AND s.user_id=t.user_id AND s.topic=p_audience->>'topic'))
$$;
REVOKE ALL ON FUNCTION public.read_push_audience_preview(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_audience_preview(jsonb) TO service_role;

-- Optional journey integration is allowed only for ordinary, unlinked campaigns
-- until its own migration exists. A linked row with a missing authority blocks.
CREATE OR REPLACE FUNCTION public.push_linked_journey_allowed(p_campaign_id uuid,p_user uuid,p_start boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE unlinked boolean; allowed boolean;
BEGIN
 SELECT (to_jsonb(c)->>'journey_stage_id') IS NULL INTO unlinked FROM public.push_campaigns c WHERE c.id=p_campaign_id;
 IF NOT FOUND THEN RETURN false; END IF;
 IF unlinked THEN RETURN true; END IF;
 IF to_regprocedure('public.omni_free_journey_push_guard(uuid,uuid,boolean)') IS NULL THEN RETURN false; END IF;
 EXECUTE 'SELECT public.omni_free_journey_push_guard($1,$2,$3)' INTO allowed USING p_campaign_id,p_user,p_start;
 RETURN allowed IS TRUE;
END $$;
REVOKE ALL ON FUNCTION public.push_linked_journey_allowed(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_linked_journey_allowed(uuid,uuid,boolean) TO service_role;

-- Optional product producers must take their source locks before any final
-- recipient/time authorization. Once its table exists, a missing or malformed
-- hook fails closed; no producer migration is required for unrelated installs.
CREATE OR REPLACE FUNCTION public.push_producer_source_allowed(p_campaign_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE allowed boolean;
BEGIN
 IF to_regclass('public.omni_mcp_push_draft_receipts') IS NULL THEN RETURN true; END IF;
 IF to_regprocedure('public.omni_mcp_push_producer_source_allowed(uuid)') IS NULL THEN RETURN false; END IF;
 EXECUTE 'SELECT public.omni_mcp_push_producer_source_allowed($1)' INTO allowed USING p_campaign_id;
 RETURN allowed IS TRUE;
END $$;
REVOKE ALL ON FUNCTION public.push_producer_source_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Reservations can precede a resumed provider send by days. Refresh the SAME
-- logical event under the existing shared lock at the provider-start boundary,
-- after rechecking its current window. Keep the first reservation time as audit
-- evidence; all existing email/push cap readers continue using reserved_at.
ALTER TABLE public.promo_delivery_reservations ADD COLUMN IF NOT EXISTS initial_reserved_at timestamptz;
COMMENT ON COLUMN public.promo_delivery_reservations.initial_reserved_at IS
 'Original reserved_at before a v2 provider-start refresh; null means the original timestamp remains in reserved_at.';
CREATE OR REPLACE FUNCTION public.push_promotional_start_allowed(p_campaign_id uuid,p_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; pref public.profiles_private%ROWTYPE; v_event_key text; store_promo boolean;
 now_at timestamptz; local_time time; other_events integer;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id;
 IF NOT FOUND THEN RETURN false; END IF;
 store_promo:=coalesce(c.deep_link_target->>'type'='store',false) OR coalesce(c.category IN ('store','drops'),false);
 IF NOT store_promo AND coalesce(c.category NOT IN ('promo','promos'),true) THEN RETURN true; END IF;
 v_event_key:=CASE WHEN c.deep_link_target->>'type'='store' AND nullif(btrim(c.deep_link_target->>'id'),'') IS NOT NULL
  THEN 'store_launch:'||(c.deep_link_target->>'id') ELSE 'campaign:'||c.id::text END;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.promo_delivery:'||p_user::text,0));
 PERFORM 1 FROM public.promo_delivery_reservations r WHERE r.user_id=p_user AND r.event_key=v_event_key
  AND r.source='campaign_dispatch' AND r.campaign_id=c.id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO pref FROM public.profiles_private WHERE id=p_user FOR SHARE;
 IF NOT FOUND OR pref.notif_promos IS DISTINCT FROM true OR pref.notif_minimal_mode IS DISTINCT FROM false
  OR (store_promo AND pref.notif_drops IS DISTINCT FROM true) THEN RETURN false; END IF;
 -- Both reservation and preference row waits have completed.
 now_at:=clock_timestamp();
 IF (pref.notif_quiet_start IS NULL)<>(pref.notif_quiet_end IS NULL) THEN RETURN false; END IF;
 IF pref.notif_quiet_start IS NOT NULL AND pref.notif_quiet_start<>pref.notif_quiet_end THEN
  BEGIN local_time:=(now_at AT TIME ZONE coalesce(nullif(pref.reminder_timezone,''),'Asia/Kuala_Lumpur'))::time;
  EXCEPTION WHEN OTHERS THEN RETURN false; END;
  IF (pref.notif_quiet_start<pref.notif_quiet_end AND local_time>=pref.notif_quiet_start AND local_time<pref.notif_quiet_end)
   OR (pref.notif_quiet_start>pref.notif_quiet_end AND (local_time>=pref.notif_quiet_start OR local_time<pref.notif_quiet_end)) THEN RETURN false; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.promo_delivery_reservations r WHERE r.user_id=p_user AND r.source='marketing_email' AND r.reserved_at>now_at-interval '24 hours') THEN RETURN false; END IF;
 WITH historical AS (
  SELECT r.event_key AS key FROM public.promo_delivery_reservations r WHERE r.user_id=p_user AND r.reserved_at>now_at-interval '24 hours'
  UNION ALL
  SELECT CASE WHEN h.dedupe_key LIKE 'store_launch:%' THEN h.dedupe_key
   WHEN pc.deep_link_target->>'type'='store' AND pc.deep_link_target->>'id' IS NOT NULL THEN 'store_launch:'||(pc.deep_link_target->>'id')
   WHEN h.campaign_id IS NOT NULL THEN 'campaign:'||h.campaign_id::text
   WHEN h.dedupe_key IS NOT NULL THEN 'enqueue:'||h.dedupe_key ELSE 'legacy-history:'||h.id::text END
  FROM public.notification_history h LEFT JOIN public.push_campaigns pc ON pc.id=h.campaign_id
  WHERE h.user_id=p_user AND h.category IN ('promo','promos','store','drops') AND h.status<>'cancelled' AND h.created_at>now_at-interval '24 hours'
  UNION ALL
  SELECT CASE WHEN d.dedup_key LIKE 'store_launch:%' THEN d.dedup_key
   WHEN pc.deep_link_target->>'type'='store' AND pc.deep_link_target->>'id' IS NOT NULL THEN 'store_launch:'||(pc.deep_link_target->>'id')
   WHEN d.campaign_id IS NOT NULL THEN 'campaign:'||d.campaign_id::text
   WHEN d.dedup_key IS NOT NULL THEN 'enqueue:'||d.dedup_key ELSE 'legacy-delivery:'||d.id::text END
  FROM public.notification_deliveries d LEFT JOIN public.push_campaigns pc ON pc.id=d.campaign_id
  WHERE d.user_id=p_user AND d.category::text='promo' AND d.skipped_reason IS NULL AND d.sent_at>now_at-interval '24 hours'
 ) SELECT count(DISTINCT key) INTO other_events FROM historical WHERE key<>v_event_key;
 IF other_events>=2 THEN RETURN false; END IF;
 UPDATE public.promo_delivery_reservations r SET initial_reserved_at=coalesce(r.initial_reserved_at,r.reserved_at),reserved_at=now_at
  WHERE r.user_id=p_user AND r.event_key=v_event_key AND r.source='campaign_dispatch' AND r.campaign_id=c.id;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.push_promotional_start_allowed(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_promotional_start_allowed(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_push_campaign_snapshot(p_campaign_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; n integer; users_n integer;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR c.cancelled_at IS NOT NULL OR c.status NOT IN ('queued','scheduled','sending') THEN RETURN jsonb_build_object('state','inactive'); END IF;
 IF c.uncertain_count>0 THEN RETURN jsonb_build_object('state','blocked','reason','provider_outcome_uncertain'); END IF;
 IF to_jsonb(c)->>'journey_stage_id' IS NOT NULL AND NOT public.push_linked_journey_allowed(c.id,(c.audience->'user_ids'->>0)::uuid,false) THEN
  RETURN jsonb_build_object('state','blocked','reason','journey_authority_unavailable');
 END IF;
 IF c.audience_complete AND c.push_metrics_version=2 THEN
  IF c.recipients_prepared_at IS NULL THEN
   IF c.preparation_lease_until>clock_timestamp() THEN RETURN jsonb_build_object('state','busy'); END IF;
   UPDATE public.push_campaigns SET status='failed',error='pre_send_preparation_expired' WHERE id=c.id;
   RETURN jsonb_build_object('state','blocked','reason','pre_send_preparation_expired');
  END IF;
  RETURN jsonb_build_object('state','ready','campaign',c.dispatch_payload,'devices',c.audience_device_count,'recipients',c.audience_recipient_count,'prepared',true,'preparation_token',NULL);
 END IF;
 IF c.status='sending' OR c.sent_count<>0 OR c.delivered_count<>0 OR c.opened_count<>0 OR c.clicked_count<>0 OR c.failed_count<>0
  OR EXISTS(SELECT 1 FROM public.notification_history WHERE campaign_id=c.id)
  OR (c.scheduled_at IS NOT NULL AND c.scheduled_at>now()) THEN RAISE EXCEPTION 'push_legacy_or_not_due'; END IF;
 IF jsonb_typeof(c.audience)<>'object' OR c.audience->>'type' IS NULL THEN RAISE EXCEPTION 'push_audience_invalid'; END IF;
 INSERT INTO public.push_delivery_attempts(campaign_id,recipient_id,registration_id,registration_version,platform,preferences_snapshot)
 SELECT c.id,t.user_id,t.id,t.registration_version,t.platform,public.push_recipient_preferences(t.user_id)
 FROM public.fcm_tokens t WHERE t.user_id IN (SELECT public.omni_push_campaign_approved_users(c.id))
 AND t.user_id IN (SELECT public.push_campaign_audience_users(c.audience))
 AND (c.audience->'registration_ids' IS NULL OR t.id IN(SELECT value::uuid FROM jsonb_array_elements_text(c.audience->'registration_ids')))
 AND (c.audience->>'type'<>'topic' OR EXISTS(SELECT 1 FROM public.fcm_topic_subscriptions s WHERE s.token=t.token AND s.user_id=t.user_id AND s.topic=c.audience->>'topic'))
 ORDER BY t.id LIMIT 20001;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n>20000 THEN RAISE EXCEPTION 'push_audience_exceeds_20000_devices'; END IF;
 SELECT count(DISTINCT recipient_id) INTO users_n FROM public.push_delivery_attempts WHERE campaign_id=c.id;
 UPDATE public.push_campaigns SET status='sending',sent_at=clock_timestamp(),push_metrics_version=2,audience_snapshot_at=clock_timestamp(),audience_complete=true,
  audience_device_count=n,audience_recipient_count=users_n,preparation_token=gen_random_uuid(),preparation_lease_until=clock_timestamp()+interval '5 minutes',
  dispatch_payload=jsonb_build_object('id',c.id,'title',c.title,'body',c.body,'url',c.url,'image_url',c.image_url,'icon_url',c.icon_url,'category',c.category,'deep_link_target',c.deep_link_target,'audience',c.audience)
 WHERE id=c.id RETURNING * INTO c;
 RETURN jsonb_build_object('state','ready','campaign',c.dispatch_payload,'devices',n,'recipients',users_n,'prepared',false,'preparation_token',c.preparation_token);
END $$;

CREATE OR REPLACE FUNCTION public.read_push_campaign_snapshot_page(p_campaign_id uuid,p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.registration_id),'[]'::jsonb),
  'total',(SELECT audience_device_count FROM public.push_campaigns WHERE id=p_campaign_id AND audience_complete),
  'complete',true)
 FROM (SELECT d.id,d.registration_id,d.registration_version,d.recipient_id AS user_id,d.platform,d.preferences_snapshot AS preferences,
   EXISTS(SELECT 1 FROM public.fcm_tokens t WHERE t.id=d.registration_id AND t.user_id=d.recipient_id AND t.registration_version=d.registration_version) AS registration_current
  FROM public.push_delivery_attempts d WHERE d.campaign_id=p_campaign_id AND (p_after IS NULL OR d.registration_id>p_after)
  ORDER BY d.registration_id LIMIT 500) r
$$;

CREATE OR REPLACE FUNCTION public.prepare_push_campaign_recipients(p_campaign_id uuid,p_preparation_token uuid,p_registration_ids uuid[],p_category text,p_dedupe_key text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; n integer;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'sending' OR c.cancelled_at IS NOT NULL OR NOT c.audience_complete OR c.push_metrics_version<>2 THEN RAISE EXCEPTION 'push_campaign_not_ready'; END IF;
 IF c.recipients_prepared_at IS NOT NULL THEN RETURN jsonb_build_object('prepared',true,'replayed',true); END IF;
 IF p_preparation_token IS NULL OR c.preparation_token IS DISTINCT FROM p_preparation_token OR c.preparation_lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'push_preparation_lease_lost'; END IF;
 IF p_registration_ids IS NULL OR cardinality(p_registration_ids)>20000 OR
  EXISTS(SELECT 1 FROM unnest(p_registration_ids) x WHERE x IS NULL OR NOT EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.campaign_id=c.id AND d.registration_id=x)) THEN RAISE EXCEPTION 'push_recipient_binding_invalid'; END IF;
 INSERT INTO public.notification_history(user_id,campaign_id,title,body,url,image_url,icon_url,category,status,delivered_at,dedupe_key,push_metrics_version,push_state)
 SELECT DISTINCT d.recipient_id,c.id,c.dispatch_payload->>'title',c.dispatch_payload->>'body',c.dispatch_payload->>'url',c.dispatch_payload->>'image_url',c.dispatch_payload->>'icon_url',p_category,'queued',NULL::timestamptz,p_dedupe_key,2,'queued'
 FROM public.push_delivery_attempts d WHERE d.campaign_id=c.id AND d.registration_id=ANY(p_registration_ids);
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE public.push_delivery_attempts d SET notification_id=h.id FROM public.notification_history h
 WHERE d.campaign_id=c.id AND d.registration_id=ANY(p_registration_ids) AND h.campaign_id=c.id AND h.user_id=d.recipient_id AND h.push_metrics_version=2;
 UPDATE public.push_delivery_attempts SET state='skipped',error_code='recipient_policy',finished_at=clock_timestamp()
 WHERE campaign_id=c.id AND notification_id IS NULL;
 UPDATE public.push_campaigns SET recipients_prepared_at=clock_timestamp(),preparation_token=NULL,preparation_lease_until=NULL,eligible_recipient_count=n,
  eligible_device_count=(SELECT count(*) FROM public.push_delivery_attempts WHERE campaign_id=c.id AND notification_id IS NOT NULL)
 WHERE id=c.id;
 RETURN jsonb_build_object('prepared',true,'replayed',false,'recipients',n);
END $$;

-- Reconcile terminal campaigns too: cancellation, pause or a sibling failure
-- must not strand an expired provider start or erase its uncertainty evidence.
CREATE OR REPLACE FUNCTION public.reconcile_expired_push_deliveries(p_limit integer DEFAULT 20,p_campaign_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; lost integer; stopped integer; campaigns_n integer:=0; lost_n integer:=0; stopped_n integer:=0; more boolean;
BEGIN
 FOR c IN SELECT pc.* FROM public.push_campaigns pc WHERE pc.push_metrics_version=2
  AND (p_campaign_id IS NULL OR pc.id=p_campaign_id)
  AND EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.campaign_id=pc.id AND
   ((d.state='provider_started' AND d.lease_until<clock_timestamp())
    OR (pc.status IN ('cancelled','failed','sent') AND d.state IN ('queued','claimed') AND d.provider_started_at IS NULL)))
  ORDER BY pc.id LIMIT greatest(1,least(coalesce(p_limit,20),100)) FOR UPDATE SKIP LOCKED
 LOOP
  UPDATE public.push_delivery_attempts SET state='uncertain',error_code='provider_lease_expired',finished_at=clock_timestamp()
   WHERE campaign_id=c.id AND state='provider_started' AND lease_until<clock_timestamp();
  GET DIAGNOSTICS lost=ROW_COUNT;
  IF lost>0 THEN
   UPDATE public.push_campaigns SET uncertain_count=uncertain_count+lost,
    status=CASE WHEN status IN ('queued','scheduled','sending') THEN 'failed' ELSE status END,error='provider_outcome_uncertain' WHERE id=c.id;
  END IF;
  stopped:=0;
  IF lost>0 OR c.status IN ('cancelled','failed','sent') THEN
   UPDATE public.push_delivery_attempts SET state='skipped',error_code='campaign_stopped',finished_at=clock_timestamp()
    WHERE campaign_id=c.id AND state IN ('queued','claimed') AND provider_started_at IS NULL;
   GET DIAGNOSTICS stopped=ROW_COUNT;
  END IF;
  UPDATE public.notification_history h SET push_state=CASE
   WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='provider_accepted') THEN 'provider_accepted'
   WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='uncertain') THEN 'uncertain'
   WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state IN ('queued','claimed','provider_started')) THEN h.push_state
   WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='permanent_failure') THEN 'permanent_failure'
   WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='not_attempted') THEN 'not_attempted'
   ELSE 'skipped' END
   WHERE h.campaign_id=c.id AND h.push_metrics_version=2 AND h.push_received_at IS NULL;
  campaigns_n:=campaigns_n+1;lost_n:=lost_n+lost;stopped_n:=stopped_n+stopped;
 END LOOP;
 SELECT EXISTS(SELECT 1 FROM public.push_campaigns pc JOIN public.push_delivery_attempts d ON d.campaign_id=pc.id
  WHERE pc.push_metrics_version=2 AND (p_campaign_id IS NULL OR pc.id=p_campaign_id)
   AND ((d.state='provider_started' AND d.lease_until<clock_timestamp())
    OR (pc.status IN ('cancelled','failed','sent') AND d.state IN ('queued','claimed') AND d.provider_started_at IS NULL))) INTO more;
 RETURN jsonb_build_object('campaigns',campaigns_n,'uncertain',lost_n,'skipped',stopped_n,'complete',NOT more);
END $$;
REVOKE ALL ON FUNCTION public.reconcile_expired_push_deliveries(integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_expired_push_deliveries(integer,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_push_delivery_batch(p_campaign_id uuid,p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; result jsonb;
BEGIN
 PERFORM public.reconcile_expired_push_deliveries(1,p_campaign_id);
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'sending' OR c.cancelled_at IS NOT NULL OR c.recipients_prepared_at IS NULL OR c.uncertain_count>0 THEN RETURN '[]'::jsonb; END IF;
 UPDATE public.push_delivery_attempts SET state='queued',claim_token=NULL,lease_until=NULL
 WHERE campaign_id=c.id AND state='claimed' AND lease_until<clock_timestamp() AND provider_started_at IS NULL;
 WITH chosen AS (SELECT id FROM public.push_delivery_attempts WHERE campaign_id=c.id AND state='queued' AND notification_id IS NOT NULL ORDER BY id LIMIT greatest(1,least(coalesce(p_limit,20),20)) FOR UPDATE SKIP LOCKED),
 claimed AS (UPDATE public.push_delivery_attempts d SET state='claimed',claim_token=gen_random_uuid(),claimed_at=clock_timestamp(),lease_until=clock_timestamp()+interval '2 minutes',preferences_at_claim=public.push_recipient_preferences(d.recipient_id)
  FROM chosen WHERE d.id=chosen.id RETURNING d.*)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'campaign_id',d.campaign_id,'notification_id',d.notification_id,'user_id',d.recipient_id,'registration_id',d.registration_id,'registration_version',d.registration_version,'platform',d.platform,'claim_token',d.claim_token,'preferences',d.preferences_at_claim,'token',t.token) ORDER BY d.id),'[]'::jsonb)
 INTO result FROM claimed d LEFT JOIN public.fcm_tokens t ON t.id=d.registration_id AND t.user_id=d.recipient_id AND t.registration_version=d.registration_version;
 UPDATE public.notification_history h SET push_state='claimed' WHERE h.campaign_id=c.id AND h.push_state='queued'
  AND EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='claimed');
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.start_push_delivery(p_id uuid,p_claim_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.push_delivery_attempts%ROWTYPE; c public.push_campaigns%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=(SELECT campaign_id FROM public.push_delivery_attempts WHERE id=p_id) FOR UPDATE;
 SELECT * INTO d FROM public.push_delivery_attempts WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR d.state<>'claimed' OR d.claim_token IS DISTINCT FROM p_claim_token OR d.lease_until<=clock_timestamp()
  OR c.status<>'sending' OR c.cancelled_at IS NOT NULL OR c.uncertain_count>0 THEN RETURN false; END IF;
 -- Inbox read/click updates do not take campaign or attempt locks. Acquire
 -- their exact history row now so the final state write cannot wait after
 -- source, recipient, promotional, journey and lease authorization.
 PERFORM 1 FROM public.notification_history WHERE id=d.notification_id AND user_id=d.recipient_id
  AND campaign_id=c.id AND push_metrics_version=2 FOR UPDATE;
 IF NOT FOUND THEN
  UPDATE public.push_delivery_attempts SET state='skipped',error_code='notification_history_changed',finished_at=clock_timestamp() WHERE id=d.id; RETURN false;
 END IF;
 -- Product source triggers must not introduce a wait after final checks.
 -- Lock source now; the retained trigger rechecks the same already-held row.
 IF NOT public.push_producer_source_allowed(c.id) THEN
  UPDATE public.push_delivery_attempts SET state='skipped',error_code='producer_source_authority_unavailable',finished_at=clock_timestamp() WHERE id=d.id; RETURN false;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.fcm_tokens t WHERE t.id=d.registration_id AND t.user_id=d.recipient_id AND t.registration_version=d.registration_version)
  OR public.push_recipient_preferences(d.recipient_id) IS DISTINCT FROM d.preferences_at_claim
  OR NOT EXISTS(SELECT 1 FROM public.push_campaign_audience_users(c.audience) AS u WHERE u=d.recipient_id)
  OR NOT EXISTS(SELECT 1 FROM public.omni_push_campaign_approved_users(c.id) AS u WHERE u=d.recipient_id)
  OR (c.audience->>'type'='topic' AND NOT EXISTS(SELECT 1 FROM public.fcm_tokens t JOIN public.fcm_topic_subscriptions s ON s.token=t.token AND s.user_id=t.user_id WHERE t.id=d.registration_id AND s.topic=c.audience->>'topic')) THEN
  UPDATE public.push_delivery_attempts SET state='skipped',error_code='registration_or_preferences_changed',finished_at=clock_timestamp() WHERE id=d.id; RETURN false;
 END IF;
 IF NOT public.push_promotional_start_allowed(c.id,d.recipient_id) THEN
  UPDATE public.push_delivery_attempts SET state='skipped',error_code='promotional_policy_changed',finished_at=clock_timestamp() WHERE id=d.id; RETURN false;
 END IF;
 IF NOT public.push_linked_journey_allowed(c.id,d.recipient_id,true) THEN
  UPDATE public.push_delivery_attempts SET state='skipped',error_code='journey_authority_changed',finished_at=clock_timestamp() WHERE id=d.id; RETURN false;
 END IF;
 -- Optional source/journey guards may wait after the initial claim check.
 -- Raise, rather than return, so their start receipts and cap retiming roll
 -- back atomically when this device claim has expired before provider IO.
 IF d.lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'push_claim_expired_before_provider'; END IF;
 UPDATE public.push_delivery_attempts SET state='provider_started',provider_started_at=clock_timestamp() WHERE id=d.id;
 UPDATE public.notification_history SET push_state='provider_started' WHERE id=d.notification_id AND push_received_at IS NULL AND push_state IN ('queued','claimed');
 UPDATE public.push_campaigns SET provider_started_count=provider_started_count+1 WHERE id=c.id;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.settle_push_delivery(p_id uuid,p_claim_token uuid,p_outcome text,p_message_id text DEFAULT NULL,p_error_code text DEFAULT NULL,p_invalid_token boolean DEFAULT false,p_token text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.push_delivery_attempts%ROWTYPE; c public.push_campaigns%ROWTYPE; final_state text; cleaned boolean:=false;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=(SELECT campaign_id FROM public.push_delivery_attempts WHERE id=p_id) FOR UPDATE;
 SELECT * INTO d FROM public.push_delivery_attempts WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR d.claim_token IS DISTINCT FROM p_claim_token THEN RAISE EXCEPTION 'push_claim_lost'; END IF;
 final_state:=CASE p_outcome WHEN 'accepted' THEN 'provider_accepted' WHEN 'rejected' THEN 'permanent_failure' WHEN 'unknown' THEN 'uncertain' WHEN 'not_attempted' THEN 'not_attempted' WHEN 'skipped' THEN 'skipped' ELSE NULL END;
 IF final_state IS NULL OR (p_outcome='accepted' AND (p_message_id IS NULL OR p_message_id!~'^projects/[A-Za-z0-9_-]+/messages/[^[:space:]/]+$')) THEN RAISE EXCEPTION 'push_outcome_invalid'; END IF;
 IF d.state NOT IN ('claimed','provider_started') THEN
  IF d.state=final_state AND d.provider_message_id IS NOT DISTINCT FROM p_message_id THEN RETURN jsonb_build_object('settled',true,'replayed',true,'registration_removed',false); END IF;
  RAISE EXCEPTION 'push_outcome_already_final';
 END IF;
 IF p_outcome IN ('accepted','rejected','unknown') AND d.provider_started_at IS NULL THEN RAISE EXCEPTION 'push_provider_not_started'; END IF;
 IF p_outcome='skipped' AND d.provider_started_at IS NOT NULL THEN RAISE EXCEPTION 'push_started_cannot_skip'; END IF;
 UPDATE public.push_delivery_attempts SET state=final_state,finished_at=clock_timestamp(),provider_message_id=p_message_id,
  provider_accepted_at=CASE WHEN p_outcome='accepted' THEN clock_timestamp() ELSE NULL END,error_code=left(p_error_code,100) WHERE id=d.id;
 UPDATE public.push_campaigns SET provider_accepted_count=provider_accepted_count+(p_outcome='accepted')::int,
  sent_count=sent_count+(p_outcome='accepted')::int,permanent_failure_count=permanent_failure_count+(p_outcome='rejected')::int,
  failed_count=failed_count+(p_outcome IN ('rejected','not_attempted'))::int,uncertain_count=uncertain_count+(p_outcome='unknown')::int,
  status=CASE WHEN p_outcome='unknown' AND status IN ('queued','scheduled','sending') THEN 'failed' ELSE status END,error=CASE WHEN p_outcome='unknown' THEN 'provider_outcome_uncertain' ELSE error END WHERE id=c.id;
 -- A provider result can arrive after a device receipt. Never demote it, and
 -- never let one failed device overwrite another device's successful receipt.
 UPDATE public.notification_history h SET push_state=CASE
  WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts a WHERE a.notification_id=h.id AND a.state='provider_accepted') THEN 'provider_accepted'
  WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts a WHERE a.notification_id=h.id AND a.state='uncertain') THEN 'uncertain'
  WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts a WHERE a.notification_id=h.id AND a.state IN ('queued','claimed','provider_started')) THEN h.push_state
  WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts a WHERE a.notification_id=h.id AND a.state='permanent_failure') THEN 'permanent_failure'
  WHEN EXISTS(SELECT 1 FROM public.push_delivery_attempts a WHERE a.notification_id=h.id AND a.state='not_attempted') THEN 'not_attempted'
  ELSE 'skipped' END
 WHERE h.id=d.notification_id AND h.push_received_at IS NULL;
 IF p_invalid_token AND p_outcome='rejected' AND p_error_code='fcm_unregistered' AND p_token IS NOT NULL THEN
  cleaned:=public.delete_stale_fcm_registration(d.registration_id,d.recipient_id,p_token,d.registration_version);
 END IF;
 RETURN jsonb_build_object('settled',true,'replayed',false,'registration_removed',cleaned);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_push_campaign_v2(p_campaign_id uuid,p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.push_campaigns%ROWTYPE; stopped integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'push_admin_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR c.status NOT IN ('draft','queued','scheduled','sending') THEN RETURN jsonb_build_object('cancelled',false); END IF;
 UPDATE public.push_campaigns SET status='cancelled',cancelled_at=clock_timestamp() WHERE id=c.id;
 UPDATE public.push_delivery_attempts SET state='skipped',error_code='campaign_cancelled',finished_at=clock_timestamp()
  WHERE campaign_id=c.id AND state IN ('queued','claimed') AND provider_started_at IS NULL;
 GET DIAGNOSTICS stopped=ROW_COUNT;
 UPDATE public.notification_history h SET push_state='skipped' WHERE h.campaign_id=c.id AND h.push_metrics_version=2 AND h.push_received_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state<>'skipped');
 RETURN jsonb_build_object('cancelled',true,'prevented_device_attempts',stopped,'provider_started_count',c.provider_started_count);
END $$;
REVOKE ALL ON FUNCTION public.cancel_push_campaign_v2(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_push_campaign_v2(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.finish_push_campaign(p_campaign_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.push_campaigns%ROWTYPE; pending integer; skipped integer;
BEGIN
 SELECT * INTO c FROM public.push_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR c.push_metrics_version<>2 THEN RAISE EXCEPTION 'push_campaign_not_found'; END IF;
 SELECT count(*) FILTER(WHERE state IN ('queued','claimed','provider_started')),count(*) FILTER(WHERE state='skipped') INTO pending,skipped FROM public.push_delivery_attempts WHERE campaign_id=c.id;
 IF pending=0 AND c.recipients_prepared_at IS NOT NULL AND c.status='sending' THEN
  UPDATE public.push_campaigns SET status=CASE WHEN uncertain_count>0 OR (failed_count>0 AND provider_accepted_count=0) THEN 'failed' ELSE 'sent' END,
   error=CASE WHEN uncertain_count>0 THEN 'provider_outcome_uncertain' WHEN failed_count>0 AND provider_accepted_count=0 THEN 'push_provider_rejected' ELSE NULL END WHERE id=c.id RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('id',c.id,'state',c.status,'provider_accepted',c.provider_accepted_count,'failed',c.failed_count,'uncertain',c.uncertain_count,'received',c.received_count,'displayed',c.displayed_count,'opened',c.opened_count,'clicked',c.clicked_count,'skipped',skipped,'pending',pending,'audience_complete',c.audience_complete,'metrics_version',2);
END $$;

CREATE OR REPLACE FUNCTION public.record_push_tracking_receipt(
 p_delivery_id uuid,p_notification_id uuid,p_campaign_id uuid,p_recipient_id uuid,p_registration_id uuid,p_registration_version uuid,p_expires_at timestamptz,p_event text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.push_delivery_attempts%ROWTYPE; h public.notification_history%ROWTYPE; stamped timestamptz:=clock_timestamp(); n integer;
 receive_event boolean; open_event boolean; receive_new boolean; display_new boolean; open_new boolean; click_new boolean;
BEGIN
 -- Lock in the same order as provider settlement. Aggregate arithmetic is in
 -- this transaction; a replay or later failure cannot leave a partial count.
 PERFORM 1 FROM public.push_campaigns WHERE id=p_campaign_id AND push_metrics_version=2 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'push_receipt_binding_invalid'; END IF;
 SELECT * INTO d FROM public.push_delivery_attempts WHERE id=p_delivery_id FOR UPDATE;
 IF NOT FOUND OR d.notification_id IS DISTINCT FROM p_notification_id OR d.campaign_id IS DISTINCT FROM p_campaign_id
  OR d.recipient_id IS DISTINCT FROM p_recipient_id OR d.registration_id IS DISTINCT FROM p_registration_id
  OR d.registration_version IS DISTINCT FROM p_registration_version OR d.provider_started_at IS NULL
  OR p_expires_at IS NULL OR p_expires_at<=stamped OR p_expires_at>d.provider_started_at+interval '8 days'
  OR d.provider_started_at<stamped-interval '8 days' OR d.provider_started_at>stamped
  OR p_event IS NULL OR p_event NOT IN ('received','displayed','opened','clicked','route_resolved','route_failed','installed') THEN RAISE EXCEPTION 'push_receipt_binding_invalid'; END IF;
 SELECT * INTO h FROM public.notification_history WHERE id=d.notification_id FOR UPDATE;
 IF NOT FOUND OR h.user_id IS DISTINCT FROM d.recipient_id OR h.campaign_id IS DISTINCT FROM d.campaign_id OR h.push_metrics_version<>2 THEN RAISE EXCEPTION 'push_receipt_binding_invalid'; END IF;
 INSERT INTO public.push_tracking_receipts(delivery_id,event_type,recorded_at) VALUES(d.id,p_event,stamped) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n=0 THEN RETURN jsonb_build_object('recorded',true,'duplicate',true,'metrics_version',2); END IF;
 receive_event:=p_event IN ('received','displayed','opened','clicked');
 open_event:=p_event IN ('opened','clicked');
 receive_new:=receive_event AND h.push_received_at IS NULL;
 display_new:=p_event='displayed' AND h.push_displayed_at IS NULL;
 open_new:=open_event AND h.push_opened_at IS NULL;
 click_new:=p_event='clicked' AND h.push_clicked_at IS NULL;
 UPDATE public.push_delivery_attempts SET received_at=CASE WHEN receive_event THEN coalesce(received_at,stamped) ELSE received_at END,
  displayed_at=CASE WHEN p_event='displayed' THEN coalesce(displayed_at,stamped) ELSE displayed_at END,
  opened_at=CASE WHEN open_event THEN coalesce(opened_at,stamped) ELSE opened_at END,
  clicked_at=CASE WHEN p_event='clicked' THEN coalesce(clicked_at,stamped) ELSE clicked_at END WHERE id=d.id;
 UPDATE public.notification_history SET push_received_at=CASE WHEN receive_new THEN stamped ELSE push_received_at END,
  push_displayed_at=CASE WHEN display_new THEN stamped ELSE push_displayed_at END,push_opened_at=CASE WHEN open_new THEN stamped ELSE push_opened_at END,
  push_clicked_at=CASE WHEN click_new THEN stamped ELSE push_clicked_at END,
  delivered_at=CASE WHEN receive_new THEN stamped ELSE delivered_at END,
  push_state=CASE WHEN p_event='clicked' OR push_clicked_at IS NOT NULL THEN 'clicked' WHEN open_event OR push_opened_at IS NOT NULL THEN 'opened'
   WHEN p_event='displayed' OR push_displayed_at IS NOT NULL THEN 'displayed' WHEN receive_event OR push_received_at IS NOT NULL THEN 'device_received' ELSE push_state END,
  status=CASE WHEN receive_event THEN 'delivered' ELSE status END WHERE id=h.id;
 UPDATE public.push_campaigns SET received_count=received_count+receive_new::int,delivered_count=delivered_count+receive_new::int,
  displayed_count=displayed_count+display_new::int,opened_count=opened_count+open_new::int,clicked_count=clicked_count+click_new::int WHERE id=d.campaign_id;
 RETURN jsonb_build_object('recorded',true,'duplicate',false,'metrics_version',2);
END $$;

-- Full aggregates run inside PostgreSQL; PostgREST row limits never become totals.
CREATE OR REPLACE FUNCTION public.read_push_campaign_metrics(p_campaign_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('campaign',jsonb_build_object(
  'id',c.id,'title',c.title,'body',c.body,'url',c.url,'audience',c.audience,'deep_link_target',c.deep_link_target,
  'status',c.status,'scheduled_at',c.scheduled_at,'sent_at',c.sent_at,'created_at',c.created_at,'cancelled_at',c.cancelled_at,
  'category',c.category,'is_test',coalesce(c.is_test,false),'error',c.error,'push_metrics_version',c.push_metrics_version,
  'proof_state',CASE WHEN c.push_metrics_version=2 THEN 'verified_receipts' ELSE 'legacy_ambiguous' END,
  'audience_complete',c.audience_complete,'audience_device_count',c.audience_device_count,'audience_recipient_count',c.audience_recipient_count,
  'eligible_device_count',CASE WHEN c.push_metrics_version=2 THEN c.eligible_device_count END,
  'eligible_recipient_count',CASE WHEN c.push_metrics_version=2 THEN c.eligible_recipient_count END,
  'provider_started_count',CASE WHEN c.push_metrics_version=2 THEN c.provider_started_count END,
  'provider_accepted_count',CASE WHEN c.push_metrics_version=2 THEN c.provider_accepted_count END,
  'permanent_failure_count',CASE WHEN c.push_metrics_version=2 THEN c.permanent_failure_count END,
  'uncertain_count',CASE WHEN c.push_metrics_version=2 THEN c.uncertain_count END,
  'received_count',CASE WHEN c.push_metrics_version=2 THEN c.received_count END,
  'displayed_count',CASE WHEN c.push_metrics_version=2 THEN c.displayed_count END,
  'sent_count',CASE WHEN c.push_metrics_version=2 THEN c.provider_accepted_count END,
  'delivered_count',CASE WHEN c.push_metrics_version=2 THEN c.received_count END,
  'opened_count',CASE WHEN c.push_metrics_version=2 THEN c.opened_count END,
  'clicked_count',CASE WHEN c.push_metrics_version=2 THEN c.clicked_count END,
  'failed_count',CASE WHEN c.push_metrics_version=2 THEN c.failed_count END),
 'historyAggregates',jsonb_build_object(
  'total',(SELECT count(*) FROM public.notification_history WHERE campaign_id=c.id),
  'provider_accepted',CASE WHEN c.push_metrics_version=2 THEN (SELECT count(DISTINCT recipient_id) FROM public.push_delivery_attempts WHERE campaign_id=c.id AND state='provider_accepted') END,
  'received',CASE WHEN c.push_metrics_version=2 THEN c.received_count END,
  'displayed',CASE WHEN c.push_metrics_version=2 THEN c.displayed_count END,
  'opened',CASE WHEN c.push_metrics_version=2 THEN c.opened_count END,
  'clicked',CASE WHEN c.push_metrics_version=2 THEN c.clicked_count END,
  'failed',CASE WHEN c.push_metrics_version=2 THEN (SELECT count(*) FROM public.notification_history WHERE campaign_id=c.id AND push_state IN ('permanent_failure','not_attempted')) END,
  'uncertain',CASE WHEN c.push_metrics_version=2 THEN (SELECT count(DISTINCT recipient_id) FROM public.push_delivery_attempts WHERE campaign_id=c.id AND state='uncertain') END),
 'complete',true) FROM public.push_campaigns c WHERE c.id=p_campaign_id
$$;

CREATE OR REPLACE FUNCTION public.read_push_campaign_monitoring(p_limit integer DEFAULT 50,p_category text DEFAULT NULL,p_status text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 WITH matching AS (SELECT id,created_at FROM public.push_campaigns WHERE (p_category IS NULL OR category=p_category) AND (p_status IS NULL OR status=p_status)),
 page AS (SELECT * FROM matching ORDER BY created_at DESC,id LIMIT greatest(1,least(coalesce(p_limit,50),200))),
 recent AS (SELECT floor(extract(epoch FROM (now()-push_received_at))/3600)::integer AS age,count(*) n
  FROM public.notification_history WHERE push_metrics_version=2 AND push_received_at>now()-interval '24 hours' AND push_received_at<=now() GROUP BY 1),
 trend AS (SELECT coalesce(jsonb_agg(coalesce(r.n,0) ORDER BY h.age DESC),'[]'::jsonb) data FROM generate_series(0,23) h(age) LEFT JOIN recent r USING(age))
 SELECT jsonb_build_object('campaigns',coalesce((SELECT jsonb_agg(public.read_push_campaign_metrics(id)->'campaign' ORDER BY created_at DESC,id) FROM page),'[]'::jsonb),
  'total_campaigns',(SELECT count(*) FROM matching),'complete',(SELECT count(*) FROM matching)<=(SELECT count(*) FROM page),
  'trend24h',(SELECT data FROM trend),'trend_scope','all_verified_campaigns')
$$;

CREATE OR REPLACE FUNCTION public.read_push_campaign_deliveries(p_campaign_id uuid,p_status text DEFAULT 'all',p_after uuid DEFAULT NULL,p_limit integer DEFAULT 200) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb; stats jsonb;
BEGIN
 IF p_status IS NULL OR p_status NOT IN ('all','received','displayed','provider_accepted','failed','uncertain','opened','clicked','legacy_ambiguous') THEN RAISE EXCEPTION 'push_filter_invalid'; END IF;
 stats:=public.read_push_campaign_metrics(p_campaign_id);
 IF stats IS NULL THEN RAISE EXCEPTION 'push_campaign_not_found'; END IF;
 WITH matching AS (SELECT h.* FROM public.notification_history h WHERE h.campaign_id=p_campaign_id AND
  (p_status='all' OR (p_status='legacy_ambiguous' AND h.push_metrics_version<>2) OR (h.push_metrics_version=2 AND
   ((p_status='received' AND h.push_received_at IS NOT NULL) OR (p_status='displayed' AND h.push_displayed_at IS NOT NULL)
    OR (p_status='opened' AND h.push_opened_at IS NOT NULL) OR (p_status='clicked' AND h.push_clicked_at IS NOT NULL)
    OR (p_status='failed' AND h.push_state IN ('permanent_failure','not_attempted')) OR (p_status='uncertain' AND EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='uncertain'))
    OR (p_status='provider_accepted' AND EXISTS(SELECT 1 FROM public.push_delivery_attempts d WHERE d.notification_id=h.id AND d.state='provider_accepted')))))),
 page AS (SELECT * FROM matching WHERE p_after IS NULL OR id>p_after ORDER BY id LIMIT greatest(1,least(coalesce(p_limit,200),500))),
 last_row AS (SELECT id FROM page ORDER BY id DESC LIMIT 1),
 remaining AS (SELECT EXISTS(SELECT 1 FROM matching WHERE id>(SELECT id FROM last_row)) more)
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
  'id',h.id,'user_id',h.user_id,'title',h.title,'body',h.body,'url',h.url,'category',h.category,'created_at',h.created_at,
  'recipient_name',coalesce(nullif(p.display_name,''),nullif(p.username,''),left(h.user_id::text,8)),
  'status',CASE WHEN h.push_metrics_version=2 THEN h.push_state ELSE 'legacy_ambiguous' END,'metrics_version',h.push_metrics_version,
  'received_at',CASE WHEN h.push_metrics_version=2 THEN h.push_received_at END,
  'displayed_at',CASE WHEN h.push_metrics_version=2 THEN h.push_displayed_at END,
  'opened_at',CASE WHEN h.push_metrics_version=2 THEN h.push_opened_at END,
  'clicked_at',CASE WHEN h.push_metrics_version=2 THEN h.push_clicked_at END) ORDER BY h.id)
  FROM page h LEFT JOIN public.profiles p ON p.id=h.user_id),'[]'::jsonb),
  'totals',stats->'historyAggregates','matched',(SELECT count(*) FROM matching),
  'next_cursor',CASE WHEN (SELECT more FROM remaining) THEN (SELECT id FROM last_row) END,
  'complete',NOT (SELECT more FROM remaining),'metrics_version',stats->'campaign'->'push_metrics_version') INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.read_push_recent_failures(p_campaign_id uuid DEFAULT NULL,p_limit integer DEFAULT 50) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id),'[]'::jsonb))
 FROM (SELECT d.id,d.campaign_id,c.title,c.category,d.state AS status,d.error_code,coalesce(d.finished_at,d.created_at) AS created_at
  FROM public.push_delivery_attempts d JOIN public.push_campaigns c ON c.id=d.campaign_id
  WHERE d.state IN ('permanent_failure','uncertain','not_attempted') AND (p_campaign_id IS NULL OR d.campaign_id=p_campaign_id)
  ORDER BY coalesce(d.finished_at,d.created_at) DESC,d.id LIMIT greatest(1,least(coalesce(p_limit,50),100))) r
$$;
REVOKE ALL ON FUNCTION public.read_push_recent_failures(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_recent_failures(uuid,integer) TO service_role;

-- This diagnostic projection belongs to the current administrator's own test
-- campaigns. Provider timestamps and signed receipts retain separate provenance;
-- old/manual event rows never establish device delivery.
CREATE OR REPLACE FUNCTION public.read_push_self_test_events(p_actor uuid,p_limit integer DEFAULT 50) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'push_admin_required' USING ERRCODE='42501'; END IF;
 WITH campaigns AS (
  SELECT c.* FROM public.push_campaigns c WHERE c.is_test AND c.created_by=p_actor
   AND c.audience->>'type'='tokens' AND c.audience->'user_ids'=jsonb_build_array(p_actor::text)
 ), attempts AS (
  SELECT d.*,c.deep_link_target,c.url FROM public.push_delivery_attempts d JOIN campaigns c ON c.id=d.campaign_id
   WHERE d.recipient_id=p_actor AND c.push_metrics_version=2
 ), events AS (
  SELECT c.id::text||':created' AS id,c.id AS campaign_id,c.deep_link_target->>'type' AS target_type,
   c.deep_link_target->>'id' AS target_id,c.url AS resolved_route,'campaign_created'::text AS event,
   NULL::text AS platform,NULL::boolean AS installed,NULL::text AS error,c.created_at,'campaign_record'::text AS evidence
  FROM campaigns c
  UNION ALL
  SELECT d.id::text||':'||v.event,d.campaign_id,d.deep_link_target->>'type',d.deep_link_target->>'id',d.url,
   v.event,d.platform,NULL::boolean,v.error,v.stamped,'provider_attempt'
  FROM attempts d CROSS JOIN LATERAL (VALUES
   ('queued',d.created_at,NULL::text),('claimed',d.claimed_at,NULL::text),
   ('provider_started',d.provider_started_at,NULL::text),('provider_accepted',d.provider_accepted_at,NULL::text),
   (d.state,CASE WHEN d.state IN ('permanent_failure','uncertain','not_attempted','skipped') THEN d.finished_at END,d.error_code)
  ) v(event,stamped,error) WHERE v.stamped IS NOT NULL
  UNION ALL
  SELECT d.id::text||':receipt:'||r.event_type,d.campaign_id,d.deep_link_target->>'type',d.deep_link_target->>'id',d.url,
   r.event_type,d.platform,CASE WHEN r.event_type='installed' THEN true END,NULL::text,r.recorded_at,'signed_receipt'
  FROM attempts d JOIN public.push_tracking_receipts r ON r.delivery_id=d.id
  UNION ALL
  SELECT 'legacy:'||e.id::text,e.campaign_id,e.target_type,e.target_id,e.resolved_route,e.event,e.platform,
   e.installed,e.error,e.created_at,'legacy_unverified'
  FROM public.deep_link_test_events e WHERE e.admin_id=p_actor
 ), page AS (SELECT * FROM events ORDER BY created_at DESC,id LIMIT greatest(1,least(coalesce(p_limit,50),100)))
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY created_at DESC,id) FROM page p),'[]'::jsonb),
  'total',(SELECT count(*) FROM events),'complete',(SELECT count(*) FROM events)<=(SELECT count(*) FROM page)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.read_push_self_test_events(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_self_test_events(uuid,integer) TO service_role;

REVOKE ALL ON FUNCTION public.read_push_campaign_metrics(uuid),public.read_push_campaign_monitoring(integer,text,text),public.read_push_campaign_deliveries(uuid,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_push_campaign_metrics(uuid),public.read_push_campaign_monitoring(integer,text,text),public.read_push_campaign_deliveries(uuid,text,uuid,integer) TO service_role;

-- No end-user may forge the newly added campaign evidence through its broad
-- legacy admin UPDATE grant. Existing campaign editing remains available.
CREATE OR REPLACE FUNCTION public.protect_push_campaign_evidence() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_user NOT IN ('postgres','service_role','supabase_admin') AND (NEW.push_metrics_version<>1 OR NEW.audience_complete OR NEW.dispatch_payload IS NOT NULL OR NEW.provider_started_count<>0 OR NEW.provider_accepted_count<>0 OR NEW.received_count<>0 OR NEW.opened_count<>0 OR NEW.clicked_count<>0 OR NEW.displayed_count<>0 OR NEW.uncertain_count<>0 OR NEW.permanent_failure_count<>0) THEN RAISE EXCEPTION 'push_evidence_service_only' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 IF current_user NOT IN ('postgres','service_role','supabase_admin') AND
  (to_jsonb(NEW)-ARRAY['title','body','url','icon_url','image_url','audience','category','deep_link_target','is_test','scheduled_at','status','cancelled_at','updated_at'])
   IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['title','body','url','icon_url','image_url','audience','category','deep_link_target','is_test','scheduled_at','status','cancelled_at','updated_at'])
 THEN RAISE EXCEPTION 'push_evidence_service_only' USING ERRCODE='42501'; END IF;
 IF OLD.audience_complete AND (NEW.title IS DISTINCT FROM OLD.title OR NEW.body IS DISTINCT FROM OLD.body OR NEW.audience IS DISTINCT FROM OLD.audience OR NEW.url IS DISTINCT FROM OLD.url OR NEW.icon_url IS DISTINCT FROM OLD.icon_url OR NEW.image_url IS DISTINCT FROM OLD.image_url OR NEW.category IS DISTINCT FROM OLD.category OR NEW.deep_link_target IS DISTINCT FROM OLD.deep_link_target OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at)
 THEN RAISE EXCEPTION 'push_campaign_snapshot_immutable'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_push_campaign_evidence ON public.push_campaigns;
CREATE TRIGGER protect_push_campaign_evidence BEFORE INSERT OR UPDATE ON public.push_campaigns FOR EACH ROW EXECUTE FUNCTION public.protect_push_campaign_evidence();

REVOKE ALL ON FUNCTION public.push_recipient_preferences(uuid),public.push_campaign_audience_users(jsonb),public.prepare_push_campaign_snapshot(uuid),public.read_push_campaign_snapshot_page(uuid,uuid),public.prepare_push_campaign_recipients(uuid,uuid,uuid[],text,text),public.claim_push_delivery_batch(uuid,integer),public.start_push_delivery(uuid,uuid),public.settle_push_delivery(uuid,uuid,text,text,text,boolean,text),public.finish_push_campaign(uuid),public.record_push_tracking_receipt(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text),public.protect_push_campaign_evidence() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_recipient_preferences(uuid),public.push_campaign_audience_users(jsonb),public.prepare_push_campaign_snapshot(uuid),public.read_push_campaign_snapshot_page(uuid,uuid),public.prepare_push_campaign_recipients(uuid,uuid,uuid[],text,text),public.claim_push_delivery_batch(uuid,integer),public.start_push_delivery(uuid,uuid),public.settle_push_delivery(uuid,uuid,text,text,text,boolean,text),public.finish_push_campaign(uuid),public.record_push_tracking_receipt(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
