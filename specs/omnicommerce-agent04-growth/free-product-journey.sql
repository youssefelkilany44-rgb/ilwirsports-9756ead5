-- Agent04 candidate: durable free-product follow-up authority. DEFAULT OFF.
-- Dependencies: Agent02 free-reward-core + welcome-money-integrity; existing
-- entitlement, marketing consent/promo ledgers; marketing-email-campaign.sql;
-- root push receipts v2 + push-campaign-approval.sql. Agent05 owns migration slot.
-- No financial writes, no reward issuance, no provider IO and no new cron.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Private clock boundary; production always uses database wall clock. Disposable
-- fixtures can replace only this function to test immutable horizons/quiet time.
CREATE FUNCTION public.omni_free_journey_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$ SELECT clock_timestamp() $$;
REVOKE ALL ON FUNCTION public.omni_free_journey_now() FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.omni_free_journey_policies (
 source_product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE RESTRICT,
 enabled boolean NOT NULL DEFAULT false,
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 channel text NOT NULL CHECK(channel IN ('email','push')),
 locale text NOT NULL DEFAULT 'en' CHECK(locale='en'),
 stages jsonb NOT NULL CHECK(jsonb_typeof(stages)='array' AND jsonb_array_length(stages) BETWEEN 1 AND 3),
 configured_by uuid NOT NULL,
 configured_at timestamptz NOT NULL DEFAULT public.omni_free_journey_now(),
 activated_at timestamptz
);
CREATE TABLE public.omni_free_journeys (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 family text NOT NULL DEFAULT 'free_product_to_paid' CHECK(family='free_product_to_paid'),
 grant_id uuid NOT NULL UNIQUE,
 source_claim_id uuid NOT NULL,
 source_product_id uuid NOT NULL,
 source_order_id uuid NOT NULL,
 entitlement_id uuid NOT NULL,
 access_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK(ends_at>access_at AND ends_at<=access_at+interval '504 hours'),
 grant_expires_at timestamptz NOT NULL,
 policy_revision uuid NOT NULL,
 policy_snapshot jsonb NOT NULL,
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','stopped','review','cancelled','completed')),
 reason text,
 cancelled_by uuid,
 cancelled_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT public.omni_free_journey_now(),
 UNIQUE(user_id,family)
);
CREATE TABLE public.omni_free_journey_contacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 journey_id uuid NOT NULL REFERENCES public.omni_free_journeys(id) ON DELETE RESTRICT,
 stage integer NOT NULL CHECK(stage BETWEEN 1 AND 3),
 day integer NOT NULL CHECK(day BETWEEN 0 AND 20),
 channel text NOT NULL CHECK(channel IN ('email','push')),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 80),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 120),
 due_at timestamptz NOT NULL,
 next_attempt_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','claimed','awaiting_push','provider_started','accepted','suppressed','skipped','failed','ambiguous','missed')),
 reason text,
 payload jsonb,
 reward_receipt jsonb,
 lease_token uuid,
 lease_until timestamptz,
 provider_started_at timestamptz,
 provider_accepted_at timestamptz,
 provider_message_id text,
 push_campaign_id uuid UNIQUE,
 settled_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT public.omni_free_journey_now(),
 UNIQUE(journey_id,stage),
 UNIQUE(journey_id,day),
 CHECK((lease_token IS NULL)=(lease_until IS NULL))
);
CREATE TABLE public.omni_free_journey_stops (
 -- Deliberately no FK: a source-row trigger must not acquire an implicit
 -- journey KEY SHARE lock against the provider's journey -> source fence.
 -- Only the private trigger inserts IDs selected from existing enrollments.
 journey_id uuid PRIMARY KEY,
 reason text NOT NULL CHECK(reason IN ('consent_withdrawn','access_revoked','minimal_mode')),
 recorded_at timestamptz NOT NULL DEFAULT public.omni_free_journey_now()
);
ALTER TABLE public.omni_free_journey_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_free_journey_stops FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_free_journey_stops TO service_role;
CREATE INDEX omni_free_journey_contacts_due ON public.omni_free_journey_contacts(next_attempt_at,id)
 WHERE state IN ('waiting','claimed','awaiting_push','provider_started');
ALTER TABLE public.push_campaigns ADD COLUMN journey_stage_id uuid REFERENCES public.omni_free_journey_contacts(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX push_campaigns_journey_stage_key ON public.push_campaigns(journey_stage_id) WHERE journey_stage_id IS NOT NULL;
ALTER TABLE public.omni_free_journey_contacts ADD CONSTRAINT omni_free_journey_push_campaign_fk
 FOREIGN KEY(push_campaign_id) REFERENCES public.push_campaigns(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE public.omni_free_journey_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_free_journeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_free_journey_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_free_journey_policies,public.omni_free_journeys,public.omni_free_journey_contacts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_free_journey_policies,public.omni_free_journeys,public.omni_free_journey_contacts TO service_role;

CREATE FUNCTION public.omni_free_journey_service() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'free_journey_service_required' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.omni_free_journey_service() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_free_journey_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='omni_free_journeys' THEN
  IF (to_jsonb(NEW)-ARRAY['state','reason','cancelled_by','cancelled_at']) IS DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['state','reason','cancelled_by','cancelled_at']) THEN RAISE EXCEPTION 'free_journey_anchor_immutable'; END IF;
  IF OLD.state<>'active' AND NEW.state IS DISTINCT FROM OLD.state THEN RAISE EXCEPTION 'free_journey_terminal'; END IF;
 ELSE
  IF NEW.journey_id IS DISTINCT FROM OLD.journey_id OR NEW.stage IS DISTINCT FROM OLD.stage OR NEW.day IS DISTINCT FROM OLD.day
    OR NEW.channel IS DISTINCT FROM OLD.channel OR NEW.title IS DISTINCT FROM OLD.title OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.due_at IS DISTINCT FROM OLD.due_at OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (OLD.payload IS NOT NULL AND NEW.payload IS DISTINCT FROM OLD.payload)
    OR (OLD.reward_receipt IS NOT NULL AND NEW.reward_receipt IS DISTINCT FROM OLD.reward_receipt)
    OR (OLD.push_campaign_id IS NOT NULL AND NEW.push_campaign_id IS DISTINCT FROM OLD.push_campaign_id)
    OR (OLD.provider_started_at IS NOT NULL AND NEW.provider_started_at IS DISTINCT FROM OLD.provider_started_at)
    THEN RAISE EXCEPTION 'free_journey_contact_immutable'; END IF;
  IF OLD.state IN ('accepted','suppressed','skipped','failed','ambiguous','missed') AND NEW.state IS DISTINCT FROM OLD.state THEN RAISE EXCEPTION 'free_journey_contact_terminal'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_free_journey_anchor_immutable BEFORE UPDATE ON public.omni_free_journeys FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_immutable();
CREATE TRIGGER omni_free_journey_contact_immutable BEFORE UPDATE ON public.omni_free_journey_contacts FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_immutable();
REVOKE ALL ON FUNCTION public.omni_free_journey_immutable() FROM PUBLIC,anon,authenticated,service_role;

-- Configuration is a draft; it always disables dispatch. Activation is a
-- separately reviewed Agent05 operation on this exact revision and env flag.
CREATE FUNCTION public.omni_configure_free_journey(p_actor uuid,p_source uuid,p_expected_revision uuid,p_policy jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE prior public.omni_free_journey_policies; saved public.omni_free_journey_policies; item jsonb; last_day int:=-1; next_day int;
BEGIN
 PERFORM public.omni_free_journey_service();
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_admin_required'; END IF;
 IF p_source IS NULL OR jsonb_typeof(p_policy) IS DISTINCT FROM 'object'
 OR (p_policy->>'channel') NOT IN ('email','push') OR (p_policy->>'channel') IS NULL
 OR p_policy->>'locale' IS DISTINCT FROM 'en'
 OR jsonb_typeof(p_policy->'stages') IS DISTINCT FROM 'array'
 OR jsonb_array_length(p_policy->'stages') NOT BETWEEN 1 AND 3
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_policy) k WHERE k NOT IN ('channel','locale','stages')) THEN RAISE EXCEPTION 'free_journey_policy_invalid'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_policy->'stages') LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR coalesce(item->>'day','') !~ '^(0|[1-9]|1[0-9]|20)$'
   OR jsonb_typeof(item->'day') IS DISTINCT FROM 'number'
   OR length(btrim(coalesce(item->>'title',''))) NOT BETWEEN 1 AND 80 OR (item->>'title') ~ '[[:cntrl:]]'
   OR length(btrim(coalesce(item->>'body',''))) NOT BETWEEN 1 AND 120
   OR jsonb_typeof(item->'title') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'body') IS DISTINCT FROM 'string'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('day','title','body')) THEN RAISE EXCEPTION 'free_journey_policy_invalid'; END IF;
  next_day:=(item->>'day')::int;
  IF next_day<=last_day THEN RAISE EXCEPTION 'free_journey_policy_invalid'; END IF;
  last_day:=next_day;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.commerce_free_reward_policies WHERE source_product_id=p_source) THEN RAISE EXCEPTION 'free_journey_reward_policy_missing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.free_journey.policy:'||p_source::text,0));
 SELECT * INTO prior FROM public.omni_free_journey_policies WHERE source_product_id=p_source FOR UPDATE;
 IF prior.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'free_journey_policy_changed'; END IF;
 INSERT INTO public.omni_free_journey_policies(source_product_id,enabled,revision,channel,locale,stages,configured_by)
 VALUES(p_source,false,gen_random_uuid(),p_policy->>'channel','en',p_policy->'stages',p_actor)
 ON CONFLICT(source_product_id) DO UPDATE SET enabled=false,revision=gen_random_uuid(),channel=EXCLUDED.channel,locale=EXCLUDED.locale,
 stages=EXCLUDED.stages,configured_by=EXCLUDED.configured_by,configured_at=public.omni_free_journey_now(),activated_at=NULL RETURNING * INTO saved;
 RETURN jsonb_build_object('state','saved_disabled','policy',to_jsonb(saved),'physical_fulfilment','unsupported_without_authoritative_receipt');
