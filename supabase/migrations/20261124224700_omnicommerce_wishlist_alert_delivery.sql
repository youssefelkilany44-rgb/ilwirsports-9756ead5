-- Agent04 candidate; depends on marketing-email-campaign.sql and public catalogue views.
-- Keep activation OFF until integrated native tests, provider and UI acceptance.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.omni_wishlist_alert_policy(id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT false);
INSERT INTO public.omni_wishlist_alert_policy(id,enabled) VALUES(true,false);
ALTER TABLE public.omni_wishlist_alert_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_wishlist_alert_policy FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_wishlist_alert_policy TO service_role;

ALTER TABLE public.wishlists ALTER COLUMN alert_prefs SET DEFAULT '{"back_in_stock":false,"price_drop":false,"low_stock":false}'::jsonb;
ALTER TABLE public.wishlist_alert_events
 ADD COLUMN source_contract text NOT NULL DEFAULT 'legacy',
 ADD COLUMN event_currency text,
 ADD COLUMN delivery_state text NOT NULL DEFAULT 'queued' CHECK(delivery_state IN('queued','leased','retry_wait','completed','stale','needs_review','dead_letter','legacy_unverified','legacy_processed')),
 ADD COLUMN delivery_cursor uuid,
 ADD COLUMN delivery_wishlist_id uuid,
 ADD COLUMN delivery_lease_token uuid,
 ADD COLUMN delivery_lease_until timestamptz,
 ADD COLUMN delivery_started_at timestamptz,
 ADD COLUMN delivery_log_id uuid,
 ADD COLUMN delivery_next_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN delivery_failures int NOT NULL DEFAULT 0 CHECK(delivery_failures BETWEEN 0 AND 3),
 ADD COLUMN delivery_accepted int NOT NULL DEFAULT 0,
 ADD COLUMN delivery_skipped int NOT NULL DEFAULT 0,
 ADD COLUMN delivery_ambiguous int NOT NULL DEFAULT 0,
 ADD COLUMN delivery_error text,
 ADD CONSTRAINT omni_wishlist_alert_lease_shape CHECK(
   (delivery_state='leased' AND delivery_wishlist_id IS NOT NULL AND delivery_lease_token IS NOT NULL AND delivery_lease_until IS NOT NULL AND ((delivery_started_at IS NULL AND delivery_log_id IS NULL) OR (delivery_started_at IS NOT NULL AND delivery_log_id IS NOT NULL)))
   OR (delivery_state<>'leased' AND delivery_wishlist_id IS NULL AND delivery_lease_token IS NULL AND delivery_lease_until IS NULL AND delivery_started_at IS NULL AND delivery_log_id IS NULL));
-- Do not replay historic raw-stock events or claim legacy outcomes are known.
UPDATE public.wishlist_alert_events SET delivery_state=CASE WHEN processed_at IS NULL THEN 'legacy_unverified' ELSE 'legacy_processed' END;
ALTER TABLE public.wishlist_alert_log ADD COLUMN provider_message_id text;
-- Prevent an older deployed dispatcher from claiming a new delivery during a
-- synchronized schema/source rollout. All queue mutations now use definer RPCs.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.wishlist_alert_events,public.wishlist_alert_log FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX omni_wishlist_alert_due ON public.wishlist_alert_events(delivery_next_at,id) WHERE delivery_state IN('queued','retry_wait','leased');
CREATE INDEX omni_wishlist_alert_subscriber_cursor ON public.wishlists(product_id,id);
CREATE INDEX omni_wishlist_alert_latest ON public.wishlist_alert_events(product_id,variant_id,kind,id DESC) WHERE source_contract='sellable_v2';