END $$;

-- Reads only committed source authority. One exact entitlement, free order and
-- free-claim binding are required. Physical status/audit is deliberately not a
-- fulfilment receipt. No download event/count is consulted.
CREATE FUNCTION public.omni_enroll_free_journey(p_grant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g public.commerce_free_reward_grants; p public.omni_free_journey_policies; f public.free_claims; e public.product_entitlements; jid uuid; item jsonb; n int:=0; finish timestamptz; q jsonb;
BEGIN
 PERFORM public.omni_free_journey_service();
 SELECT * INTO g FROM public.commerce_free_reward_grants WHERE id=p_grant FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO p FROM public.omni_free_journey_policies WHERE source_product_id=g.source_product_id AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=p.configured_by AND role::text IN ('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO f FROM public.free_claims WHERE id=g.source_claim_id AND user_id=g.user_id AND product_id=g.source_product_id AND email_hash IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.orders WHERE id=f.order_id AND user_id=g.user_id AND payment_mode='free' AND total_cents=0 AND status::text IN ('paid','packed','shipped','delivered') FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF (SELECT count(*) FROM public.product_entitlements pe WHERE pe.order_id=f.order_id AND pe.user_id=g.user_id AND pe.product_id=g.source_product_id
  AND (pe.free_claim_id=f.id OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.id=pe.order_item_id AND i.order_id=f.order_id AND i.variant_id=f.variant_id AND i.unit_price_cents=0 AND i.quantity=1)))<>1 THEN RETURN false; END IF;
 SELECT pe.* INTO e FROM public.product_entitlements pe WHERE pe.order_id=f.order_id AND pe.user_id=g.user_id AND pe.product_id=g.source_product_id AND pe.status='active' AND pe.email_hash IS NULL
 AND (pe.free_claim_id=f.id OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.id=pe.order_item_id AND i.order_id=f.order_id AND i.variant_id=f.variant_id AND i.unit_price_cents=0 AND i.quantity=1)) FOR SHARE;
 IF NOT FOUND OR e.created_at>public.omni_free_journey_now() OR g.issued_at>public.omni_free_journey_now() THEN RETURN false; END IF;
 finish:=least(e.created_at+interval '504 hours',g.expires_at);
 IF finish<=public.omni_free_journey_now() OR finish<=e.created_at THEN RETURN false; END IF;
 q:=public.commerce_free_reward_quote_v1(g.user_id,NULL,NULL);
 IF q->>'status' IS DISTINCT FROM 'available' OR q->>'grant_id' IS DISTINCT FROM g.id::text THEN RETURN false; END IF;
 -- Source changes serialize until the immutable enrollment becomes visible to
 -- the stop-receipt triggers; those triggers never lock the journey itself.
 PERFORM 1 FROM public.profiles_private WHERE id=g.user_id FOR SHARE;
 PERFORM 1 FROM public.marketing_email_consent WHERE user_id=g.user_id FOR SHARE;
 INSERT INTO public.omni_free_journeys(user_id,grant_id,source_claim_id,source_product_id,source_order_id,entitlement_id,access_at,ends_at,grant_expires_at,policy_revision,policy_snapshot)
 VALUES(g.user_id,g.id,f.id,g.source_product_id,f.order_id,e.id,e.created_at,finish,g.expires_at,p.revision,to_jsonb(p)) ON CONFLICT DO NOTHING RETURNING id INTO jid;
 IF jid IS NULL THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p.stages) LOOP
  n:=n+1;
  INSERT INTO public.omni_free_journey_contacts(journey_id,stage,day,channel,title,body,due_at,next_attempt_at)
  VALUES(jid,n,(item->>'day')::int,p.channel,item->>'title',item->>'body',e.created_at+make_interval(hours=>24*(item->>'day')::int),e.created_at+make_interval(hours=>24*(item->>'day')::int));
 END LOOP;
 RETURN true;
END $$;


-- A stable, sanitized quote projection. No targets, costs or new reward code.
CREATE FUNCTION public.omni_free_journey_reward(p_user uuid,p_grant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE q jsonb; g public.commerce_free_reward_grants;
BEGIN
 SELECT * INTO g FROM public.commerce_free_reward_grants WHERE id=p_grant AND user_id=p_user FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','none'); END IF;
 q:=public.commerce_free_reward_quote_v1(p_user,NULL,NULL);
 IF q->>'status' IS DISTINCT FROM 'available' THEN RETURN jsonb_build_object('status',q->>'status'); END IF;
 IF q->>'grant_id' IS DISTINCT FROM g.id::text OR q->>'source_claim_id' IS DISTINCT FROM g.source_claim_id::text
 OR q->>'source_product_id' IS DISTINCT FROM g.source_product_id::text OR q->>'policy_revision' IS DISTINCT FROM g.policy_revision::text
 OR q->>'percent' IS DISTINCT FROM g.percent::text OR g.percent NOT IN (5,10)
 OR q->>'code' IS DISTINCT FROM 'IFR-'||upper(replace(g.id::text,'-',''))
 OR q->>'effective_policy_revision' IS NULL OR (q->>'expires_at')::timestamptz IS DISTINCT FROM g.expires_at
 OR q->>'currency' IS DISTINCT FROM g.currency THEN RAISE EXCEPTION 'free_journey_reward_receipt_invalid'; END IF;
 RETURN jsonb_build_object('status','available','grant_id',g.id,'source_claim_id',g.source_claim_id,'source_product_id',g.source_product_id,
 'policy_revision',g.policy_revision,'effective_policy_revision',q->>'effective_policy_revision','percent',g.percent,'code',q->>'code',
 'currency',g.currency,'expires_at',to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
END $$;
REVOKE ALL ON FUNCTION public.omni_free_journey_reward(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Called only after the authority fence has acquired its source locks. This
-- final time-only check performs no further locking; one fresh sample drives
-- horizon, quiet-hour, lease and recorded provider-start decisions.
CREATE FUNCTION public.omni_free_journey_time_reason(p_journey uuid,p_now timestamptz) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j public.omni_free_journeys; pref public.profiles_private; local_time time; tz text;
BEGIN
 SELECT * INTO j FROM public.omni_free_journeys WHERE id=p_journey;
 IF NOT FOUND THEN RETURN 'journey_missing'; END IF;
 IF p_now IS NULL OR p_now>=j.ends_at OR p_now<j.access_at THEN RETURN 'journey_window_elapsed'; END IF;
 SELECT * INTO pref FROM public.profiles_private WHERE id=j.user_id;
 IF NOT FOUND THEN RETURN 'preferences_unknown'; END IF;
 local_time:=(p_now AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF local_time>=time '22:00' OR local_time<time '08:00' THEN RETURN 'quiet_hours'; END IF;
 IF (pref.notif_quiet_start IS NULL)<>(pref.notif_quiet_end IS NULL) THEN RETURN 'preferences_unknown'; END IF;
 IF pref.notif_quiet_start IS NOT NULL AND pref.notif_quiet_end IS NOT NULL AND pref.notif_quiet_start<>pref.notif_quiet_end THEN
  tz:=coalesce(nullif(pref.reminder_timezone,''),'Asia/Kuala_Lumpur');
  BEGIN local_time:=(p_now AT TIME ZONE tz)::time; EXCEPTION WHEN OTHERS THEN RETURN 'preferences_unknown'; END;
  IF (pref.notif_quiet_start<pref.notif_quiet_end AND local_time>=pref.notif_quiet_start AND local_time<pref.notif_quiet_end)
  OR (pref.notif_quiet_start>pref.notif_quiet_end AND (local_time>=pref.notif_quiet_start OR local_time<pref.notif_quiet_end)) THEN RETURN 'quiet_hours'; END IF;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.omni_free_journey_time_reason(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_free_journey_reason(p_journey uuid,p_now timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j public.omni_free_journeys; p public.omni_free_journey_policies; pref public.profiles_private; q jsonb;
BEGIN
 SELECT * INTO j FROM public.omni_free_journeys WHERE id=p_journey;
 IF NOT FOUND THEN RETURN 'journey_missing'; END IF;
 IF j.state<>'active' THEN RETURN coalesce(j.reason,j.state); END IF;
 IF EXISTS(SELECT 1 FROM public.omni_free_journey_stops WHERE journey_id=j.id) THEN
  RETURN (SELECT reason FROM public.omni_free_journey_stops WHERE journey_id=j.id);
 END IF;
 SELECT * INTO p FROM public.omni_free_journey_policies WHERE source_product_id=j.source_product_id FOR SHARE;
 IF NOT FOUND OR NOT p.enabled THEN RETURN 'owner_paused'; END IF;
 IF p.revision IS DISTINCT FROM j.policy_revision OR p.channel IS DISTINCT FROM j.policy_snapshot->>'channel'
 OR p.stages IS DISTINCT FROM j.policy_snapshot->'stages' OR p.configured_by::text IS DISTINCT FROM j.policy_snapshot->>'configured_by'
 OR p.locale IS DISTINCT FROM j.policy_snapshot->>'locale' THEN RETURN 'journey_policy_changed'; END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=p.configured_by AND role::text IN ('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RETURN 'approver_revoked'; END IF;
 PERFORM 1 FROM public.free_claims f JOIN public.orders o ON o.id=f.order_id
 WHERE f.id=j.source_claim_id AND f.user_id=j.user_id AND f.email_hash IS NULL AND f.product_id=j.source_product_id
 AND f.order_id=j.source_order_id AND o.user_id=j.user_id AND o.payment_mode='free' AND o.total_cents=0 AND o.status::text IN ('paid','packed','shipped','delivered') FOR SHARE OF f,o;
 IF NOT FOUND THEN RETURN 'access_revoked'; END IF;
 PERFORM 1 FROM public.product_entitlements e JOIN public.free_claims f ON f.id=j.source_claim_id
 WHERE e.id=j.entitlement_id AND e.user_id=j.user_id AND e.email_hash IS NULL AND e.product_id=j.source_product_id AND e.order_id=j.source_order_id
 AND e.status='active' AND e.created_at=j.access_at
 AND (e.free_claim_id=f.id OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.id=e.order_item_id AND i.order_id=f.order_id AND i.variant_id=f.variant_id AND i.unit_price_cents=0 AND i.quantity=1)) FOR SHARE OF e;
 IF NOT FOUND THEN RETURN 'access_revoked'; END IF;
 PERFORM 1 FROM public.commerce_free_reward_grants WHERE id=j.grant_id AND user_id=j.user_id AND source_claim_id=j.source_claim_id
 AND source_product_id=j.source_product_id AND expires_at=j.grant_expires_at FOR SHARE;
 IF NOT FOUND THEN RETURN 'reward_authority_changed'; END IF;
 q:=public.omni_free_journey_reward(j.user_id,j.grant_id);
 IF q->>'status'='redeemed' THEN RETURN 'reward_redeemed'; END IF;
 IF q->>'status'='not_first_purchase' THEN RETURN 'first_purchase_ineligible'; END IF;
 IF q->>'status' IN ('reserved','reservation_review') THEN RETURN 'reward_reserved'; END IF;
 IF q->>'status'='policy_changed' THEN RETURN 'reward_policy_paused'; END IF;
 IF q->>'status' IS DISTINCT FROM 'available' THEN RETURN 'reward_unavailable'; END IF;
 SELECT * INTO pref FROM public.profiles_private WHERE id=j.user_id FOR SHARE;
 IF NOT FOUND THEN RETURN 'preferences_unknown'; END IF;
 IF pref.notif_minimal_mode IS DISTINCT FROM false THEN RETURN 'minimal_mode'; END IF;
 IF p.channel='email' THEN
  IF NOT EXISTS(SELECT 1 FROM public.omni_marketing_email_policy WHERE id AND enabled) THEN RETURN 'channel_disabled'; END IF;
  PERFORM 1 FROM public.marketing_email_consent WHERE user_id=j.user_id AND opted_in AND unsubscribed_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'consent_withdrawn'; END IF;
  PERFORM 1 FROM auth.users WHERE id=j.user_id AND email IS NOT NULL AND email_confirmed_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'email_unverified'; END IF;
  IF EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE user_id=j.user_id AND status='suppressed')
   OR EXISTS(SELECT 1 FROM auth.users u JOIN public.suppressed_emails s ON lower(trim(s.email))=lower(trim(u.email)) WHERE u.id=j.user_id) THEN RETURN 'delivery_suppressed'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.omni_push_campaign_policy WHERE id AND enabled) THEN RETURN 'channel_disabled'; END IF;
  IF pref.notif_promos IS DISTINCT FROM true OR pref.notif_drops IS DISTINCT FROM true THEN RETURN 'consent_withdrawn'; END IF;
 END IF;
 -- A source update may have committed while a FOR SHARE read above waited.
 -- Re-read the permanent stop after ALL source/consent locks are held, even
 -- when that transaction revoked then restored the current visible value.
 IF EXISTS(SELECT 1 FROM public.omni_free_journey_stops WHERE journey_id=j.id) THEN
  RETURN (SELECT reason FROM public.omni_free_journey_stops WHERE journey_id=j.id);
 END IF;
 -- Source locks above can wait across a time boundary. Never trust the
 -- caller's pre-lock timestamp for the final permission decision.
 RETURN public.omni_free_journey_time_reason(j.id,public.omni_free_journey_now());
END $$;
REVOKE ALL ON FUNCTION public.omni_free_journey_reason(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_free_journey_transient(p_reason text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT p_reason IN ('owner_paused','channel_disabled','quiet_hours','frequency_cap','preferences_unknown','reward_reserved','reward_policy_paused')
$$;
REVOKE ALL ON FUNCTION public.omni_free_journey_transient(text) FROM PUBLIC,anon,authenticated,service_role;

-- Caller holds the SAME advisory lock as existing push/email reservations.
-- Excluding this exact contact permits a check after its own start receipt,
-- never another campaign or channel. No push reservation is written here.
CREATE FUNCTION public.omni_free_journey_email_cap(p_user uuid,p_contact uuid,p_now timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT NOT (
 EXISTS(SELECT 1 FROM public.promo_delivery_reservations WHERE user_id=p_user AND event_key<>'free_journey:'||p_contact::text AND reserved_at>p_now-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE user_id=p_user AND campaign_id<>p_contact AND status IN ('queued','sent') AND created_at>p_now-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.notification_history WHERE user_id=p_user AND category IN ('promo','promos','store','drops') AND status<>'cancelled' AND created_at>p_now-interval '24 hours')
 OR EXISTS(SELECT 1 FROM public.notification_deliveries WHERE user_id=p_user AND category::text='promo' AND skipped_reason IS NULL AND sent_at>p_now-interval '24 hours')
 )
$$;
REVOKE ALL ON FUNCTION public.omni_free_journey_email_cap(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_free_journey_due_contacts(p_limit integer DEFAULT 3,p_email_ready boolean DEFAULT false,p_push_ready boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g record; enrolled int:=0; ids jsonb;
BEGIN
 PERFORM public.omni_free_journey_service();
 IF NOT EXISTS(SELECT 1 FROM public.omni_free_journey_policies WHERE enabled) THEN RETURN jsonb_build_object('state','disabled','contacts','[]'::jsonb,'enrolled',0); END IF;
 -- Bounded recovery from the committed grant table is the source-event hook.
 -- No enrollment trigger touches Agent02 issuance; no client event is trusted.
 FOR g IN SELECT r.id FROM public.commerce_free_reward_grants r
 JOIN public.omni_free_journey_policies p ON p.source_product_id=r.source_product_id AND p.enabled
 WHERE r.expires_at>public.omni_free_journey_now() AND r.issued_at<=public.omni_free_journey_now()
 AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p.configured_by AND role::text IN ('admin','super_admin'))
 -- Filter known ineligible sources before LIMIT so an old paid/invalid cohort
 -- cannot permanently starve later valid committed grants.
 AND public.commerce_free_reward_quote_v1(r.user_id,NULL,NULL)->>'status'='available'
 AND NOT EXISTS(SELECT 1 FROM public.omni_free_journeys j WHERE j.grant_id=r.id OR (j.user_id=r.user_id AND j.family='free_product_to_paid'))
 AND EXISTS(SELECT 1 FROM public.free_claims f JOIN public.product_entitlements e ON e.order_id=f.order_id AND e.product_id=f.product_id AND e.user_id=f.user_id AND e.status='active'
 WHERE f.id=r.source_claim_id AND f.user_id=r.user_id AND f.email_hash IS NULL AND e.email_hash IS NULL
  AND e.created_at<=public.omni_free_journey_now() AND e.created_at>public.omni_free_journey_now()-interval '504 hours'
  AND (SELECT count(*) FROM public.product_entitlements x WHERE x.order_id=f.order_id AND x.user_id=r.user_id AND x.product_id=r.source_product_id
   AND (x.free_claim_id=f.id OR EXISTS(SELECT 1 FROM public.order_items i WHERE i.id=x.order_item_id AND i.order_id=f.order_id AND i.variant_id=f.variant_id AND i.unit_price_cents=0 AND i.quantity=1)))=1)
 ORDER BY r.issued_at,r.id LIMIT 100 LOOP
  IF public.omni_enroll_free_journey(g.id) THEN enrolled:=enrolled+1; END IF;
 END LOOP;
 -- Apply the bounded limit before aggregation (the per-journey choice above
 -- prevents one account from consuming multiple contacts in one tick).
 SELECT coalesce(jsonb_agg(id ORDER BY next_attempt_at,id),'[]'::jsonb) INTO ids FROM (
  SELECT * FROM (
   SELECT DISTINCT ON (c.journey_id) c.id,c.next_attempt_at,c.journey_id
   FROM public.omni_free_journey_contacts c JOIN public.omni_free_journeys j ON j.id=c.journey_id
   WHERE c.state IN ('waiting','claimed','awaiting_push','provider_started') AND c.next_attempt_at<=public.omni_free_journey_now()
    AND ((c.channel='email' AND p_email_ready IS TRUE) OR (c.channel='push' AND p_push_ready IS TRUE))
    AND (j.state='active' OR c.provider_started_at IS NOT NULL)
    AND (c.lease_until IS NULL OR c.lease_until<=public.omni_free_journey_now())
    AND (c.state<>'waiting' OR NOT EXISTS(SELECT 1 FROM public.omni_free_journey_contacts x WHERE x.journey_id=c.journey_id AND x.state IN ('claimed','awaiting_push','provider_started')))
   ORDER BY c.journey_id,c.next_attempt_at,c.id
  ) one_per_journey ORDER BY next_attempt_at,id LIMIT least(greatest(coalesce(p_limit,3),1),3)
 ) bounded;
 RETURN jsonb_build_object('state','ready','contacts',ids,'enrolled',enrolled);
END $$;


-- Global push lock order: campaign -> (root attempt/promo locks) -> journey ->
-- contact. Callers must never lock an existing campaign after these own rows.
CREATE FUNCTION public.omni_claim_free_journey_contact(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.omni_free_journey_contacts; j public.omni_free_journeys; pc public.push_campaigns; cid uuid; q jsonb; why text; now_at timestamptz:=public.omni_free_journey_now(); v_payload jsonb; latest_day int; count_started int; a record;
BEGIN
 PERFORM public.omni_free_journey_service();
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','idle'); END IF;
 IF c.push_campaign_id IS NOT NULL THEN
  SELECT * INTO pc FROM public.push_campaigns WHERE id=c.push_campaign_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','busy'); END IF;
 END IF;
 SELECT * INTO j FROM public.omni_free_journeys WHERE id=c.journey_id FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','busy'); END IF;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id FOR UPDATE;
 now_at:=public.omni_free_journey_now();
 IF c.state NOT IN ('waiting','claimed','awaiting_push','provider_started') THEN RETURN jsonb_build_object('state','done'); END IF;
 IF c.lease_until>now_at THEN RETURN jsonb_build_object('state','busy'); END IF;
 IF c.push_campaign_id IS NOT NULL THEN
  -- Existing root facts are the only provider outcome authority. No delivery
  -- inference from campaign status, queued rows, clicks or local intent.
  SELECT count(*) total,count(*) FILTER(WHERE state IN ('queued','claimed','provider_started')) pending,
   count(*) FILTER(WHERE state='provider_accepted') accepted,
   count(*) FILTER(WHERE state='uncertain') uncertain,
   count(*) FILTER(WHERE state='permanent_failure') failed,
   min(provider_started_at) first_start,min(provider_accepted_at) first_accept
  INTO a FROM public.push_delivery_attempts WHERE campaign_id=c.push_campaign_id;
  IF a.uncertain>0 THEN
   UPDATE public.omni_free_journey_contacts SET state='ambiguous',reason='provider_outcome_unknown',lease_token=NULL,lease_until=NULL,settled_at=now_at WHERE id=p_id;
   UPDATE public.omni_free_journeys SET state='review',reason='provider_outcome_unknown' WHERE id=j.id AND state='active';
   RETURN jsonb_build_object('state','ambiguous','provider_accepted',NULL,'inbox_delivered',NULL);
  END IF;
  IF a.pending>0 THEN
   UPDATE public.omni_free_journey_contacts SET state=CASE WHEN provider_started_at IS NOT NULL THEN 'provider_started' ELSE 'awaiting_push' END,
    next_attempt_at=now_at+interval '5 minutes',lease_token=NULL,lease_until=NULL WHERE id=p_id;
   RETURN jsonb_build_object('state','awaiting_push','campaign_id',c.push_campaign_id);
  END IF;
  IF a.total>0 OR pc.status::text IN ('cancelled','failed','sent','completed','done') THEN
   IF a.accepted>0 THEN
    UPDATE public.omni_free_journey_contacts SET state='accepted',provider_accepted_at=a.first_accept,settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
   ELSE
    UPDATE public.omni_free_journey_contacts SET state=CASE WHEN a.failed>0 THEN 'failed' ELSE 'skipped' END,
     reason=CASE WHEN a.failed>0 THEN 'permanent_provider_failure' ELSE 'push_not_attempted' END,settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
   END IF;
   IF a.failed>0 OR a.accepted=0 OR pc.status::text='cancelled' THEN
    UPDATE public.omni_free_journeys SET state='stopped',reason=CASE WHEN pc.status::text='cancelled' THEN 'push_cancelled' WHEN a.failed>0 THEN 'permanent_provider_failure' ELSE 'push_not_attempted' END WHERE id=j.id AND state='active';
   ELSIF NOT EXISTS(SELECT 1 FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND state IN ('waiting','claimed','awaiting_push','provider_started')) THEN
    UPDATE public.omni_free_journeys SET state='completed',reason='journey_finished' WHERE id=j.id AND state='active';
   END IF;
   RETURN jsonb_build_object('state',CASE WHEN a.accepted>0 THEN 'accepted' WHEN a.failed>0 THEN 'failed' ELSE 'skipped' END,
    'provider_accepted',a.accepted>0,'inbox_delivered',NULL);
  END IF;
  IF pc.status::text IN ('queued','scheduled','sending') THEN
   why:=public.omni_free_journey_reason(j.id,now_at);
   IF why IS NOT NULL AND NOT public.omni_free_journey_transient(why) THEN
    UPDATE public.omni_free_journeys SET state='stopped',reason=why WHERE id=j.id AND state='active';
    UPDATE public.omni_free_journey_contacts SET state='skipped',reason=why,settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
    RETURN jsonb_build_object('state','skipped','reason',why);
   END IF;
   UPDATE public.omni_free_journey_contacts SET state='awaiting_push',next_attempt_at=now_at+interval '5 minutes',lease_token=NULL,lease_until=NULL WHERE id=p_id;
   RETURN jsonb_build_object('state','awaiting_push','campaign_id',c.push_campaign_id);
  END IF;
  IF pc.status::text<>'draft' THEN RAISE EXCEPTION 'free_journey_push_state_unknown'; END IF;
 ELSIF c.lease_token IS NOT NULL THEN
  -- A lost email lease is never retried. A provider-started lease is unknown;
  -- an unstarted one requires review without inventing a provider attempt.
  UPDATE public.marketing_email_deliveries SET status='failed',error_code=CASE WHEN c.provider_started_at IS NULL THEN 'reservation_expired_before_send' ELSE 'provider_outcome_unknown' END
   WHERE campaign_id=p_id AND user_id=j.user_id AND status='queued';
  UPDATE public.omni_free_journey_contacts SET state=CASE WHEN c.provider_started_at IS NULL THEN 'failed' ELSE 'ambiguous' END,
   reason=CASE WHEN c.provider_started_at IS NULL THEN 'lease_expired_before_send' ELSE 'provider_outcome_unknown' END,settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
  UPDATE public.omni_free_journeys SET state='review',reason=CASE WHEN c.provider_started_at IS NULL THEN 'lease_expired_before_send' ELSE 'provider_outcome_unknown' END WHERE id=j.id AND state='active';
  RETURN jsonb_build_object('state','done');
 END IF;
 IF j.state<>'active' THEN RETURN jsonb_build_object('state','cancelled'); END IF;
 why:=public.omni_free_journey_reason(j.id,now_at);
 IF why IS NOT NULL THEN
  IF public.omni_free_journey_transient(why) THEN
   UPDATE public.omni_free_journey_contacts SET next_attempt_at=least(now_at+interval '15 minutes',j.ends_at),reason=why WHERE id=p_id;
   RETURN jsonb_build_object('state',CASE WHEN why='quiet_hours' THEN 'quiet_hours' ELSE 'idle' END,'reason',why);
  END IF;
  UPDATE public.omni_free_journeys SET state='stopped',reason=why WHERE id=j.id;
  UPDATE public.omni_free_journey_contacts SET state='skipped',reason=why,settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
  RETURN jsonb_build_object('state','skipped','reason',why);
 END IF;
 IF c.due_at>now_at OR c.next_attempt_at>now_at THEN RETURN jsonb_build_object('state','idle'); END IF;
 IF EXISTS(SELECT 1 FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND id<>p_id AND state IN ('claimed','awaiting_push','provider_started','ambiguous')) THEN RETURN jsonb_build_object('state','busy'); END IF;
 SELECT max(day) INTO latest_day FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND due_at<=now_at AND due_at<j.ends_at;
 IF c.day<latest_day AND c.push_campaign_id IS NULL AND c.provider_started_at IS NULL THEN
  UPDATE public.omni_free_journey_contacts SET state='missed',reason='newer_stage_due',settled_at=now_at WHERE id=p_id;
  RETURN jsonb_build_object('state','skipped','reason','newer_stage_due');
 END IF;
 SELECT count(*) INTO count_started FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND provider_started_at IS NOT NULL;
 IF count_started>=3 THEN
  UPDATE public.omni_free_journeys SET state='completed',reason='contact_cap' WHERE id=j.id;
  RETURN jsonb_build_object('state','done');
 END IF;
 q:=public.omni_free_journey_reward(j.user_id,j.grant_id);
 IF q->>'status' IS DISTINCT FROM 'available' THEN RAISE EXCEPTION 'free_journey_reward_receipt_unavailable'; END IF;
 IF c.reward_receipt IS NOT NULL AND c.reward_receipt IS DISTINCT FROM q THEN
  UPDATE public.omni_free_journeys SET state='stopped',reason='reward_terms_changed' WHERE id=j.id;
  UPDATE public.omni_free_journey_contacts SET state='skipped',reason='reward_terms_changed',settled_at=now_at,lease_token=NULL,lease_until=NULL WHERE id=p_id;
  RETURN jsonb_build_object('state','skipped');
 END IF;
 v_payload:=jsonb_build_object('title',c.title,'body',
  CASE WHEN c.channel='email' THEN c.body||E'\n\nAccount reward: '||(q->>'percent')||'% on an eligible first paid purchase.'||
   ' Reward expiry: '||to_char((q->>'expires_at')::timestamptz AT TIME ZONE 'Asia/Kuala_Lumpur','DD Mon YYYY, HH24:MI')||' MYT. Eligibility and terms are checked at checkout.'
   ELSE c.body||E'\nAccount reward: '||(q->>'percent')||'% for an eligible first paid purchase. Review terms before checkout.' END,
  'link','https://ilwirsports.app/library','locale','en');
 IF length(v_payload->>'body')>(CASE WHEN c.channel='email' THEN 1000 ELSE 240 END) THEN RAISE EXCEPTION 'free_journey_copy_too_long'; END IF;
 IF c.payload IS NOT NULL AND c.payload IS DISTINCT FROM v_payload THEN RAISE EXCEPTION 'free_journey_payload_changed'; END IF;
 IF c.channel='push' AND c.push_campaign_id IS NULL THEN
  cid:=gen_random_uuid();
  UPDATE public.omni_free_journey_contacts SET push_campaign_id=cid,payload=v_payload,reward_receipt=q WHERE id=p_id;
  INSERT INTO public.push_campaigns(id,title,body,url,icon_url,image_url,audience,category,deep_link_target,is_test,scheduled_at,status,created_by,journey_stage_id)
   VALUES(cid,v_payload->>'title',v_payload->>'body',v_payload->>'link',NULL,NULL,jsonb_build_object('type','tokens','user_ids',jsonb_build_array(j.user_id)),
   'store',NULL,false,NULL,'draft',(j.policy_snapshot->>'configured_by')::uuid,p_id);
 END IF;
 now_at:=public.omni_free_journey_now();
 UPDATE public.omni_free_journey_contacts SET state='claimed',payload=v_payload,reward_receipt=q,lease_token=gen_random_uuid(),lease_until=now_at+interval '2 minutes',
  next_attempt_at=now_at+interval '2 minutes',reason=NULL WHERE id=p_id RETURNING * INTO c;
 IF c.channel='push' THEN
  RETURN jsonb_build_object('state','push_ready','contact_id',p_id,'campaign_id',c.push_campaign_id,'user_id',j.user_id,
   'actor_id',j.policy_snapshot->>'configured_by','lease_token',c.lease_token,'payload',c.payload);
 END IF;
 RETURN jsonb_build_object('state','ready','campaign_id',p_id,'user_id',j.user_id,'lease_token',c.lease_token,'payload',c.payload);
END $$;


CREATE FUNCTION public.omni_begin_free_journey_email(p_id uuid,p_token uuid,p_user uuid,p_email text,p_runtime_enabled boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.omni_free_journey_contacts; j public.omni_free_journeys; why text; q jsonb; now_at timestamptz;
BEGIN
 PERFORM public.omni_free_journey_service();
 -- Matches root's per-account promo lock BEFORE journey/contact locks.
 PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.promo_delivery:'||p_user::text,0));
 SELECT jx.* INTO j FROM public.omni_free_journeys jx JOIN public.omni_free_journey_contacts cx ON cx.journey_id=jx.id WHERE cx.id=p_id AND jx.user_id=p_user FOR UPDATE OF jx;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id AND channel='email' AND state='claimed' AND lease_token=p_token AND provider_started_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 why:=CASE WHEN p_runtime_enabled IS TRUE THEN public.omni_free_journey_reason(j.id,public.omni_free_journey_now()) ELSE 'channel_disabled' END;
 IF why IS NULL THEN
  PERFORM 1 FROM auth.users WHERE id=p_user AND email=p_email AND email_confirmed_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN why:='email_changed'; END IF;
 END IF;
 IF why IS NULL THEN
  q:=public.omni_free_journey_reward(p_user,j.grant_id);
  IF c.reward_receipt IS NULL OR q IS DISTINCT FROM c.reward_receipt THEN why:='reward_terms_changed'; END IF;
 END IF;
 IF why IS NULL AND (SELECT count(*) FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND provider_started_at IS NOT NULL)>=3 THEN why:='contact_cap'; END IF;
 -- All advisory, journey/contact and source/consent locks are held now.
 now_at:=public.omni_free_journey_now();
 IF c.lease_until IS NULL OR c.lease_until<=now_at THEN RETURN false; END IF;
 IF why IS NULL THEN why:=public.omni_free_journey_time_reason(j.id,now_at); END IF;
 IF why IS NULL AND NOT public.omni_free_journey_email_cap(p_user,p_id,now_at) THEN why:='frequency_cap'; END IF;
 IF why IS NOT NULL THEN
  UPDATE public.omni_free_journey_contacts SET reason=why WHERE id=p_id;
  IF NOT public.omni_free_journey_transient(why) THEN UPDATE public.omni_free_journeys SET state='stopped',reason=why WHERE id=j.id AND state='active'; END IF;
  RETURN false;
 END IF;
 IF EXISTS(SELECT 1 FROM public.promo_delivery_reservations WHERE user_id=p_user AND event_key='free_journey:'||p_id::text)
  OR EXISTS(SELECT 1 FROM public.marketing_email_deliveries WHERE campaign_id=p_id AND user_id=p_user) THEN RAISE EXCEPTION 'free_journey_email_duplicate'; END IF;
 -- One existing shared promotional slot; queued ledger means provider intent,
 -- never delivery. This transaction is the single-use provider-start fence.
 INSERT INTO public.promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at)
 VALUES(p_user,'free_journey:'||p_id::text,'marketing_email',p_id,now_at);
 INSERT INTO public.marketing_email_deliveries(campaign_id,user_id,status,created_at) VALUES(p_id,p_user,'queued',now_at);
 UPDATE public.omni_free_journey_contacts SET state='provider_started',provider_started_at=now_at WHERE id=p_id;
 RETURN true;
END $$;

CREATE FUNCTION public.omni_settle_free_journey_email(p_id uuid,p_token uuid,p_user uuid,p_outcome text,p_provider_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.omni_free_journey_contacts; j public.omni_free_journeys; result_state text; now_at timestamptz:=public.omni_free_journey_now();
BEGIN
 PERFORM public.omni_free_journey_service();
 IF p_outcome IS NULL OR p_outcome NOT IN ('accepted','suppressed','skipped','failed','ambiguous')
 OR (p_outcome='accepted' AND (p_provider_id IS NULL OR length(p_provider_id) NOT BETWEEN 1 AND 240))
 OR (p_outcome<>'accepted' AND p_provider_id IS NOT NULL) THEN RAISE EXCEPTION 'free_journey_receipt_invalid'; END IF;
 SELECT jx.* INTO j FROM public.omni_free_journeys jx JOIN public.omni_free_journey_contacts cx ON cx.journey_id=jx.id WHERE cx.id=p_id AND jx.user_id=p_user FOR UPDATE OF jx;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_lease_lost'; END IF;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id AND channel='email' AND lease_token=p_token FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_lease_lost'; END IF;
 IF c.state='skipped' AND c.reason='owner_cancelled' AND c.provider_started_at IS NULL AND p_outcome IN ('skipped','failed') THEN
  UPDATE public.omni_free_journey_contacts SET lease_token=NULL,lease_until=NULL WHERE id=p_id;
  RETURN jsonb_build_object('state','recorded','provider_accepted',false,'inbox_delivered',NULL,'contact_state','skipped');
 END IF;
 IF c.state NOT IN ('claimed','provider_started') THEN RAISE EXCEPTION 'free_journey_lease_lost'; END IF;
 -- Record real evidence even after policy/consent/cancellation changes. The
 -- start fence is single-use; settlement is never a fresh send authorization.
 IF p_outcome IN ('accepted','suppressed','ambiguous') AND c.provider_started_at IS NULL THEN RAISE EXCEPTION 'free_journey_not_started'; END IF;
 IF p_outcome IN ('failed','skipped') AND c.provider_started_at IS NOT NULL THEN RAISE EXCEPTION 'free_journey_outcome_uncertain'; END IF;
 result_state:=p_outcome;
 IF p_outcome='skipped' AND c.provider_started_at IS NULL AND j.state='active' AND public.omni_free_journey_transient(c.reason) AND now_at<j.ends_at THEN
  result_state:='waiting';
 END IF;
 IF c.provider_started_at IS NOT NULL THEN
  UPDATE public.marketing_email_deliveries SET status=CASE p_outcome WHEN 'accepted' THEN 'sent' WHEN 'suppressed' THEN 'suppressed' ELSE 'failed' END,
   provider_message_id=p_provider_id,error_code=CASE WHEN p_outcome='accepted' THEN NULL ELSE p_outcome END WHERE campaign_id=p_id AND user_id=p_user AND status='queued';
  IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_delivery_receipt_missing'; END IF;
 END IF;
 UPDATE public.omni_free_journey_contacts SET state=result_state,lease_token=NULL,lease_until=NULL,provider_message_id=p_provider_id,
  provider_accepted_at=CASE WHEN p_outcome='accepted' THEN now_at ELSE NULL END,
  settled_at=CASE WHEN result_state='waiting' THEN NULL ELSE now_at END,
  next_attempt_at=least(now_at+interval '15 minutes',j.ends_at),
  reason=CASE WHEN result_state='waiting' THEN c.reason WHEN p_outcome='accepted' THEN NULL ELSE coalesce(c.reason,p_outcome) END WHERE id=p_id;
 IF p_outcome IN ('failed','ambiguous') THEN
  UPDATE public.omni_free_journeys SET state='review',reason=CASE WHEN p_outcome='ambiguous' THEN 'provider_outcome_unknown' ELSE 'pre_provider_failure' END WHERE id=j.id AND state='active';
 ELSIF p_outcome='suppressed' OR (p_outcome='skipped' AND result_state<>'waiting') THEN
  UPDATE public.omni_free_journeys SET state='stopped',reason=coalesce(c.reason,'delivery_suppressed') WHERE id=j.id AND state='active';
 ELSIF NOT EXISTS(SELECT 1 FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND state IN ('waiting','claimed','awaiting_push','provider_started')) THEN
  UPDATE public.omni_free_journeys SET state='completed',reason='journey_finished' WHERE id=j.id AND state='active';
 END IF;
 RETURN jsonb_build_object('state','recorded','provider_accepted',p_outcome='accepted','inbox_delivered',NULL,'contact_state',result_state);
END $$;

-- Every linked campaign is immutable, even while still a draft. Unlinked
-- campaigns gain no new dependency and cannot be turned into a journey later.
CREATE FUNCTION public.omni_free_journey_campaign_binding() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c public.omni_free_journey_contacts; j public.omni_free_journeys;
BEGIN
 IF TG_OP='UPDATE' AND NEW.journey_stage_id IS DISTINCT FROM OLD.journey_stage_id THEN RAISE EXCEPTION 'free_journey_campaign_link_immutable'; END IF;
 IF NEW.journey_stage_id IS NULL THEN RETURN NEW; END IF;
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'free_journey_campaign_service_required'; END IF;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=NEW.journey_stage_id AND channel='push' AND push_campaign_id=NEW.id;
 IF NOT FOUND OR c.payload IS NULL THEN RAISE EXCEPTION 'free_journey_campaign_binding_missing'; END IF;
 SELECT * INTO j FROM public.omni_free_journeys WHERE id=c.journey_id;
 IF NEW.title IS DISTINCT FROM c.payload->>'title' OR NEW.body IS DISTINCT FROM c.payload->>'body'
 OR NEW.url IS DISTINCT FROM c.payload->>'link' OR NEW.icon_url IS NOT NULL OR NEW.image_url IS NOT NULL
 OR NEW.audience IS DISTINCT FROM jsonb_build_object('type','tokens','user_ids',jsonb_build_array(j.user_id))
 OR NEW.category IS DISTINCT FROM 'store' OR NEW.deep_link_target IS NOT NULL OR NEW.is_test IS DISTINCT FROM false
 OR NEW.scheduled_at IS NOT NULL OR NEW.created_by::text IS DISTINCT FROM j.policy_snapshot->>'configured_by' THEN RAISE EXCEPTION 'free_journey_campaign_payload_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_free_journey_campaign_binding BEFORE INSERT OR UPDATE ON public.push_campaigns FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_campaign_binding();
REVOKE ALL ON FUNCTION public.omni_free_journey_campaign_binding() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_free_journey_push_guard(p_campaign_id uuid,p_user uuid,p_start boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE pc public.push_campaigns; c public.omni_free_journey_contacts; j public.omni_free_journeys; why text; q jsonb; now_at timestamptz;
BEGIN
 PERFORM public.omni_free_journey_service();
 IF p_start IS NULL THEN RETURN false; END IF;
 -- Root holds campaign -> attempt -> promo/prefs before p_start=true.
 -- Snapshot false is deliberately read-only and never reserves a contact.
 SELECT * INTO pc FROM public.push_campaigns WHERE id=p_campaign_id;
 IF NOT FOUND THEN RETURN false; END IF;
 IF pc.journey_stage_id IS NULL THEN RETURN true; END IF;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=pc.journey_stage_id AND push_campaign_id=pc.id AND channel='push';
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_start THEN
  SELECT * INTO j FROM public.omni_free_journeys WHERE id=c.journey_id FOR UPDATE;
  SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=c.id FOR UPDATE;
 ELSE
  SELECT * INTO j FROM public.omni_free_journeys WHERE id=c.journey_id;
 END IF;
 now_at:=public.omni_free_journey_now();
 IF j.user_id IS DISTINCT FROM p_user OR j.state<>'active' OR c.state NOT IN ('claimed','awaiting_push','provider_started')
 OR c.due_at>now_at OR c.payload IS NULL OR c.reward_receipt IS NULL
 OR pc.title IS DISTINCT FROM c.payload->>'title' OR pc.body IS DISTINCT FROM c.payload->>'body'
 OR pc.url IS DISTINCT FROM c.payload->>'link' OR pc.icon_url IS NOT NULL OR pc.image_url IS NOT NULL
 OR pc.audience IS DISTINCT FROM jsonb_build_object('type','tokens','user_ids',jsonb_build_array(j.user_id))
 OR pc.category IS DISTINCT FROM 'store' OR pc.deep_link_target IS NOT NULL OR pc.is_test IS DISTINCT FROM false
 OR pc.scheduled_at IS NOT NULL OR pc.created_by::text IS DISTINCT FROM j.policy_snapshot->>'configured_by'
 THEN RETURN false; END IF;
 IF pc.status::text NOT IN ('queued','scheduled','sending') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_push_campaign_approvals a WHERE a.campaign_id=pc.id
   AND a.approved_users=ARRAY[p_user] AND a.campaign_revision=pc.approval_revision
   AND a.approved_payload=public.omni_push_campaign_approval_payload(to_jsonb(pc),pc.scheduled_at)) THEN RETURN false; END IF;
 why:=public.omni_free_journey_reason(j.id,now_at);
 IF why IS NULL THEN
  q:=public.omni_free_journey_reward(p_user,j.grant_id);
  IF q IS DISTINCT FROM c.reward_receipt THEN why:='reward_terms_changed'; END IF;
 END IF;
 IF why IS NULL AND EXISTS(SELECT 1 FROM public.omni_free_journey_contacts x WHERE x.journey_id=j.id AND x.id<>c.id AND x.state IN ('claimed','awaiting_push','provider_started','ambiguous')) THEN why:='prior_delivery_unresolved'; END IF;
 IF why IS NULL AND (SELECT count(*) FROM public.omni_free_journey_contacts x WHERE x.journey_id=j.id AND x.id<>c.id AND x.provider_started_at IS NOT NULL)>=3 THEN why:='contact_cap'; END IF;
 -- The optional root guard may wait on journey and source locks.
 now_at:=public.omni_free_journey_now();
 IF why IS NULL THEN why:=public.omni_free_journey_time_reason(j.id,now_at); END IF;
 IF why IS NOT NULL THEN
  IF p_start AND NOT public.omni_free_journey_transient(why) THEN UPDATE public.omni_free_journeys SET state='stopped',reason=why WHERE id=j.id AND state='active'; END IF;
  RETURN false;
 END IF;
 IF p_start THEN
  UPDATE public.omni_free_journey_contacts SET state='provider_started',provider_started_at=coalesce(provider_started_at,now_at),
   next_attempt_at=now_at+interval '5 minutes',lease_token=NULL,lease_until=NULL WHERE id=c.id;
 END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.omni_finish_free_journey_push_approval(p_id uuid,p_campaign_id uuid,p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE pc public.push_campaigns; c public.omni_free_journey_contacts; j public.omni_free_journeys;
BEGIN
 PERFORM public.omni_free_journey_service();
 SELECT * INTO pc FROM public.push_campaigns WHERE id=p_campaign_id AND journey_stage_id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_campaign_missing'; END IF;
 SELECT jx.* INTO j FROM public.omni_free_journeys jx JOIN public.omni_free_journey_contacts cx ON cx.journey_id=jx.id WHERE cx.id=p_id FOR UPDATE OF jx;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id AND push_campaign_id=p_campaign_id FOR UPDATE;
 IF NOT FOUND OR (c.lease_token IS DISTINCT FROM p_token AND c.provider_started_at IS NULL) THEN RAISE EXCEPTION 'free_journey_lease_lost'; END IF;
 IF pc.status::text NOT IN ('queued','scheduled','sending','sent','completed','done') OR NOT EXISTS(SELECT 1 FROM public.omni_push_campaign_approvals WHERE campaign_id=pc.id AND approved_users=ARRAY[j.user_id]) THEN RAISE EXCEPTION 'free_journey_approval_receipt_missing'; END IF;
 IF c.state IN ('claimed','awaiting_push') THEN
  UPDATE public.omni_free_journey_contacts SET state='awaiting_push',lease_token=NULL,lease_until=NULL,next_attempt_at=public.omni_free_journey_now()+interval '5 minutes' WHERE id=p_id;
 END IF;
 RETURN jsonb_build_object('state','queued_for_dispatch','contact_id',p_id,'campaign_id',p_campaign_id,'provider_accepted',NULL,'device_delivered',NULL);
END $$;


-- Minimal permanent stop receipts; they survive later reconsent/reactivation.
-- These source triggers never UPDATE/lock a journey and never write source rows.
CREATE FUNCTION public.omni_free_journey_record_stop() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE uid uuid; why text; channel_name text; entitlement uuid;
BEGIN
 IF TG_TABLE_NAME='product_entitlements' THEN
  IF TG_OP='DELETE' OR (OLD.status='active' AND NEW.status IS DISTINCT FROM 'active') THEN
   uid:=OLD.user_id; entitlement:=OLD.id; why:='access_revoked';
  END IF;
 ELSIF TG_TABLE_NAME='marketing_email_consent' THEN
  IF OLD.opted_in AND OLD.unsubscribed_at IS NULL AND
   (TG_OP='DELETE' OR NEW.opted_in IS DISTINCT FROM true OR NEW.unsubscribed_at IS NOT NULL) THEN
   uid:=OLD.user_id; why:='consent_withdrawn'; channel_name:='email';
  END IF;
 ELSE
  IF TG_OP='DELETE' THEN uid:=OLD.id; why:='consent_withdrawn';
  ELSIF OLD.notif_minimal_mode IS DISTINCT FROM true AND NEW.notif_minimal_mode IS TRUE THEN
   uid:=OLD.id; why:='minimal_mode';
  ELSIF (OLD.notif_promos IS TRUE AND NEW.notif_promos IS DISTINCT FROM true)
   OR (OLD.notif_drops IS TRUE AND NEW.notif_drops IS DISTINCT FROM true) THEN
   uid:=OLD.id; why:='consent_withdrawn'; channel_name:='push';
  END IF;
 END IF;
 IF uid IS NOT NULL AND why IS NOT NULL THEN
  INSERT INTO public.omni_free_journey_stops(journey_id,reason)
  SELECT j.id,why FROM public.omni_free_journeys j WHERE j.user_id=uid AND j.state='active'
   AND (entitlement IS NULL OR j.entitlement_id=entitlement)
   AND (channel_name IS NULL OR j.policy_snapshot->>'channel'=channel_name)
  ON CONFLICT(journey_id) DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER omni_free_journey_consent_stop AFTER UPDATE OF opted_in,unsubscribed_at OR DELETE ON public.marketing_email_consent
 FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_record_stop();
CREATE TRIGGER omni_free_journey_preferences_stop AFTER UPDATE OF notif_promos,notif_drops,notif_minimal_mode OR DELETE ON public.profiles_private
 FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_record_stop();
CREATE TRIGGER omni_free_journey_access_stop AFTER UPDATE OF status OR DELETE ON public.product_entitlements
 FOR EACH ROW EXECUTE FUNCTION public.omni_free_journey_record_stop();
REVOKE ALL ON FUNCTION public.omni_free_journey_record_stop() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_cancel_free_journey(p_actor uuid,p_journey uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j public.omni_free_journeys;
BEGIN
 PERFORM public.omni_free_journey_service();
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_admin_required'; END IF;
 SELECT * INTO j FROM public.omni_free_journeys WHERE id=p_journey FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','not_found'); END IF;
 IF j.state='active' THEN
  UPDATE public.omni_free_journeys SET state='cancelled',reason='owner_cancelled',cancelled_by=p_actor,cancelled_at=public.omni_free_journey_now() WHERE id=j.id;
  -- Never take a campaign lock from here. Root reads the journey at its final
  -- fence. Already-started contacts retain their token for real settlement.
  UPDATE public.omni_free_journey_contacts SET state='skipped',reason='owner_cancelled',settled_at=public.omni_free_journey_now()
   WHERE journey_id=j.id AND provider_started_at IS NULL AND state IN ('waiting','claimed','awaiting_push');
 END IF;
 RETURN jsonb_build_object('state',CASE WHEN j.state='active' THEN 'cancelled' ELSE j.state END,
  'in_flight_outcome_pending',EXISTS(SELECT 1 FROM public.omni_free_journey_contacts WHERE journey_id=j.id AND provider_started_at IS NOT NULL AND state IN ('claimed','awaiting_push','provider_started')));
END $$;

CREATE FUNCTION public.omni_read_free_journey(p_actor uuid,p_user uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j public.omni_free_journeys;
BEGIN
 PERFORM public.omni_free_journey_service();
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'free_journey_admin_required'; END IF;
 SELECT * INTO j FROM public.omni_free_journeys WHERE user_id=p_user AND family='free_product_to_paid';
 IF NOT FOUND THEN RETURN jsonb_build_object('state','not_enrolled','physical_fulfilment','unsupported_without_authoritative_receipt'); END IF;
 RETURN jsonb_build_object('state',j.state,'reason',j.reason,'journey_id',j.id,'user_id',j.user_id,'grant_id',j.grant_id,
  'source_claim_id',j.source_claim_id,'entitlement_id',j.entitlement_id,'access_at',j.access_at,'ends_at',j.ends_at,
  'policy_revision',j.policy_revision,'channel',j.policy_snapshot->>'channel','stop_receipt',(SELECT to_jsonb(s) FROM public.omni_free_journey_stops s WHERE s.journey_id=j.id),
  'contacts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'stage',c.stage,'day',c.day,'channel',c.channel,'state',c.state,'reason',c.reason,
   'due_at',c.due_at,'next_attempt_at',c.next_attempt_at,'provider_started_at',c.provider_started_at,'provider_accepted_at',c.provider_accepted_at,
   'push_campaign_id',c.push_campaign_id,'inbox_or_device_delivered',NULL) ORDER BY c.stage),'[]'::jsonb) FROM public.omni_free_journey_contacts c WHERE c.journey_id=j.id));
END $$;


CREATE FUNCTION public.omni_validate_free_journey_push_draft(p_id uuid,p_campaign_id uuid,p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE pc public.push_campaigns; c public.omni_free_journey_contacts; j public.omni_free_journeys;
BEGIN
 PERFORM public.omni_free_journey_service();
 SELECT * INTO pc FROM public.push_campaigns WHERE id=p_campaign_id AND journey_stage_id=p_id AND status::text='draft' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT jx.* INTO j FROM public.omni_free_journeys jx JOIN public.omni_free_journey_contacts cx ON cx.journey_id=jx.id WHERE cx.id=p_id FOR UPDATE OF jx;
 SELECT * INTO c FROM public.omni_free_journey_contacts WHERE id=p_id AND push_campaign_id=p_campaign_id AND channel='push' AND state='claimed'
  AND lease_token=p_token AND lease_until>public.omni_free_journey_now() AND provider_started_at IS NULL FOR UPDATE;
 IF NOT FOUND OR j.state<>'active' OR public.omni_free_journey_reason(j.id,public.omni_free_journey_now()) IS NOT NULL THEN RETURN false; END IF;
 RETURN c.reward_receipt IS NOT NULL AND public.omni_free_journey_reward(j.user_id,j.grant_id)=c.reward_receipt;
END $$;

REVOKE ALL ON FUNCTION public.omni_configure_free_journey(uuid,uuid,uuid,jsonb),
 public.omni_enroll_free_journey(uuid),public.omni_free_journey_due_contacts(integer,boolean,boolean),public.omni_claim_free_journey_contact(uuid),
 public.omni_begin_free_journey_email(uuid,uuid,uuid,text,boolean),public.omni_settle_free_journey_email(uuid,uuid,uuid,text,text),
 public.omni_free_journey_push_guard(uuid,uuid,boolean),public.omni_finish_free_journey_push_approval(uuid,uuid,uuid),public.omni_validate_free_journey_push_draft(uuid,uuid,uuid),
 public.omni_cancel_free_journey(uuid,uuid),public.omni_read_free_journey(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.omni_configure_free_journey(uuid,uuid,uuid,jsonb),
 public.omni_enroll_free_journey(uuid),public.omni_free_journey_due_contacts(integer,boolean,boolean),public.omni_claim_free_journey_contact(uuid),
 public.omni_begin_free_journey_email(uuid,uuid,uuid,text,boolean),public.omni_settle_free_journey_email(uuid,uuid,uuid,text,text),
 public.omni_free_journey_push_guard(uuid,uuid,boolean),public.omni_finish_free_journey_push_approval(uuid,uuid,uuid),public.omni_validate_free_journey_push_draft(uuid,uuid,uuid),
 public.omni_cancel_free_journey(uuid,uuid),public.omni_read_free_journey(uuid,uuid) TO service_role;

COMMENT ON TABLE public.omni_free_journeys IS 'Immutable successful digital access + Agent02 account reward grant anchor; one family per account, at most three promotional stages within original 21 days.';
COMMENT ON TABLE public.omni_free_journey_contacts IS 'Durable stage leases and exact payloads using existing email/push transports, approval receipts and shared promotional caps. Provider acceptance is not delivery.';
COMMENT ON COLUMN public.push_campaigns.journey_stage_id IS 'Optional immutable stage linkage. Root snapshot/provider-start must fail closed if the journey guard is absent or false. Unlinked campaigns have no journey dependency.';
NOTIFY pgrst,'reload schema';
COMMIT;