-- Reuse original queue and notify helper; record real sellable stock transitions.
CREATE OR REPLACE FUNCTION public.wishlist_variant_alerts_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE before_available int; after_available int; cur text;
BEGIN
 before_available=greatest(coalesce(OLD.stock,0)-coalesce(OLD.reserved,0),0);
 after_available=greatest(coalesce(NEW.stock,0)-coalesce(NEW.reserved,0),0);
 IF OLD.product_id IS DISTINCT FROM NEW.product_id THEN RETURN NEW; END IF;
 SELECT currency INTO cur FROM public.products WHERE id=NEW.product_id;
 IF before_available=0 AND after_available>0 THEN
  INSERT INTO public.wishlist_alert_events(kind,product_id,variant_id,old_value,new_value,event_key,source_contract,event_currency)
  VALUES('back_in_stock',NEW.product_id,NEW.id,before_available,after_available,'stock:'||gen_random_uuid(),'sellable_v2',cur);
 ELSIF before_available>=10 AND after_available BETWEEN 1 AND 9 THEN
  INSERT INTO public.wishlist_alert_events(kind,product_id,variant_id,old_value,new_value,event_key,source_contract,event_currency)
  VALUES('low_stock',NEW.product_id,NEW.id,before_available,after_available,'stock:'||gen_random_uuid(),'sellable_v2',cur);
 END IF;
 IF OLD.price_cents>NEW.price_cents AND NEW.price_cents>0 THEN
  INSERT INTO public.wishlist_alert_events(kind,product_id,variant_id,old_value,new_value,event_key,source_contract,event_currency)
  VALUES('price_drop',NEW.product_id,NEW.id,OLD.price_cents,NEW.price_cents,'price:'||gen_random_uuid(),'sellable_v2',cur);
 END IF;
 IF (before_available=0 AND after_available>0) OR (before_available>=10 AND after_available BETWEEN 1 AND 9) OR (OLD.price_cents>NEW.price_cents AND NEW.price_cents>0) THEN
  PERFORM public._wishlist_alerts_notify();
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER trg_wishlist_variant_alerts ON public.product_variants;
CREATE TRIGGER trg_wishlist_variant_alerts AFTER UPDATE OF stock,reserved,price_cents ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.wishlist_variant_alerts_trg();
CREATE OR REPLACE FUNCTION public.wishlist_product_price_alerts_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.price_cents>NEW.price_cents AND NEW.price_cents>0 AND OLD.currency=NEW.currency THEN
  INSERT INTO public.wishlist_alert_events(kind,product_id,variant_id,old_value,new_value,event_key,source_contract,event_currency)
  VALUES('price_drop',NEW.id,NULL,OLD.price_cents,NEW.price_cents,'price:'||gen_random_uuid(),'sellable_v2',NEW.currency);
  PERFORM public._wishlist_alerts_notify();
 END IF;
 RETURN NEW;
END $$;

-- Private current truth. No fallback to raw stock or invented currency.
-- First supported rail: ordinary paid physical products without package pricing.
CREATE FUNCTION public.omni_wishlist_alert_current(p_event public.wishlist_alert_events)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p record; v record; label text;
BEGIN
 IF p_event.old_value IS NULL OR p_event.new_value IS NULL OR p_event.source_contract<>'sellable_v2' OR p_event.created_at<now()-interval '24 hours' OR p_event.created_at>now()
 OR p_event.event_currency IS NULL OR p_event.event_currency!~'^[A-Z]{3}$' THEN RETURN NULL; END IF;
 -- Latest recorded event wins even if it later becomes stale: never resurrect old offers.
 IF EXISTS(SELECT 1 FROM public.wishlist_alert_events e WHERE e.product_id=p_event.product_id AND e.variant_id IS NOT DISTINCT FROM p_event.variant_id AND e.kind=p_event.kind AND e.source_contract='sellable_v2' AND e.id>p_event.id) THEN RETURN NULL; END IF;
 SELECT id,slug,title,currency,price_cents,billing_model,product_kind,preorder,requires_package,early_access_until INTO p FROM public.store_public_products WHERE id=p_event.product_id AND lower(btrim(coalesce(slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan');
 IF NOT FOUND OR p.currency IS DISTINCT FROM p_event.event_currency OR p.billing_model IS DISTINCT FROM 'one_time' OR p.product_kind IS DISTINCT FROM 'physical' OR p.preorder IS DISTINCT FROM false OR p.requires_package IS DISTINCT FROM false
 OR (p.early_access_until IS NOT NULL AND p.early_access_until>now()) OR p.slug IS NULL OR p.slug!~'^[A-Za-z0-9._~-]+$' OR p.title IS NULL OR length(p.title)>180 OR p.title~'[[:cntrl:]]' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.store_public_product_packages WHERE product_id=p.id) THEN RETURN NULL; END IF;
 IF p_event.variant_id IS NOT NULL THEN
  SELECT id,product_id,package_id,size,color,price_cents,available INTO v FROM public.store_public_product_variants WHERE id=p_event.variant_id AND product_id=p.id;
  IF NOT FOUND OR v.package_id IS NOT NULL OR v.available IS NULL OR v.available<=0 THEN RETURN NULL; END IF;
  label=concat_ws(' / ',nullif(v.size,''),nullif(v.color,''));
  IF length(label)>100 OR label~'[[:cntrl:]]' THEN RETURN NULL; END IF;
  IF p_event.kind='price_drop' AND (v.price_cents IS DISTINCT FROM p_event.new_value OR p_event.old_value<=p_event.new_value OR p_event.new_value<=0) THEN RETURN NULL; END IF;
  IF p_event.kind='low_stock' AND (v.available NOT BETWEEN 1 AND 9 OR p_event.old_value<10) THEN RETURN NULL; END IF;
  IF p_event.kind='back_in_stock' AND p_event.old_value<>0 THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('title',p.title,'slug',p.slug,'currency',p.currency,'variant_label',label,'available',v.available,'old_price',CASE WHEN p_event.kind='price_drop' THEN p_event.old_value END,'new_price',CASE WHEN p_event.kind='price_drop' THEN p_event.new_value END);
 END IF;
 IF p_event.kind<>'price_drop' OR p.price_cents IS DISTINCT FROM p_event.new_value OR p_event.old_value<=p_event.new_value OR p_event.new_value<=0 THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.store_public_product_variants pv WHERE pv.product_id=p.id AND pv.package_id IS NULL AND pv.available>0 AND (pv.price_cents IS NULL OR pv.price_cents=p.price_cents)) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('title',p.title,'slug',p.slug,'currency',p.currency,'variant_label','','old_price',p_event.old_value,'new_price',p_event.new_value,'available',NULL);
END $$;
REVOKE ALL ON FUNCTION public.omni_wishlist_alert_current(public.wishlist_alert_events) FROM PUBLIC,anon,authenticated,service_role;

-- One event and one recipient per lease. A poison row backs off; expired
-- started calls are never retried. Legacy pending logs cannot be replayed.
CREATE FUNCTION public.omni_wishlist_alert_claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e public.wishlist_alert_events; w public.wishlists; t time; n timestamptz:=clock_timestamp(); enabled boolean;
BEGIN
 SELECT * INTO e FROM public.wishlist_alert_events WHERE delivery_state='leased' AND delivery_lease_until<=n ORDER BY delivery_lease_until,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF FOUND THEN
  IF e.delivery_started_at IS NOT NULL THEN
   UPDATE public.wishlist_alert_log SET status='ambiguous',error='provider_outcome_unknown' WHERE id=e.delivery_log_id AND status='pending';
   UPDATE public.wishlist_alert_events SET delivery_state='needs_review',delivery_ambiguous=delivery_ambiguous+1,delivery_error='provider_outcome_unknown',processed_at=n,
    delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL,delivery_started_at=NULL,delivery_log_id=NULL WHERE id=e.id;
   RETURN jsonb_build_object('state','needs_review');
  END IF;
  UPDATE public.wishlist_alert_events SET delivery_failures=delivery_failures+1,delivery_state=CASE WHEN delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END,
   delivery_next_at=n+make_interval(mins=>5*(delivery_failures+1)),delivery_error='lease_expired_before_start',processed_at=CASE WHEN delivery_failures>=2 THEN n ELSE NULL END,
   delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state',CASE WHEN e.delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END);
 END IF;
 SELECT p.enabled INTO enabled FROM public.omni_wishlist_alert_policy p WHERE p.id;
 IF enabled IS DISTINCT FROM true THEN RETURN jsonb_build_object('state','disabled'); END IF;
 t=(n AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF t>=time '22:00' OR t<time '08:00' THEN RETURN jsonb_build_object('state','quiet_hours'); END IF;
 SELECT * INTO e FROM public.wishlist_alert_events WHERE delivery_state IN('queued','retry_wait') AND delivery_next_at<=n ORDER BY delivery_next_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','idle'); END IF;
 BEGIN
  IF public.omni_wishlist_alert_current(e) IS NULL THEN
   UPDATE public.wishlist_alert_events SET delivery_state='stale',processed_at=n,delivery_error='current_offer_unverified' WHERE id=e.id;
   RETURN jsonb_build_object('state','stale');
  END IF;
  SELECT * INTO w FROM public.wishlists WHERE product_id=e.product_id AND created_at<=e.created_at AND (e.delivery_cursor IS NULL OR id>e.delivery_cursor) ORDER BY id LIMIT 1;
  IF NOT FOUND THEN
   UPDATE public.wishlist_alert_events SET delivery_state='completed',processed_at=n WHERE id=e.id;
   RETURN jsonb_build_object('state','completed');
  END IF;
  IF w.user_id IS NULL OR w.alert_prefs->'confirmed' IS DISTINCT FROM 'true'::jsonb OR w.alert_prefs->e.kind IS DISTINCT FROM 'true'::jsonb
  OR EXISTS(SELECT 1 FROM public.wishlist_alert_log l WHERE l.wishlist_id=w.id AND l.event_key=e.event_key) THEN
   UPDATE public.wishlist_alert_events SET delivery_cursor=w.id,delivery_skipped=delivery_skipped+1,delivery_next_at=n,delivery_failures=0,delivery_state='queued',delivery_error=NULL WHERE id=e.id;
   RETURN jsonb_build_object('state','skipped');
  END IF;
  UPDATE public.wishlist_alert_events SET delivery_state='leased',delivery_wishlist_id=w.id,delivery_lease_token=gen_random_uuid(),delivery_lease_until=n+interval '2 minutes' WHERE id=e.id RETURNING * INTO e;
  RETURN jsonb_build_object('state','ready','id',e.id::text,'token',e.delivery_lease_token,'user_id',w.user_id);
 EXCEPTION WHEN OTHERS THEN
  UPDATE public.wishlist_alert_events SET delivery_failures=delivery_failures+1,delivery_state=CASE WHEN delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END,delivery_next_at=n+make_interval(mins=>5*(delivery_failures+1)),delivery_error='claim_'||SQLSTATE,processed_at=CASE WHEN delivery_failures>=2 THEN n ELSE NULL END,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL,delivery_started_at=NULL,delivery_log_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state',CASE WHEN e.delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END);
 END;
END $$;

CREATE FUNCTION public.omni_wishlist_alert_begin(p_id bigint,p_token uuid,p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e public.wishlist_alert_events; w public.wishlists; payload jsonb; addr text; reason text; log_id uuid; n timestamptz:=clock_timestamp(); t time;
BEGIN
 SELECT * INTO e FROM public.wishlist_alert_events WHERE id=p_id AND delivery_state='leased' AND delivery_lease_token=p_token AND delivery_lease_until>n AND delivery_started_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','lost'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_wishlist_alert_policy WHERE id AND enabled) THEN
  UPDATE public.wishlist_alert_events SET delivery_state='queued',delivery_next_at=n,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','disabled');
 END IF;
 t=(n AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF t>=time '22:00' OR t<time '08:00' THEN
  UPDATE public.wishlist_alert_events SET delivery_state='retry_wait',delivery_next_at=(date_trunc('day',n AT TIME ZONE 'Asia/Kuala_Lumpur')+interval '8 hours'+CASE WHEN t>=time '22:00' THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE 'Asia/Kuala_Lumpur',delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','quiet_hours');
 END IF;
 SELECT * INTO w FROM public.wishlists WHERE id=e.delivery_wishlist_id AND product_id=e.product_id AND user_id=p_user AND created_at<=e.created_at FOR SHARE;
 IF NOT FOUND OR w.alert_prefs->'confirmed' IS DISTINCT FROM 'true'::jsonb OR w.alert_prefs->e.kind IS DISTINCT FROM 'true'::jsonb THEN reason='wishlist_consent_unavailable'; END IF;
 IF reason IS NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.promo_delivery:'||p_user::text,0));
  PERFORM 1 FROM public.marketing_email_consent WHERE user_id=p_user AND opted_in AND unsubscribed_at IS NULL FOR SHARE;
  reason=public.omni_marketing_email_eligibility(p_user,n);
  SELECT email INTO addr FROM auth.users WHERE id=p_user AND email_confirmed_at IS NOT NULL FOR SHARE;
  IF addr IS NULL OR EXISTS(SELECT 1 FROM public.suppressed_emails WHERE lower(email)=lower(addr)) OR EXISTS(SELECT 1 FROM public.wishlist_alert_log WHERE lower(recipient_email)=lower(addr) AND status='suppressed') THEN reason='recipient_unavailable'; END IF;
 END IF;
 n=clock_timestamp();
 IF e.delivery_lease_until<=n THEN RETURN jsonb_build_object('state','lost'); END IF;
 t=(n AT TIME ZONE 'Asia/Kuala_Lumpur')::time;
 IF NOT EXISTS(SELECT 1 FROM public.omni_wishlist_alert_policy WHERE id AND enabled) THEN
  UPDATE public.wishlist_alert_events SET delivery_state='queued',delivery_next_at=n,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','disabled');
 END IF;
 IF t>=time '22:00' OR t<time '08:00' THEN
  UPDATE public.wishlist_alert_events SET delivery_state='retry_wait',delivery_next_at=(date_trunc('day',n AT TIME ZONE 'Asia/Kuala_Lumpur')+interval '8 hours'+CASE WHEN t>=time '22:00' THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE 'Asia/Kuala_Lumpur',delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','quiet_hours');
 END IF;
 payload=public.omni_wishlist_alert_current(e);
 IF payload IS NULL THEN
  UPDATE public.wishlist_alert_events SET delivery_state='stale',processed_at=n,delivery_error='current_offer_unverified',delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','stale');
 END IF;
 IF reason IS NOT NULL OR EXISTS(SELECT 1 FROM public.promo_delivery_reservations WHERE user_id=p_user AND event_key='wishlist:'||e.id)
 OR EXISTS(SELECT 1 FROM public.wishlist_alert_log WHERE wishlist_id=e.delivery_wishlist_id AND event_key=e.event_key) THEN
  UPDATE public.wishlist_alert_events SET delivery_state='queued',delivery_cursor=delivery_wishlist_id,delivery_skipped=delivery_skipped+1,delivery_failures=0,delivery_next_at=n,delivery_error=NULL,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
  RETURN jsonb_build_object('state','skipped');
 END IF;
 INSERT INTO public.promo_delivery_reservations(user_id,event_key,source) VALUES(p_user,'wishlist:'||e.id,'marketing_email');
 INSERT INTO public.wishlist_alert_log(wishlist_id,product_id,variant_id,alert_type,event_key,recipient_email,status) VALUES(w.id,e.product_id,e.variant_id,e.kind,e.event_key,addr,'pending') RETURNING id INTO log_id;
 UPDATE public.wishlist_alert_events SET delivery_started_at=clock_timestamp(),delivery_log_id=log_id WHERE id=e.id;
 RETURN jsonb_build_object('state','started','id',e.id::text,'user_id',p_user,'email',addr,'kind',e.kind,'payload',payload);
END $$;

CREATE FUNCTION public.omni_wishlist_alert_retry(p_id bigint,p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e public.wishlist_alert_events; n timestamptz:=clock_timestamp();
BEGIN
 SELECT * INTO e FROM public.wishlist_alert_events WHERE id=p_id AND delivery_state='leased' AND delivery_lease_token=p_token AND delivery_lease_until>n AND delivery_started_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','unresolved'); END IF;
 UPDATE public.wishlist_alert_events SET delivery_failures=delivery_failures+1,delivery_state=CASE WHEN delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END,delivery_next_at=n+make_interval(mins=>5*(delivery_failures+1)),delivery_error='pre_start_failure',processed_at=CASE WHEN delivery_failures>=2 THEN n ELSE NULL END,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL WHERE id=e.id;
 RETURN jsonb_build_object('state',CASE WHEN e.delivery_failures>=2 THEN 'dead_letter' ELSE 'retry_wait' END);
END $$;

CREATE FUNCTION public.omni_wishlist_alert_settle(p_id bigint,p_token uuid,p_outcome text,p_provider_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e public.wishlist_alert_events; n timestamptz:=clock_timestamp();
BEGIN
 IF p_outcome IS NULL OR p_outcome NOT IN('accepted','suppressed','ambiguous') OR (p_outcome='accepted' AND (p_provider_id IS NULL OR length(p_provider_id) NOT BETWEEN 1 AND 240)) OR (p_outcome<>'accepted' AND p_provider_id IS NOT NULL) THEN RAISE EXCEPTION 'invalid_alert_receipt'; END IF;
 SELECT * INTO e FROM public.wishlist_alert_events WHERE id=p_id AND delivery_state='leased' AND delivery_lease_token=p_token AND delivery_lease_until>n AND delivery_started_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'alert_lease_lost'; END IF;
 UPDATE public.wishlist_alert_log SET status=CASE WHEN p_outcome='accepted' THEN 'sent' ELSE p_outcome END,provider_message_id=p_provider_id,error=CASE WHEN p_outcome='ambiguous' THEN 'provider_outcome_unknown' ELSE NULL END,sent_at=n WHERE id=e.delivery_log_id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'alert_receipt_missing'; END IF;
 UPDATE public.wishlist_alert_events SET delivery_state=CASE WHEN p_outcome='ambiguous' THEN 'needs_review' ELSE 'queued' END,delivery_cursor=delivery_wishlist_id,delivery_failures=0,
 delivery_accepted=delivery_accepted+(p_outcome='accepted')::int,delivery_skipped=delivery_skipped+(p_outcome='suppressed')::int,delivery_ambiguous=delivery_ambiguous+(p_outcome='ambiguous')::int,
 delivery_error=CASE WHEN p_outcome='ambiguous' THEN 'provider_outcome_unknown' ELSE NULL END,processed_at=CASE WHEN p_outcome='ambiguous' THEN n ELSE NULL END,delivery_next_at=n,delivery_lease_token=NULL,delivery_lease_until=NULL,delivery_wishlist_id=NULL,delivery_started_at=NULL,delivery_log_id=NULL WHERE id=e.id;
 RETURN jsonb_build_object('state','recorded','provider_accepted',p_outcome='accepted','inbox_delivered',NULL);
END $$;
REVOKE ALL ON FUNCTION public.omni_wishlist_alert_claim(),public.omni_wishlist_alert_begin(bigint,uuid,uuid),public.omni_wishlist_alert_retry(bigint,uuid),public.omni_wishlist_alert_settle(bigint,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_wishlist_alert_claim(),public.omni_wishlist_alert_begin(bigint,uuid,uuid),public.omni_wishlist_alert_retry(bigint,uuid),public.omni_wishlist_alert_settle(bigint,uuid,text,text) TO service_role;
-- Operator read model: aggregate actual rows, no raw recipient addresses,
-- provider responses or unsubscribe tokens leave the private log.
CREATE FUNCTION public.omni_wishlist_alert_health()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object(
  'enabled',(SELECT enabled FROM public.omni_wishlist_alert_policy WHERE id),
  'totalSaves',(SELECT count(*) FROM public.wishlists),
  'guestEmails',(SELECT count(*) FROM public.wishlists WHERE user_id IS NULL),
  'confirmedItemPreferences',(SELECT count(*) FROM public.wishlists WHERE user_id IS NOT NULL AND alert_prefs->'confirmed'='true'::jsonb AND (alert_prefs->'back_in_stock'='true'::jsonb OR alert_prefs->'price_drop'='true'::jsonb OR alert_prefs->'low_stock'='true'::jsonb)),
  'alertsByType',(SELECT jsonb_build_object('back_in_stock',count(*) FILTER(WHERE alert_type='back_in_stock'),'price_drop',count(*) FILTER(WHERE alert_type='price_drop'),'low_stock',count(*) FILTER(WHERE alert_type='low_stock')) FROM public.wishlist_alert_log WHERE status='sent' AND provider_message_id IS NOT NULL AND sent_at>=now()-interval '30 days'),
  'legacySentUnverified',(SELECT count(*) FROM public.wishlist_alert_log WHERE status='sent' AND provider_message_id IS NULL AND sent_at>=now()-interval '30 days'),
  'alertsFailed',(SELECT count(*) FROM public.wishlist_alert_log WHERE status='failed' AND sent_at>=now()-interval '30 days'),
  'alertsAmbiguous',(SELECT count(*) FROM public.wishlist_alert_log WHERE status='ambiguous' AND sent_at>=now()-interval '30 days'),
  'stuckEvents',(SELECT count(*) FROM public.wishlist_alert_events WHERE delivery_state IN('queued','retry_wait','leased') AND created_at<now()-interval '5 minutes'),
  'queueCounts',(SELECT coalesce(jsonb_object_agg(delivery_state,n),'{}'::jsonb) FROM (SELECT delivery_state,count(*) AS n FROM public.wishlist_alert_events GROUP BY delivery_state) s),
  'topProducts',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT p.id,p.title,p.slug,count(*) AS count FROM public.wishlists w JOIN public.store_public_products p ON p.id=w.product_id WHERE p.slug IS NOT NULL AND p.title IS NOT NULL AND lower(btrim(p.slug)) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan') GROUP BY p.id,p.title,p.slug ORDER BY count(*) DESC,p.id LIMIT 10) x),
  'recentEvents',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT id::text,kind,product_id,variant_id,old_value,new_value,CASE WHEN source_contract='sellable_v2' AND event_key ~ '^(stock|price):[0-9a-f-]{36}$' THEN event_key ELSE 'legacy_redacted' END AS event_key,created_at,processed_at,delivery_state,delivery_accepted,delivery_skipped,delivery_ambiguous,delivery_failures,delivery_next_at,delivery_error FROM public.wishlist_alert_events ORDER BY id DESC LIMIT 25) x),
  'recentLogs',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT id,product_id,alert_type,CASE WHEN event_key ~ '^(stock|price):[0-9a-f-]{36}$' THEN event_key ELSE 'legacy_redacted' END AS event_key,status,sent_at,(provider_message_id IS NOT NULL) AS has_provider_receipt,CASE WHEN status='ambiguous' THEN 'provider_outcome_unknown' WHEN status='failed' THEN 'send_failed' WHEN status='suppressed' THEN 'recipient_suppressed' ELSE NULL END AS error FROM public.wishlist_alert_log ORDER BY sent_at DESC,id LIMIT 25) x),
  'basis','provider_acceptance_not_inbox_delivery',
  'inbox_delivered',NULL
 )
$$;
REVOKE ALL ON FUNCTION public.omni_wishlist_alert_health() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_wishlist_alert_health() TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
