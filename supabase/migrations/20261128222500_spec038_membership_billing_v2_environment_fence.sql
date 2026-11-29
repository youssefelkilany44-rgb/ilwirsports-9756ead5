-- allow-truncate: only ACL privilege revocations and privilege-name checks; no TRUNCATE statement.
-- REVIEW ONLY. R34 membership authority v2. Do not apply without exact
-- installed catalog/owner/ACL preflight, independent review and isolated grants.
-- Replaces R33 cancellation candidate; do NOT run both.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
-- R136: atomic membership V2 billing installation + payment-environment fence.
-- Retain all historical intents, memberships, events and provider bindings.
-- No new checkout domain, provider calls, Live activation, or receipt backfill.
DO $r136_preflight$
BEGIN
 IF current_user <> 'postgres' THEN RAISE EXCEPTION 'R136_OWNER_DRIFT'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.admin_payment_readiness_v2()'))
     IS DISTINCT FROM 'e36beed6db950100b1cc1c943238cefb'
 THEN RAISE EXCEPTION 'R136_PAYMENT_AUTHORITY_DRIFT'; END IF;
 IF public.admin_payment_readiness_v2()->'accepting_domains' IS DISTINCT FROM '["store"]'::jsonb
 OR public.admin_payment_readiness_v2()->>'mode' IS DISTINCT FROM 'sandbox'
 THEN RAISE EXCEPTION 'R136_PAYMENT_FENCE_DRIFT'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.sync_profile_display_tier(uuid)'))
     IS DISTINCT FROM 'abc27f803924ea39476dc4a34a28085e'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.get_active_membership_tier(uuid)'))
     IS DISTINCT FROM '685c8698b660f347079cf0f1108d8d3f'
 THEN RAISE EXCEPTION 'R136_PROJECTION_DRIFT'; END IF;
 IF EXISTS(SELECT 1 FROM public.memberships m WHERE m.provider='hitpay'
     AND m.payment_mode IS DISTINCT FROM 'sandbox'
     AND m.status IN ('active','cancelled') AND (m.period_end IS NULL OR m.period_end>now()))
 THEN RAISE EXCEPTION 'R136_HISTORICAL_LIVE_OR_UNKNOWN_RECONCILIATION_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.xp_boosts WHERE source='membership' AND expires_at>now())
 THEN RAISE EXCEPTION 'R136_EXISTING_XP_RECONCILIATION_REQUIRED'; END IF;
END $r136_preflight$;

CREATE TABLE public.membership_charge_receipts_v2 (
 payment_mode text NOT NULL CHECK(payment_mode IN ('sandbox','live')),
 charge_id uuid NOT NULL,
 intent_id uuid NOT NULL REFERENCES public.membership_billing_intents(id),
 user_id uuid NOT NULL,
 tier public.membership_tier NOT NULL CHECK(tier IN ('plus','pro','elite')),
 subscription_id text NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 failure_at timestamptz,
 paid_at timestamptz,
 phase text CHECK(phase IN ('initial','renewal')),
 event_id text,
 PRIMARY KEY(payment_mode,charge_id),
 CHECK (failure_at IS NOT NULL OR paid_at IS NOT NULL),
 CHECK ((paid_at IS NULL AND phase IS NULL AND event_id IS NULL) OR
        (paid_at IS NOT NULL AND phase IS NOT NULL AND event_id IS NOT NULL))
);
CREATE UNIQUE INDEX membership_charge_receipts_v2_one_initial
 ON public.membership_charge_receipts_v2(intent_id) WHERE phase='initial';
CREATE INDEX membership_charge_receipts_v2_intent_paid
 ON public.membership_charge_receipts_v2(intent_id,paid_at);
ALTER TABLE public.membership_charge_receipts_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_charge_receipts_v2 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.membership_charge_receipts_v2 TO service_role;

CREATE TABLE public.membership_cancel_operations_v2 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 tier public.membership_tier NOT NULL,
 intent_id uuid NOT NULL REFERENCES public.membership_billing_intents(id),
 subscription_id text NOT NULL,
 payment_mode text NOT NULL CHECK(payment_mode IN ('sandbox','live')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed')),
 started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 confirmed_at timestamptz,
 UNIQUE(payment_mode,subscription_id),
 CHECK((state='pending' AND confirmed_at IS NULL) OR (state='confirmed' AND confirmed_at IS NOT NULL))
);
CREATE UNIQUE INDEX membership_cancel_operations_v2_pending_user
 ON public.membership_cancel_operations_v2(user_id) WHERE state='pending';
ALTER TABLE public.membership_cancel_operations_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_cancel_operations_v2 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.membership_cancel_operations_v2 TO service_role;
-- Target postgres default ACLs grant sandbox_exec SELECT and INSERT on
-- newly created public relations. Fence both new receipt tables explicitly.
DO $membership_receipt_acl$ DECLARE t text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
  REVOKE ALL ON public.membership_charge_receipts_v2,public.membership_cancel_operations_v2 FROM sandbox_exec;
  FOREACH t IN ARRAY ARRAY['membership_charge_receipts_v2','membership_cancel_operations_v2'] LOOP
   IF has_table_privilege('sandbox_exec','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege('sandbox_exec','public.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
   THEN RAISE EXCEPTION 'MEMBERSHIP_RECEIPT_EFFECTIVE_SANDBOX_ACL %',t; END IF;
  END LOOP;
 END IF;
END $membership_receipt_acl$;

-- One user lock order for claim, resolve, charge, cancel, and historical
-- manual approval: advisory user -> subscription ledger -> intent -> membership
-- -> charge/operation receipt. Cross-user charge id collision fenced by unique
-- (mode,charge_id); do not grant until the exact receipt insertion succeeded.
CREATE FUNCTION public.claim_membership_checkout_slot_v2(
 p_user_id uuid,p_tier public.membership_tier,p_cycle text,p_amount_cents integer,p_currency text,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE i public.membership_billing_intents%ROWTYPE;
 s public.membership_provider_subscriptions%ROWTYPE; tok text;
 tier_row public.membership_tiers%ROWTYPE; n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_tier IS NULL OR p_tier NOT IN ('plus','pro','elite') OR p_cycle IS NULL OR p_cycle NOT IN ('monthly','yearly')
 OR p_amount_cents IS NULL OR p_amount_cents<=0 OR p_currency IS NULL OR p_currency!~'^[A-Z]{3}$'
 OR p_mode IS NULL OR p_mode NOT IN ('sandbox','live') THEN RETURN jsonb_build_object('ok',false,'reason','invalid_claim'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
 IF p_mode='sandbox' AND NOT EXISTS(SELECT 1 FROM public.account_classifications a WHERE a.user_id=p_user_id AND a.account_kind::text='test')
 THEN RETURN jsonb_build_object('ok',false,'reason','sandbox_test_actor_required'); END IF;
 SELECT * INTO tier_row FROM public.membership_tiers WHERE tier=p_tier FOR SHARE;
 IF NOT FOUND OR tier_row.active IS NOT TRUE OR upper(tier_row.currency) IS DISTINCT FROM p_currency
 OR (CASE WHEN p_cycle='yearly' THEN tier_row.price_yearly_cents ELSE tier_row.price_monthly_cents END) IS DISTINCT FROM p_amount_cents
 THEN RETURN jsonb_build_object('ok',false,'reason','price_changed'); END IF;
 IF EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2 WHERE user_id=p_user_id AND state='pending')
 THEN RETURN jsonb_build_object('ok',false,'reason','cancellation_pending'); END IF;
 SELECT count(*) INTO n FROM public.membership_provider_subscriptions WHERE user_id=p_user_id AND status='active';
 IF n>1 THEN RETURN jsonb_build_object('ok',false,'reason','ambiguous_subscription'); END IF;
 SELECT * INTO s FROM public.membership_provider_subscriptions WHERE user_id=p_user_id AND status='active' FOR UPDATE;
 IF FOUND THEN
   SELECT * INTO i FROM public.membership_billing_intents WHERE id=s.intent_id FOR UPDATE;
   IF NOT FOUND OR i.user_id IS DISTINCT FROM p_user_id OR i.tier IS DISTINCT FROM s.tier OR i.provider<>'hitpay'
     OR i.recurring_billing_id IS DISTINCT FROM s.recurring_billing_id OR i.provider_ref IS DISTINCT FROM s.recurring_billing_id
     OR i.payment_mode IS DISTINCT FROM p_mode OR i.provider_creation_state IS DISTINCT FROM 'ready'
   THEN RETURN jsonb_build_object('ok',false,'reason','subscription_reconciliation_required'); END IF;
   IF i.tier=p_tier AND i.cycle=p_cycle THEN
     IF i.status='completed' THEN RETURN jsonb_build_object('ok',false,'reason','already_subscribed'); END IF;
     IF i.status NOT IN ('pending','failed') OR i.amount_cents<>p_amount_cents OR upper(i.currency)<>p_currency OR nullif(i.checkout_url,'') IS NULL
     THEN RETURN jsonb_build_object('ok',false,'reason','subscription_reconciliation_required'); END IF;
     RETURN jsonb_build_object('ok',true,'state','ready','intent_id',i.id);
   END IF;
   RETURN jsonb_build_object('ok',false,'reason','switch_required','sibling_tier',s.tier,
     'sibling_recurring_id',s.recurring_billing_id);
 END IF;
 -- Without an active ledger, no empty provider list, failed old intent or
 -- unbound historical paid row can authorize another provider POST.
 IF EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p_user_id AND m.provider='hitpay'
   AND m.recurring_billing_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l
     WHERE l.user_id=m.user_id AND l.tier=m.tier AND l.recurring_billing_id=m.recurring_billing_id AND l.status='cancelled'))
 THEN RETURN jsonb_build_object('ok',false,'reason','historical_subscription_reconciliation'); END IF;
 IF EXISTS(SELECT 1 FROM public.membership_billing_intents x WHERE x.user_id=p_user_id AND x.provider='hitpay'
 AND x.status IN ('abandoned','cancelled','completed') AND
 ((x.status='completed' OR x.provider_creation_state IS NOT NULL OR x.provider_ref IS NOT NULL OR x.recurring_billing_id IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l WHERE l.intent_id=x.id
 AND l.user_id=x.user_id AND l.recurring_billing_id=x.recurring_billing_id AND l.status='cancelled')))
 THEN RETURN jsonb_build_object('ok',false,'reason','historical_intent_reconciliation'); END IF;
 SELECT count(*) INTO n FROM public.membership_billing_intents x WHERE x.user_id=p_user_id AND x.provider='hitpay'
   AND x.status IN ('pending','failed');
 IF n>1 THEN RETURN jsonb_build_object('ok',false,'reason','ambiguous_pending_intents'); END IF;
 IF n=1 THEN
   SELECT * INTO i FROM public.membership_billing_intents x WHERE x.user_id=p_user_id AND x.provider='hitpay'
     AND x.status IN ('pending','failed') FOR UPDATE;
   IF i.status<>'pending' OR i.tier<>p_tier OR i.cycle<>p_cycle OR i.payment_mode IS DISTINCT FROM p_mode
      OR i.amount_cents<>p_amount_cents OR upper(i.currency)<>p_currency OR i.provider_creation_state IS DISTINCT FROM 'in_progress'
      OR nullif(i.provider_creation_token,'') IS NULL OR i.provider_creation_started_at IS NULL
      OR i.recurring_billing_id IS NOT NULL OR i.provider_ref IS NOT NULL
   THEN RETURN jsonb_build_object('ok',false,'reason','pending_outcome_reconciliation'); END IF;
   IF i.provider_creation_started_at>statement_timestamp()-interval '10 minutes'
   THEN RETURN jsonb_build_object('ok',true,'state','in_progress','intent_id',i.id); END IF;
   RETURN jsonb_build_object('ok',true,'state','recover','intent_id',i.id,'lease_token',i.provider_creation_token);
 END IF;
 tok:=gen_random_uuid()::text;
 INSERT INTO public.membership_billing_intents(user_id,tier,cycle,provider,amount_cents,currency,status,payment_mode,
 provider_creation_state,provider_creation_token,provider_creation_started_at)
 VALUES(p_user_id,p_tier,p_cycle,'hitpay',p_amount_cents,p_currency,'pending',p_mode,'in_progress',tok,statement_timestamp())
 RETURNING * INTO i;
 RETURN jsonb_build_object('ok',true,'state','create_provider','intent_id',i.id,'lease_token',tok);
END $fn$;

CREATE FUNCTION public.resolve_membership_checkout_slot_v2(
 p_user_id uuid,p_intent_id uuid,p_token text,p_mode text,p_subscription_id text,p_checkout_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE i public.membership_billing_intents%ROWTYPE; s public.membership_provider_subscriptions%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_intent_id IS NULL OR nullif(p_token,'') IS NULL OR p_mode IS NULL OR p_mode NOT IN ('sandbox','live')
 OR p_subscription_id IS NULL OR p_subscription_id!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR p_checkout_url IS NULL OR length(p_checkout_url)>2048 OR p_checkout_url!~'^https://'
 THEN RETURN jsonb_build_object('ok',false,'reason','invalid_resolution'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
 IF p_mode='sandbox' AND NOT EXISTS(SELECT 1 FROM public.account_classifications a WHERE a.user_id=p_user_id AND a.account_kind::text='test')
 THEN RETURN jsonb_build_object('ok',false,'reason','sandbox_test_actor_required'); END IF;
 IF EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2 WHERE user_id=p_user_id AND state='pending')
 THEN RETURN jsonb_build_object('ok',false,'reason','cancellation_pending'); END IF;
 SELECT * INTO s FROM public.membership_provider_subscriptions WHERE recurring_billing_id=p_subscription_id FOR UPDATE;
 SELECT * INTO i FROM public.membership_billing_intents WHERE id=p_intent_id FOR UPDATE;
 IF NOT FOUND OR i.user_id IS DISTINCT FROM p_user_id OR i.provider<>'hitpay' OR i.payment_mode IS DISTINCT FROM p_mode
 OR i.provider_creation_token IS DISTINCT FROM p_token OR i.status NOT IN ('pending','failed')
 THEN RETURN jsonb_build_object('ok',false,'reason','lease_mismatch'); END IF;
 IF i.provider_creation_state='ready' THEN
   IF s.intent_id=i.id AND s.user_id=i.user_id AND s.tier=i.tier AND s.status='active'
     AND i.recurring_billing_id=p_subscription_id AND i.provider_ref=p_subscription_id AND i.checkout_url=p_checkout_url
   THEN RETURN jsonb_build_object('ok',true,'state','ready','intent_id',i.id); END IF;
   RETURN jsonb_build_object('ok',false,'reason','ledger_mismatch');
 END IF;
 IF i.provider_creation_state IS DISTINCT FROM 'in_progress' OR i.status<>'pending' OR i.recurring_billing_id IS NOT NULL
 OR i.provider_ref IS NOT NULL OR s.id IS NOT NULL OR EXISTS(SELECT 1 FROM public.membership_provider_subscriptions
    WHERE user_id=p_user_id AND status='active')
 THEN RETURN jsonb_build_object('ok',false,'reason','ledger_conflict'); END IF;
 INSERT INTO public.membership_provider_subscriptions(user_id,tier,recurring_billing_id,intent_id,status)
 VALUES(i.user_id,i.tier,p_subscription_id,i.id,'active');
 UPDATE public.membership_billing_intents SET provider_creation_state='ready',recurring_billing_id=p_subscription_id,
 provider_ref=p_subscription_id,checkout_url=p_checkout_url WHERE id=i.id;
 RETURN jsonb_build_object('ok',true,'state','ready','intent_id',i.id);
END $fn$;

CREATE FUNCTION public.apply_membership_charge_v2(
 p_mode text,p_subscription_id text,p_charge_id uuid,p_reference text,p_amount_cents integer,
 p_currency text,p_occurred_at timestamptz,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE s public.membership_provider_subscriptions%ROWTYPE; i public.membership_billing_intents%ROWTYPE;
 m public.memberships%ROWTYPE; r public.membership_charge_receipts_v2%ROWTYPE;
 actor uuid; phase_ text; event_ text; end_ timestamptz; latest_paid timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_mode IS NULL OR p_mode NOT IN ('sandbox','live') OR p_charge_id IS NULL OR p_subscription_id IS NULL
 OR p_subscription_id!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR p_subscription_id=p_charge_id::text
 OR p_amount_cents IS NULL OR p_amount_cents<=0 OR p_currency IS NULL OR p_currency!~'^[A-Z]{3}$'
 OR p_occurred_at IS NULL OR NOT isfinite(p_occurred_at) OR p_occurred_at>statement_timestamp()+interval '5 minutes'
 OR p_status IS NULL OR p_status NOT IN ('succeeded','failed')
 THEN RETURN jsonb_build_object('state','held','reason','invalid_charge'); END IF;
 SELECT user_id INTO actor FROM public.membership_provider_subscriptions WHERE recurring_billing_id=p_subscription_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held','reason','subscription_unknown'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext(actor::text));
 IF p_mode='sandbox' AND NOT EXISTS(SELECT 1 FROM public.account_classifications a WHERE a.user_id=actor AND a.account_kind::text='test')
 THEN RETURN jsonb_build_object('state','held','reason','sandbox_test_actor_required'); END IF;
 SELECT * INTO s FROM public.membership_provider_subscriptions WHERE recurring_billing_id=p_subscription_id FOR UPDATE;
 SELECT * INTO i FROM public.membership_billing_intents WHERE id=s.intent_id FOR UPDATE;
 IF NOT FOUND OR s.user_id IS DISTINCT FROM actor OR i.user_id IS DISTINCT FROM actor OR i.tier IS DISTINCT FROM s.tier
 OR i.provider<>'hitpay' OR i.tier NOT IN ('plus','pro','elite') OR i.cycle NOT IN ('monthly','yearly')
 OR i.provider_creation_state IS DISTINCT FROM 'ready' OR i.recurring_billing_id IS DISTINCT FROM p_subscription_id
 OR i.provider_ref IS DISTINCT FROM p_subscription_id OR i.payment_mode IS DISTINCT FROM p_mode
 OR i.amount_cents IS DISTINCT FROM p_amount_cents OR upper(i.currency) IS DISTINCT FROM p_currency
 OR (p_reference IS NOT NULL AND p_reference IS DISTINCT FROM 'mem_'||i.id::text) OR p_occurred_at<i.created_at
 THEN RETURN jsonb_build_object('state','held','reason','charge_binding_mismatch'); END IF;
 SELECT * INTO m FROM public.memberships WHERE user_id=actor AND tier=i.tier FOR UPDATE;
 IF p_mode='sandbox' AND m.id IS NOT NULL AND m.payment_mode IS DISTINCT FROM 'sandbox'
 THEN RETURN jsonb_build_object('state','held','reason','sandbox_membership_conflict'); END IF;
 SELECT * INTO r FROM public.membership_charge_receipts_v2 WHERE payment_mode=p_mode AND charge_id=p_charge_id FOR UPDATE;
 IF FOUND THEN
   IF r.intent_id<>i.id OR r.user_id<>actor OR r.tier<>i.tier OR r.subscription_id<>p_subscription_id
     OR r.amount_cents<>p_amount_cents OR r.currency<>p_currency
   THEN RETURN jsonb_build_object('state','held','reason','charge_identity_conflict'); END IF;
   IF r.paid_at IS NOT NULL THEN
     IF p_status='succeeded' AND r.paid_at=p_occurred_at
     THEN RETURN jsonb_build_object('state','duplicate','phase',r.phase,'event_id',r.event_id,'user_id',actor,'tier',i.tier); END IF;
     RETURN jsonb_build_object('state','held','reason','already_paid_charge');
   END IF;
   IF p_status='failed' THEN RETURN jsonb_build_object('state','failed_recorded','reason','duplicate_failure'); END IF;
   IF p_occurred_at<r.failure_at THEN RETURN jsonb_build_object('state','held','reason','stale_charge'); END IF;
 END IF;
 IF s.status<>'active' OR EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2
   WHERE user_id=actor AND state='pending') OR i.status NOT IN ('pending','failed','completed')
 THEN RETURN jsonb_build_object('state','held','reason','subscription_not_settleable'); END IF;
 -- No old receipt or old charge alias may be interpreted as a fresh charge.
 IF EXISTS(SELECT 1 FROM public.membership_billing_events e WHERE e.provider='hitpay'
    AND (e.event_id='hitpay:'||p_charge_id::text OR e.payload->>'id'=p_charge_id::text OR
      e.payload->>'payment_id'=p_charge_id::text OR e.payload->>'payment_request_id'=p_charge_id::text))
 THEN RETURN jsonb_build_object('state','held','reason','legacy_charge_reconciliation'); END IF;
 IF p_status='failed' THEN
   INSERT INTO public.membership_charge_receipts_v2(payment_mode,charge_id,intent_id,user_id,tier,subscription_id,amount_cents,currency,failure_at)
   VALUES(p_mode,p_charge_id,i.id,actor,i.tier,p_subscription_id,p_amount_cents,p_currency,p_occurred_at)
   ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN RETURN jsonb_build_object('state','held','reason','charge_identity_conflict'); END IF;
   INSERT INTO public.membership_billing_events(provider,event_id,event_type,provider_ref,user_id,tier,payload,provider_time)
   VALUES('hitpay','hitpay:membership-failure-v2:'||p_mode||':'||p_charge_id::text,'failed',p_subscription_id,actor,i.tier,
     jsonb_build_object('authority','membership_charge_v2','intent_id',i.id,'charge_id',p_charge_id,'payment_mode',p_mode,
      'amount_cents',p_amount_cents,'currency',p_currency),p_occurred_at);
   -- Failed renewal never revokes an already-paid period or resurrects a
   -- cancelled subscription. Expiry remains the established entitlement boundary.
   UPDATE public.membership_billing_intents SET status='failed' WHERE id=i.id AND status='pending';
   RETURN jsonb_build_object('state','failed_recorded','reason','failed_charge');
 END IF;
 SELECT max(paid_at) INTO latest_paid FROM public.membership_charge_receipts_v2 WHERE intent_id=i.id;
 IF i.status='completed' THEN
   IF NOT EXISTS(SELECT 1 FROM public.membership_charge_receipts_v2 WHERE intent_id=i.id AND phase='initial')
     OR m.id IS NULL OR m.provider<>'hitpay' OR m.recurring_billing_id IS DISTINCT FROM p_subscription_id
     OR m.payment_mode IS DISTINCT FROM p_mode OR m.cancel_at_period_end IS TRUE
     OR latest_paid IS NULL OR p_occurred_at<=latest_paid
   THEN RETURN jsonb_build_object('state','held','reason','renewal_binding_or_history_unverified'); END IF;
   phase_:='renewal'; event_:='hitpay:membership-charge-v2:'||p_mode||':'||p_charge_id::text;
 ELSE
   IF latest_paid IS NOT NULL OR EXISTS(SELECT 1 FROM public.membership_billing_events
     WHERE provider='hitpay' AND event_id='hitpay:membership-initial:'||i.id::text)
     OR (m.id IS NOT NULL AND ((m.provider='hitpay' AND
       (m.payment_mode IS DISTINCT FROM p_mode OR m.recurring_billing_id=p_subscription_id OR
         (m.recurring_billing_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l
           WHERE l.user_id=actor AND l.tier=i.tier AND l.recurring_billing_id=m.recurring_billing_id AND l.status='cancelled'))))
       OR (m.provider<>'hitpay' AND m.period_end>statement_timestamp())))
   THEN RETURN jsonb_build_object('state','held','reason','initial_history_or_mode_unverified'); END IF;
   phase_:='initial'; event_:='hitpay:membership-initial:'||i.id::text;
 END IF;
 -- Cross-user concurrent reuse of a charge ID cannot grant a second entitlement.
 IF r.charge_id IS NULL THEN
   INSERT INTO public.membership_charge_receipts_v2(payment_mode,charge_id,intent_id,user_id,tier,subscription_id,amount_cents,currency,paid_at,phase,event_id)
   VALUES(p_mode,p_charge_id,i.id,actor,i.tier,p_subscription_id,p_amount_cents,p_currency,p_occurred_at,phase_,event_)
   ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN RETURN jsonb_build_object('state','held','reason','charge_identity_conflict'); END IF;
 ELSE
   UPDATE public.membership_charge_receipts_v2 SET paid_at=p_occurred_at,phase=phase_,event_id=event_
    WHERE payment_mode=p_mode AND charge_id=p_charge_id AND paid_at IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'charge_receipt_cas_failed'; END IF;
 END IF;
 end_:=greatest(coalesce(m.period_end,statement_timestamp()),statement_timestamp())+
   CASE WHEN i.cycle='yearly' THEN interval '1 year' ELSE interval '1 month' END;
 INSERT INTO public.membership_billing_events(provider,event_id,event_type,provider_ref,user_id,tier,payload,provider_time)
 VALUES('hitpay',event_,'succeeded',p_subscription_id,actor,i.tier,
   jsonb_build_object('authority','membership_charge_v2','intent_id',i.id,'charge_id',p_charge_id,
    'subscription_id',p_subscription_id,'payment_mode',p_mode,'amount_cents',p_amount_cents,'currency',p_currency,
    'cycle',i.cycle,'period_start',CASE WHEN m.period_end IS NULL OR m.period_end<=statement_timestamp() THEN statement_timestamp() ELSE m.period_start END,'period_end',end_,'phase',phase_),p_occurred_at);
 INSERT INTO public.memberships(user_id,tier,status,period_start,period_end,provider,provider_ref,recurring_billing_id,payment_mode,cancel_at_period_end)
 VALUES(actor,i.tier,'active',CASE WHEN m.period_end IS NULL OR m.period_end<=statement_timestamp() THEN statement_timestamp() ELSE m.period_start END,end_,'hitpay',p_subscription_id,p_subscription_id,p_mode,false)
 ON CONFLICT(user_id,tier) DO UPDATE SET status='active',period_start=excluded.period_start,period_end=excluded.period_end,provider='hitpay',
 provider_ref=excluded.provider_ref,recurring_billing_id=excluded.recurring_billing_id,payment_mode=excluded.payment_mode,cancel_at_period_end=false;
 UPDATE public.membership_billing_intents SET status='completed' WHERE id=i.id;
 PERFORM public.sync_profile_display_tier(actor);
 RETURN jsonb_build_object('state','applied','phase',phase_,'event_id',event_,'user_id',actor,'tier',i.tier);
END $fn$;

CREATE FUNCTION public.membership_paid_return_v2(p_user_id uuid,p_intent_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT coalesce((SELECT jsonb_build_object('ok',true,'tier',i.tier)
 FROM public.membership_billing_intents i
 JOIN public.membership_charge_receipts_v2 r ON r.intent_id=i.id AND r.phase='initial'
 JOIN public.membership_billing_events e ON e.provider='hitpay' AND e.event_id=r.event_id
 JOIN public.memberships m ON m.user_id=i.user_id AND m.tier=i.tier
 WHERE auth.role()='service_role' AND i.id=p_intent_id AND i.user_id=p_user_id AND i.provider='hitpay' AND i.status='completed'
 AND r.user_id=i.user_id AND r.tier=i.tier AND r.payment_mode=i.payment_mode AND r.subscription_id=i.recurring_billing_id
 AND r.amount_cents=i.amount_cents AND r.currency=upper(i.currency) AND r.paid_at IS NOT NULL
 AND e.user_id=i.user_id AND e.tier=i.tier AND e.provider_ref=r.subscription_id
 AND e.payload->>'authority'='membership_charge_v2' AND e.payload->>'charge_id'=r.charge_id::text
 AND m.provider='hitpay' AND m.recurring_billing_id=r.subscription_id AND m.payment_mode=r.payment_mode
 AND m.status IN ('active','cancelled') AND isfinite(m.period_end) AND m.period_end>now()),
 jsonb_build_object('ok',false,'tier',null,'reason','payment_confirmation_pending'));
$fn$;

CREATE FUNCTION public.membership_begin_cancel_v2(p_user_id uuid,p_tier public.membership_tier,
 p_expected_subscription text DEFAULT NULL,p_expected_mode text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE s public.membership_provider_subscriptions%ROWTYPE; i public.membership_billing_intents%ROWTYPE;
 o public.membership_cancel_operations_v2%ROWTYPE; n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_tier IS NULL OR p_tier NOT IN ('plus','pro','elite') THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
 SELECT count(*) INTO n FROM public.membership_provider_subscriptions
 WHERE user_id=p_user_id AND tier=p_tier AND status='active';
 IF n>1 THEN RETURN NULL; END IF;
 SELECT * INTO s FROM public.membership_provider_subscriptions WHERE user_id=p_user_id AND tier=p_tier AND status='active' FOR UPDATE;
 IF NOT FOUND THEN
   SELECT * INTO o FROM public.membership_cancel_operations_v2 WHERE user_id=p_user_id AND tier=p_tier AND state='confirmed'
     AND (p_expected_subscription IS NULL OR subscription_id=p_expected_subscription)
     AND (p_expected_mode IS NULL OR payment_mode=p_expected_mode) ORDER BY confirmed_at DESC LIMIT 1;
   IF NOT FOUND OR EXISTS(SELECT 1 FROM public.membership_billing_intents WHERE user_id=p_user_id AND tier=p_tier
      AND provider='hitpay' AND status IN ('pending','failed')) THEN RETURN NULL; END IF;
   RETURN jsonb_build_object('operation_id',o.id,'intent_id',o.intent_id,'user_id',o.user_id,'tier',o.tier,'provider','hitpay',
     'recurring_billing_id',o.subscription_id,'payment_mode',o.payment_mode,'state',o.state);
 END IF;
 SELECT * INTO i FROM public.membership_billing_intents WHERE id=s.intent_id FOR UPDATE;
 IF NOT FOUND OR i.user_id<>p_user_id OR i.tier<>p_tier OR i.provider<>'hitpay' OR i.payment_mode IS NULL
 OR i.payment_mode NOT IN ('sandbox','live') OR i.recurring_billing_id IS DISTINCT FROM s.recurring_billing_id
 OR i.provider_ref IS DISTINCT FROM s.recurring_billing_id OR i.provider_creation_state IS DISTINCT FROM 'ready'
 OR i.status NOT IN ('pending','failed','completed')
 OR (p_expected_subscription IS NOT NULL AND p_expected_subscription<>s.recurring_billing_id)
 OR (p_expected_mode IS NOT NULL AND p_expected_mode<>i.payment_mode)
 THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2 WHERE user_id=p_user_id AND state='pending'
  AND (subscription_id<>s.recurring_billing_id OR payment_mode<>i.payment_mode)) THEN RETURN NULL; END IF;
 INSERT INTO public.membership_cancel_operations_v2(user_id,tier,intent_id,subscription_id,payment_mode)
 VALUES(p_user_id,p_tier,i.id,s.recurring_billing_id,i.payment_mode) ON CONFLICT DO NOTHING;
 SELECT * INTO o FROM public.membership_cancel_operations_v2 WHERE payment_mode=i.payment_mode AND subscription_id=s.recurring_billing_id FOR UPDATE;
 IF NOT FOUND OR o.user_id<>p_user_id OR o.tier<>p_tier OR o.intent_id<>i.id OR o.state<>'pending' THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('operation_id',o.id,'intent_id',o.intent_id,'user_id',o.user_id,'tier',o.tier,'provider','hitpay',
 'recurring_billing_id',o.subscription_id,'payment_mode',o.payment_mode,'state',o.state);
END $fn$;

CREATE FUNCTION public.membership_finalize_cancel_v2(p_user_id uuid,p_operation_id uuid,p_subscription_id text,p_mode text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE s public.membership_provider_subscriptions%ROWTYPE; i public.membership_billing_intents%ROWTYPE;
 o public.membership_cancel_operations_v2%ROWTYPE; m public.memberships%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_operation_id IS NULL OR p_subscription_id IS NULL OR p_mode IS NULL OR p_mode NOT IN ('sandbox','live') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
 SELECT * INTO s FROM public.membership_provider_subscriptions WHERE recurring_billing_id=p_subscription_id FOR UPDATE;
 SELECT * INTO i FROM public.membership_billing_intents WHERE id=s.intent_id FOR UPDATE;
 IF NOT FOUND OR s.user_id<>p_user_id OR i.user_id<>p_user_id OR i.tier<>s.tier OR i.provider<>'hitpay'
 OR i.recurring_billing_id IS DISTINCT FROM p_subscription_id OR i.provider_ref IS DISTINCT FROM p_subscription_id
 OR i.payment_mode IS DISTINCT FROM p_mode THEN RETURN false; END IF;
 SELECT * INTO m FROM public.memberships WHERE user_id=p_user_id AND tier=i.tier FOR UPDATE;
 SELECT * INTO o FROM public.membership_cancel_operations_v2 WHERE id=p_operation_id FOR UPDATE;
 IF NOT FOUND OR o.user_id<>p_user_id OR o.intent_id<>i.id OR o.tier<>i.tier OR o.subscription_id<>p_subscription_id OR o.payment_mode<>p_mode
 THEN RETURN false; END IF;
 IF o.state='confirmed' THEN RETURN s.status='cancelled'; END IF;
 IF o.state<>'pending' OR s.status<>'active' THEN RETURN false; END IF;
 IF m.id IS NOT NULL AND m.recurring_billing_id=p_subscription_id AND
 (m.provider<>'hitpay' OR m.payment_mode IS DISTINCT FROM p_mode) THEN RETURN false; END IF;
 UPDATE public.membership_provider_subscriptions SET status='cancelled' WHERE id=s.id;
 -- Keep paid active status through period_end; flag stops renewal, not access.
 UPDATE public.memberships SET cancel_at_period_end=true
 WHERE user_id=p_user_id AND tier=i.tier AND provider='hitpay' AND recurring_billing_id=p_subscription_id AND payment_mode=p_mode;
 -- Keep paid history; close only the unpaid intent so a new claim can proceed.
 UPDATE public.membership_billing_intents SET status='cancelled' WHERE id=i.id AND status IN ('pending','failed');
 UPDATE public.membership_cancel_operations_v2 SET state='confirmed',confirmed_at=statement_timestamp() WHERE id=o.id;
 INSERT INTO public.membership_billing_events(provider,event_id,event_type,provider_ref,user_id,tier,payload,provider_time)
 VALUES('hitpay','hitpay:membership-cancel-v2:'||o.id::text,'cancelled',p_subscription_id,p_user_id,i.tier,
   jsonb_build_object('authority','membership_cancel_v2','operation_id',o.id,'payment_mode',p_mode),statement_timestamp());
 RETURN true;
END $fn$;

CREATE FUNCTION public.approve_historical_membership_receipt_v2(p_actor uuid,p_intent_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE actor uuid; i public.membership_billing_intents%ROWTYPE; m public.memberships%ROWTYPE; event_ text; start_ timestamptz; end_ timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR public.has_role(p_actor,'admin'::public.app_role) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT user_id INTO actor FROM public.membership_billing_intents WHERE id=p_intent_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','intent_missing'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext(actor::text));
 SELECT * INTO i FROM public.membership_billing_intents WHERE id=p_intent_id FOR UPDATE;
 IF NOT FOUND OR i.user_id<>actor OR i.provider<>'manual' OR i.tier NOT IN ('plus','pro','elite') OR i.cycle NOT IN ('monthly','yearly')
 OR i.amount_cents<=0 OR i.payment_mode='sandbox' THEN RETURN jsonb_build_object('ok',false,'reason','manual_receipt_invalid'); END IF;
 event_:='manual:'||i.id::text;
 IF i.status='completed' AND EXISTS(SELECT 1 FROM public.membership_billing_events
 WHERE provider='manual' AND event_id=event_ AND user_id=actor)
 THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
 IF i.status<>'pending' OR EXISTS(SELECT 1 FROM public.membership_billing_events WHERE provider='manual' AND event_id=event_)
 OR EXISTS(SELECT 1 FROM public.membership_provider_subscriptions WHERE user_id=actor AND status='active')
 OR EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2 WHERE user_id=actor AND state='pending')
 OR EXISTS(SELECT 1 FROM public.membership_billing_intents WHERE user_id=actor AND provider='hitpay' AND status IN ('pending','failed'))
 THEN RETURN jsonb_build_object('ok',false,'reason','manual_receipt_reconciliation'); END IF;
 SELECT * INTO m FROM public.memberships WHERE user_id=actor AND tier=i.tier FOR UPDATE;
 IF m.id IS NOT NULL AND m.provider='hitpay' AND (m.period_end>statement_timestamp() OR m.recurring_billing_id IS NOT NULL)
 THEN RETURN jsonb_build_object('ok',false,'reason','manual_receipt_reconciliation'); END IF;
 start_:=CASE WHEN m.payment_mode='sandbox' OR m.period_end IS NULL OR m.period_end<=statement_timestamp() THEN statement_timestamp() ELSE m.period_start END;
 end_:=greatest(coalesce(CASE WHEN m.payment_mode='sandbox' THEN NULL ELSE m.period_end END,statement_timestamp()),statement_timestamp())+CASE WHEN i.cycle='yearly' THEN interval '1 year' ELSE interval '1 month' END;
 INSERT INTO public.membership_billing_events(provider,event_id,event_type,provider_ref,user_id,tier,payload)
 VALUES('manual',event_,'manual_approve',coalesce(i.provider_ref,event_),actor,i.tier,
   jsonb_build_object('authority','membership_manual_receipt_v2','source','admin','approver',p_actor,'intent_id',i.id,'amount_cents',i.amount_cents,'currency',i.currency,'cycle',i.cycle,'period_start',start_,'period_end',end_));
 INSERT INTO public.memberships(user_id,tier,status,period_start,period_end,provider,provider_ref,recurring_billing_id,payment_mode,cancel_at_period_end)
 VALUES(actor,i.tier,'active',start_,end_,'manual',coalesce(i.provider_ref,event_),NULL,NULL,false)
 ON CONFLICT(user_id,tier) DO UPDATE SET status='active',period_start=excluded.period_start,period_end=excluded.period_end,provider='manual',
 provider_ref=excluded.provider_ref,recurring_billing_id=NULL,payment_mode=NULL,cancel_at_period_end=false;
 UPDATE public.membership_billing_intents SET status='completed' WHERE id=i.id;
 RETURN jsonb_build_object('ok',true,'duplicate',false);
END $fn$;

-- ACL and legacy cutover are appended by the exact-source build script.

-- Replace expiry helper rather than allow a read RPC to free a provider lane.
CREATE OR REPLACE FUNCTION public.expire_stale_billing_intents()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT 0 $$;

-- R4: null-ended historical cancelled rows have no verified paid boundary.
-- Match TypeScript effectiveTier: deny access, preserve the row/history and
-- leave missing end dates for evidence-backed reconciliation. Do not invent
-- a period_end or rewrite historical events. Active null retains prior policy.
-- Monthly membership boosts used the same old predicate; narrow correction
-- prevents bypassing the owner-bound tier resolver. Preserve ACLs/owners.
DO $tier_preimage$
DECLARE f record;
BEGIN
 FOR f IN SELECT p.oid::regprocedure AS signature,p.prosrc,p.prosecdef,p.proowner,p.proconfig,p.provolatile
 FROM pg_proc p WHERE p.oid IN (to_regprocedure('public._internal_membership_tier(uuid)'),to_regprocedure('public.grant_monthly_membership_boosts()'))
 LOOP
   IF pg_get_userbyid(f.proowner) <> current_user THEN RAISE EXCEPTION 'membership tier/boost owner drift: %',f.signature; END IF;
   IF f.signature='public._internal_membership_tier(uuid)'::regprocedure THEN
     IF md5(f.prosrc)<>'60cb72aee16f337ede0f291d09b9d9fd' OR f.prosecdef OR f.provolatile<>'s' OR f.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog'] THEN
       RAISE EXCEPTION 'membership tier preimage drift';
     END IF;
   ELSE
     IF md5(f.prosrc)<>'6a90b4095ddbf28b80ad918d13f0f424' OR NOT f.prosecdef OR f.provolatile<>'v' OR f.proconfig IS DISTINCT FROM ARRAY['search_path=public'] THEN
       RAISE EXCEPTION 'membership boost preimage drift';
     END IF;
   END IF;
 END LOOP;
 IF to_regprocedure('public._internal_membership_tier(uuid)') IS NULL OR to_regprocedure('public.grant_monthly_membership_boosts()') IS NULL THEN
   RAISE EXCEPTION 'membership tier/boost preimage missing';
 END IF;
END $tier_preimage$;

CREATE OR REPLACE FUNCTION public._internal_membership_tier(_user_id uuid)
RETURNS public.membership_tier
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT tier FROM public.memberships
   WHERE user_id = _user_id
     AND ((status = 'active' AND (period_end IS NULL OR (isfinite(period_end) AND period_end > now())))
       OR (status = 'cancelled' AND period_end IS NOT NULL AND isfinite(period_end) AND period_end > now()))
   ORDER BY CASE tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
            period_end DESC NULLS LAST
   LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.grant_monthly_membership_boosts()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_count int := 0;
  v_row RECORD;
  v_hours int;
BEGIN
  FOR v_row IN
    -- Highest active tier per member (mirrors get_active_membership_tier's
    -- precedence), restricted to the tiers that earn a monthly boost.
    SELECT DISTINCT ON (m.user_id) m.user_id, m.tier
    FROM public.memberships m
    WHERE ((m.status = 'active' AND (m.period_end IS NULL OR (isfinite(m.period_end) AND m.period_end > now())))
       OR (m.status = 'cancelled' AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end > now()))
      AND m.tier IN ('pro', 'elite')
    ORDER BY m.user_id,
             CASE m.tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 ELSE 1 END DESC,
             m.period_end DESC NULLS LAST
  LOOP
    -- Idempotency: one membership boost per user per calendar month, so a
    -- re-run (or a manual invocation) in the same month is a no-op.
    IF EXISTS (
      SELECT 1 FROM public.xp_boosts
      WHERE user_id = v_row.user_id
        AND source = 'membership'
        AND created_at >= date_trunc('month', now())
    ) THEN
      CONTINUE;
    END IF;

    v_hours := CASE v_row.tier WHEN 'elite' THEN 168 ELSE 24 END;

    INSERT INTO public.xp_boosts (user_id, multiplier, expires_at, source)
    VALUES (v_row.user_id, 2, now() + make_interval(hours => v_hours), 'membership');

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END $$;

-- CREATE OR REPLACE preserves ACLs. Refuse any unintended named or inherited
-- execute on the internal helper instead of reopening its ownership boundary.
DO $tier_acl$
DECLARE role_name text;
BEGIN
 IF EXISTS (SELECT 1 FROM pg_proc p,LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 WHERE p.oid='public._internal_membership_tier(uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner) THEN
   RAISE EXCEPTION 'membership internal tier named EXECUTE drift';
 END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec')
 LOOP
   IF has_function_privilege(role_name,'public._internal_membership_tier(uuid)','EXECUTE') THEN
     RAISE EXCEPTION 'membership internal tier effective EXECUTE drift: %',role_name;
   END IF;
 END LOOP;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec')
 LOOP
   IF has_function_privilege(role_name,'public.grant_monthly_membership_boosts()','EXECUTE') THEN
     RAISE EXCEPTION 'membership monthly boost effective EXECUTE drift: %',role_name;
   END IF;
 END LOOP;
END $tier_acl$;

-- Preserve the original past-due sweep; also expire finite active periods at their paid boundary.
CREATE OR REPLACE FUNCTION public.process_membership_grace()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE public.memberships SET status=CASE WHEN status='past_due' THEN 'cancelled'::public.membership_status ELSE 'expired'::public.membership_status END,updated_at=statement_timestamp()
 WHERE status IN ('active','cancelled','past_due') AND period_end IS NOT NULL
 AND isfinite(period_end) AND period_end<=statement_timestamp();
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION public.process_membership_grace() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_membership_grace() TO service_role;

-- Existing staff paths must share the exact same user lock and fail closed
-- when a provider cancellation/creation is still unresolved.
CREATE FUNCTION public.membership_assert_admin_mutation_v2(p_user_id uuid,p_tier public.membership_tier)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true
 OR p_user_id IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
 IF EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2 WHERE user_id=p_user_id AND state='pending')
 OR EXISTS(SELECT 1 FROM public.membership_provider_subscriptions WHERE user_id=p_user_id AND status='active'
 AND (p_tier IS NULL OR tier=p_tier))
 OR EXISTS(SELECT 1 FROM public.membership_billing_intents WHERE user_id=p_user_id AND provider='hitpay'
 AND status IN ('pending','failed') AND (p_tier IS NULL OR tier=p_tier))
 OR EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p_user_id AND m.provider='hitpay'
 AND (p_tier IS NULL OR m.tier=p_tier)
 AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l WHERE l.user_id=m.user_id AND l.tier=m.tier
 AND l.recurring_billing_id=m.recurring_billing_id AND l.status='cancelled'))
 THEN RAISE EXCEPTION 'provider_outcome_requires_reconciliation' USING ERRCODE='P0001'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.membership_assert_admin_mutation_v2(uuid,public.membership_tier) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_revoke_membership(
  _user_id uuid, _tier membership_tier,
  _hard boolean DEFAULT false, _note text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  PERFORM public.membership_assert_admin_mutation_v2(_user_id,_tier);
  IF _hard THEN
    UPDATE public.memberships
       SET cancel_at_period_end = true,
           status = 'expired'::membership_status,
           period_end = LEAST(COALESCE(period_end, now()), now()),
           updated_at = now()
     WHERE user_id = _user_id AND tier = _tier;
  ELSE
    UPDATE public.memberships
       SET cancel_at_period_end = true,
           updated_at = now()
     WHERE user_id = _user_id AND tier = _tier;
  END IF;

  BEGIN
    INSERT INTO public.membership_billing_events (provider, event_id, event_type, user_id, payload)
    VALUES ('manual'::membership_provider, 'admin_revoke:' || gen_random_uuid()::text,
            CASE WHEN _hard THEN 'admin_revoke_hard' ELSE 'admin_revoke_soft' END,
            _user_id,
            jsonb_build_object('by', auth.uid(), 'note', _note, 'tier', _tier::text));
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_test_membership(_user_id uuid, _note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t membership_tier;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  PERFORM public.membership_assert_admin_mutation_v2(_user_id,NULL);
  FOREACH t IN ARRAY ARRAY['plus','pro','elite']::membership_tier[]
  LOOP
    PERFORM public.admin_revoke_membership(_user_id, t, true, COALESCE(_note, 'admin test reset'));
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_grant_timed_membership(
  p_user_id uuid,
  p_tier public.membership_tier,
  p_kind text,
  p_unit text,
  p_quantity integer,
  p_request_id uuid,
  p_note text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_existing public.memberships%ROWTYPE;
  v_now timestamptz := now();
  v_start timestamptz;
  v_end timestamptz;
  v_event text;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_request_id IS NULL OR p_tier::text NOT IN ('plus','pro','elite')
     OR p_kind NOT IN ('gift','trial') OR p_unit NOT IN ('days','months')
     OR p_quantity IS NULL OR p_quantity < 1
     OR (p_unit = 'days' AND p_quantity > 366)
     OR (p_unit = 'months' AND p_quantity > 12)
     OR (p_kind = 'trial' AND (p_unit <> 'days' OR p_quantity > 30))
     OR length(coalesce(p_note,'')) > 500 THEN
    RAISE EXCEPTION 'INVALID_MEMBERSHIP_GRANT_PERIOD' USING ERRCODE = '22023';
  END IF;

  PERFORM public.membership_assert_admin_mutation_v2(p_user_id,NULL);
  -- Serialize all staff grants for this account and consume an idempotency key.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'ilwir.admin_timed_grant:' || p_user_id::text,0
  ));
  v_event := 'admin_timed_grant:' || p_request_id::text;
  IF EXISTS (
    SELECT 1 FROM public.membership_billing_events e
    WHERE e.provider = 'manual'::public.membership_provider AND e.event_id = v_event
  ) THEN
    SELECT m.period_end INTO v_end FROM public.memberships m
    WHERE m.user_id = p_user_id AND m.tier = p_tier;
    RETURN v_end;
  END IF;

  -- A gift cannot cancel, replace, or coexist silently with a real (or
  -- sandbox) HitPay recurring agreement: it may still charge on its old rail.
  IF EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = p_user_id
      AND m.provider = 'hitpay'::public.membership_provider
      AND (
        m.recurring_billing_id IS NOT NULL
        OR (m.status::text IN ('active','past_due','cancelled')
          AND (m.period_end IS NULL OR m.period_end > v_now))
      )
  ) THEN
    RAISE EXCEPTION 'ACTIVE_PROVIDER_SUBSCRIPTION: cancel and verify the HitPay recurring agreement before gifting or trialling'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_existing FROM public.memberships m
  WHERE m.user_id = p_user_id AND m.tier = p_tier FOR UPDATE;

  IF p_kind = 'trial' THEN
    IF EXISTS (
      SELECT 1 FROM public.membership_billing_events e
      WHERE e.user_id = p_user_id AND e.event_type = 'admin_trial'
    ) OR (v_existing.id IS NOT NULL AND v_existing.status::text = 'active' AND v_existing.payment_mode IS DISTINCT FROM 'sandbox'
      AND (v_existing.period_end IS NULL OR v_existing.period_end > v_now)) THEN
      RAISE EXCEPTION 'TRIAL_NOT_ELIGIBLE: player already has active membership or used a staff trial'
        USING ERRCODE = 'P0001';
    END IF;
    v_start := v_now;
  ELSE
    -- Gifts extend an existing MANUAL membership rather than erase paid days.
    v_start := CASE
      WHEN v_existing.id IS NOT NULL AND v_existing.provider = 'manual'::public.membership_provider
        AND v_existing.status::text = 'active' AND v_existing.payment_mode IS DISTINCT FROM 'sandbox'
        AND v_existing.period_end > v_now
      THEN v_existing.period_end
      ELSE v_now END;
  END IF;
  v_end := v_start +
    CASE WHEN p_unit = 'days' THEN make_interval(days => p_quantity)
         ELSE make_interval(months => p_quantity) END;

  INSERT INTO public.membership_billing_events(
    provider,event_id,event_type,provider_ref,user_id,tier,payload
  ) VALUES (
    'manual'::public.membership_provider,v_event,
    CASE WHEN p_kind = 'trial' THEN 'admin_trial' ELSE 'admin_grant_duration' END,
    v_event,p_user_id,p_tier,
    jsonb_build_object('duration_unit',p_unit,'duration_count',p_quantity,
      'kind',p_kind,'granted_by',auth.uid(),'note',p_note,
      'starts_at',v_start,'expires_at',v_end,'payment_created',false)
  ) ON CONFLICT (provider,event_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RETURN v_end;
  END IF;

  INSERT INTO public.memberships(
    user_id,tier,status,period_start,period_end,provider,provider_ref,
    recurring_billing_id,payment_mode,cancel_at_period_end,updated_at
  ) VALUES (
    p_user_id,p_tier,'active'::public.membership_status,
    CASE WHEN v_existing.id IS NULL OR v_existing.payment_mode='sandbox' OR v_existing.period_end <= v_now
      THEN v_now ELSE v_existing.period_start END,
    v_end,'manual'::public.membership_provider,v_event,
    NULL,NULL,false,v_now
  )
  ON CONFLICT(user_id,tier) DO UPDATE SET
    status = 'active'::public.membership_status,
    period_end = EXCLUDED.period_end,
    period_start = EXCLUDED.period_start,
    provider = 'manual'::public.membership_provider,
    provider_ref = EXCLUDED.provider_ref,
    recurring_billing_id = NULL,
    payment_mode = NULL,
    cancel_at_period_end = false,
    updated_at = v_now;

  RETURN v_end;
END
$function$;

CREATE OR REPLACE FUNCTION public.my_billing_history(_limit integer DEFAULT 50)
RETURNS TABLE(id uuid,source text,tier text,cycle text,amount_cents integer,currency text,status text,provider text,reference text,occurred_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT i.id,'intent'::text,i.tier::text,i.cycle,i.amount_cents,i.currency,i.status,i.provider::text,i.provider_ref,i.created_at
 FROM public.membership_billing_intents i WHERE i.user_id=auth.uid()
 ORDER BY i.created_at DESC LIMIT least(greatest(coalesce(_limit,50),1),100);
$fn$;

-- Revoke all installed legacy overloads, not only the migration author's
-- expected signatures. Catalog owner/effective privileges must be attested.
DO $acl$
DECLARE f record; role_name text;
BEGIN
 FOR f IN SELECT p.oid,p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('apply_membership_event','claim_membership_checkout_slot',
 'resolve_provider_creation','mark_intent_provider_absent','retire_membership_provider_subscription',
 'cancel_membership_autorenew','membership_cancel_snapshot_v1','membership_finalize_cancel_v1',
 'admin_grant_membership','expire_stale_billing_intents')
 LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role',f.signature);
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
     EXECUTE format('REVOKE ALL ON FUNCTION %s FROM sandbox_exec',f.signature);
   END IF;
   FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec')
   LOOP
     IF has_function_privilege(role_name,f.oid,'EXECUTE') THEN RAISE EXCEPTION 'legacy effective EXECUTE remains: % %',role_name,f.signature; END IF;
   END LOOP;
 END LOOP;
END $acl$;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.memberships,public.membership_billing_intents,
 public.membership_provider_subscriptions,public.membership_billing_events FROM PUBLIC,anon,authenticated;

-- The target catalog has direct INSERT grants for sandbox_exec on all four
-- billing tables, and the role bypasses RLS. Match the existing ACL postcheck
-- by retiring those direct writer grants in the reviewed cutover.
DO $sandbox_acl$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
   REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER
    ON public.memberships,public.membership_billing_intents,
       public.membership_provider_subscriptions,public.membership_billing_events FROM sandbox_exec;
 END IF;
END $sandbox_acl$;

REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot_v2(uuid,public.membership_tier,text,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot_v2(uuid,public.membership_tier,text,integer,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.resolve_membership_checkout_slot_v2(uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_membership_checkout_slot_v2(uuid,uuid,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text) TO service_role;
REVOKE ALL ON FUNCTION public.membership_paid_return_v2(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_paid_return_v2(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.membership_begin_cancel_v2(uuid,public.membership_tier,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_begin_cancel_v2(uuid,public.membership_tier,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.membership_finalize_cancel_v2(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_finalize_cancel_v2(uuid,uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.approve_historical_membership_receipt_v2(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.approve_historical_membership_receipt_v2(uuid,uuid) TO service_role;

-- Never expose payment writers or sensitive operation rows through alternate roles.
DO $acl$
DECLARE f record; role_name text; t text; perm text;
BEGIN
 FOR f IN SELECT p.oid,p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('claim_membership_checkout_slot_v2','resolve_membership_checkout_slot_v2',
 'apply_membership_charge_v2','membership_paid_return_v2','membership_begin_cancel_v2','membership_finalize_cancel_v2',
 'approve_historical_membership_receipt_v2','membership_assert_admin_mutation_v2')
 LOOP
   FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec')
   LOOP
     IF has_function_privilege(role_name,f.oid,'EXECUTE') THEN RAISE EXCEPTION 'unexpected effective EXECUTE: % %',role_name,f.signature; END IF;
   END LOOP;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['memberships','membership_billing_intents','membership_provider_subscriptions','membership_billing_events','membership_charge_receipts_v2','membership_cancel_operations_v2']
 LOOP
   FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec')
   LOOP
     FOREACH perm IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']
     LOOP
       IF has_table_privilege(role_name,'public.'||t,perm) THEN RAISE EXCEPTION 'unexpected effective DML: % % %',role_name,t,perm; END IF;
     END LOOP;
     IF has_any_column_privilege(role_name,'public.'||t,'INSERT,UPDATE,REFERENCES') THEN RAISE EXCEPTION 'unexpected column write privilege: % %',role_name,t; END IF;
   END LOOP;
 END LOOP;
END $acl$;

-- R136 review-only successor to R34: run inside the same transaction, before
-- the final COMMIT, after R34 has installed its receipt authority. Never
-- apply this fragment directly to production or enable a payment domain.
-- Sandbox and unknown HitPay modes are not real paid access. Manual grants
-- retain the existing non-Sandbox policy; explicitly Sandbox manual rows never qualify.
-- Do not derive entitlement from the ambient provider configuration.
-- Abort if this is not the exact R34 post-DDL preimage. CRLF normalization
-- accommodates source checkout line endings without weakening body identity.
DO $pre$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid AS oid, p.oid::regprocedure AS signature,md5(replace(p.prosrc,chr(13)||chr(10),chr(10))) AS digest
  FROM pg_proc p WHERE p.oid IN (
  to_regprocedure('public._internal_membership_tier(uuid)'),
  to_regprocedure('public.grant_monthly_membership_boosts()'),
  to_regprocedure('public.membership_paid_return_v2(uuid,uuid)'))
 LOOP
  IF f.digest IS DISTINCT FROM (CASE f.oid
   WHEN to_regprocedure('public._internal_membership_tier(uuid)') THEN 'f558645358cf20e352a291611e00bcc2'
   WHEN to_regprocedure('public.grant_monthly_membership_boosts()') THEN '111829fe17c7164afd033eeeb68581f9'
   WHEN to_regprocedure('public.membership_paid_return_v2(uuid,uuid)') THEN 'f202eef3bf03981aaef4d1af2ee8c0a6'
   ELSE NULL END)
  THEN RAISE EXCEPTION 'R136_PREIMAGE_DRIFT: %',f.signature; END IF;
 END LOOP;
 IF to_regprocedure('public._internal_membership_tier(uuid)') IS NULL
 OR to_regprocedure('public.grant_monthly_membership_boosts()') IS NULL
 OR to_regprocedure('public.membership_paid_return_v2(uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'R136_PREIMAGE_MISSING'; END IF;
END $pre$;


CREATE FUNCTION public._membership_real_payment_v1(m public.memberships)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT CASE
  WHEN m.provider='manual' THEN (m.payment_mode IS NULL OR m.payment_mode='live')
  WHEN m.provider='hitpay' AND m.payment_mode='live' THEN EXISTS(
    SELECT 1 FROM public.membership_billing_intents i
    JOIN public.membership_charge_receipts_v2 r ON r.intent_id=i.id AND r.phase='initial'
    JOIN public.membership_billing_events e ON e.provider='hitpay' AND e.event_id=r.event_id
    WHERE i.user_id=m.user_id AND i.tier=m.tier AND i.provider='hitpay'
      AND i.status='completed' AND i.payment_mode='live'
      AND i.recurring_billing_id=m.recurring_billing_id AND i.provider_ref=m.recurring_billing_id
      AND r.user_id=i.user_id AND r.tier=i.tier AND r.payment_mode='live'
      AND r.subscription_id=i.recurring_billing_id AND r.paid_at IS NOT NULL
      AND r.amount_cents=i.amount_cents AND r.currency=upper(i.currency)
      AND e.user_id=i.user_id AND e.tier=i.tier AND e.provider_ref=r.subscription_id
      AND e.event_type='succeeded' AND e.payload->>'authority'='membership_charge_v2'
      AND e.payload->>'charge_id'=r.charge_id::text AND e.payload->>'intent_id'=i.id::text
      AND e.payload->>'payment_mode'='live' AND e.payload->>'subscription_id'=r.subscription_id
      AND e.payload->>'phase'='initial' AND e.payload->>'amount_cents'=r.amount_cents::text
      AND e.payload->>'currency'=r.currency
  )
  ELSE false
 END
$fn$;
REVOKE ALL ON FUNCTION public._membership_real_payment_v1(public.memberships) FROM PUBLIC,anon,authenticated,service_role;
DO $acl$ DECLARE role_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='sandbox_exec') THEN
  REVOKE ALL ON FUNCTION public._membership_real_payment_v1(public.memberships) FROM sandbox_exec;
 END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public._membership_real_payment_v1(public.memberships)','EXECUTE')
  THEN RAISE EXCEPTION 'R136_ENTITLEMENT_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
 IF EXISTS (SELECT 1 FROM pg_proc p,LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  WHERE p.oid='public._membership_real_payment_v1(public.memberships)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner)
 THEN RAISE EXCEPTION 'R136_ENTITLEMENT_NAMED_ACL_DRIFT'; END IF;
END $acl$;

CREATE OR REPLACE FUNCTION public._internal_membership_tier(_user_id uuid)
RETURNS public.membership_tier LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT m.tier FROM public.memberships m
 WHERE m.user_id=_user_id AND public._membership_real_payment_v1(m)
 AND ((m.status='active' AND (m.period_end IS NULL OR (isfinite(m.period_end) AND m.period_end>now())))
 OR (m.status='cancelled' AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end>now()))
 -- Paid HitPay always requires a finite entitlement boundary.
 AND (m.provider<>'hitpay' OR (m.period_end IS NOT NULL AND isfinite(m.period_end)))
 ORDER BY CASE m.tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
 m.period_end DESC NULLS LAST LIMIT 1
$fn$;

-- Use the same canonical resolver for monthly benefit eligibility.
-- Do not independently select a Sandbox or stale higher tier.
CREATE OR REPLACE FUNCTION public.grant_monthly_membership_boosts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_count int:=0; v_user uuid; v_tier public.membership_tier;
BEGIN
 FOR v_user IN SELECT DISTINCT user_id FROM public.memberships WHERE tier IN ('pro','elite') ORDER BY user_id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.membership_monthly_boost:'||v_user::text,0));
  v_tier:=public._internal_membership_tier(v_user);
  IF v_tier IS NULL OR v_tier NOT IN ('pro','elite') THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.xp_boosts WHERE user_id=v_user AND source='membership'
   AND created_at>=date_trunc('month',now())) THEN CONTINUE; END IF;
  INSERT INTO public.xp_boosts(user_id,multiplier,expires_at,source)
  VALUES(v_user,2,now()+make_interval(hours=>CASE WHEN v_tier='elite' THEN 168 ELSE 24 END),'membership');
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END $fn$;
-- CREATE OR REPLACE preserves R34 ownership and ACLs. Keep them intact.
DO $post$ DECLARE role_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc WHERE oid IN ('public._membership_real_payment_v1(public.memberships)'::regprocedure,
  'public._internal_membership_tier(uuid)'::regprocedure,'public.grant_monthly_membership_boosts()'::regprocedure)
  AND pg_get_userbyid(proowner)<>current_user)
 THEN RAISE EXCEPTION 'R136_ENTITLEMENT_OWNER_DRIFT'; END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public._internal_membership_tier(uuid)','EXECUTE')
   OR (role_name<>'service_role' AND has_function_privilege(role_name,'public.grant_monthly_membership_boosts()','EXECUTE'))
  THEN RAISE EXCEPTION 'R136_SELECTOR_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
END $post$;


CREATE OR REPLACE FUNCTION public.membership_paid_return_v2(p_user_id uuid,p_intent_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT coalesce((SELECT jsonb_build_object('ok',true,'tier',i.tier,'payment_mode',i.payment_mode)
 FROM public.membership_billing_intents i
 JOIN public.membership_charge_receipts_v2 r ON r.intent_id=i.id AND r.phase='initial'
 JOIN public.membership_billing_events e ON e.provider='hitpay' AND e.event_id=r.event_id
 JOIN public.memberships m ON m.user_id=i.user_id AND m.tier=i.tier
 WHERE auth.role()='service_role' AND i.id=p_intent_id AND i.user_id=p_user_id AND i.provider='hitpay' AND i.status='completed'
 AND r.user_id=i.user_id AND r.tier=i.tier AND r.payment_mode=i.payment_mode AND r.subscription_id=i.recurring_billing_id
 AND r.amount_cents=i.amount_cents AND r.currency=upper(i.currency) AND r.paid_at IS NOT NULL
 AND e.user_id=i.user_id AND e.tier=i.tier AND e.provider_ref=r.subscription_id
 AND e.event_type='succeeded' AND e.payload->>'authority'='membership_charge_v2'
 AND e.payload->>'charge_id'=r.charge_id::text AND e.payload->>'intent_id'=i.id::text
 AND e.payload->>'payment_mode'=i.payment_mode AND e.payload->>'subscription_id'=r.subscription_id
 AND e.payload->>'phase'='initial' AND e.payload->>'amount_cents'=r.amount_cents::text
 AND e.payload->>'currency'=r.currency AND i.provider_ref=r.subscription_id
 AND m.provider='hitpay' AND m.recurring_billing_id=r.subscription_id AND m.payment_mode=r.payment_mode
 AND m.status IN ('active','cancelled') AND isfinite(m.period_end) AND m.period_end>now() AND (i.payment_mode='sandbox' OR (i.payment_mode='live' AND public._membership_real_payment_v1(m)))),
 jsonb_build_object('ok',false,'tier',null,'reason','payment_confirmation_pending'));
$fn$;

DO $return_acl$ DECLARE role_name text; BEGIN
 IF (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.membership_paid_return_v2(uuid,uuid)'::regprocedure)<>current_user
 THEN RAISE EXCEPTION 'R136_RETURN_OWNER_DRIFT'; END IF;
 IF NOT has_function_privilege('service_role','public.membership_paid_return_v2(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'R136_RETURN_SERVICE_ACL_DRIFT'; END IF;
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') LOOP
  IF has_function_privilege(role_name,'public.membership_paid_return_v2(uuid,uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'R136_RETURN_ACL_DRIFT: %',role_name; END IF;
 END LOOP;
END $return_acl$;

DO $r136_post$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT p.id FROM public.profiles p WHERE p.display_tier IN ('plus','pro','elite')
           OR EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p.id)
           ORDER BY p.id
 LOOP
  PERFORM public.sync_profile_display_tier(u);
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.profiles p WHERE p.display_tier IS DISTINCT FROM COALESCE(public._internal_membership_tier(p.id)::text,'free')
   AND (p.display_tier IN ('plus','pro','elite') OR EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p.id)))
 THEN RAISE EXCEPTION 'R136_CACHED_TIER_MISMATCH'; END IF;
 IF public.admin_payment_readiness_v2()->'accepting_domains' IS DISTINCT FROM '["store"]'::jsonb
 OR public.admin_payment_readiness_v2()->>'mode' IS DISTINCT FROM 'sandbox'
 THEN RAISE EXCEPTION 'R136_PAYMENT_FENCE_CHANGED'; END IF;
 IF EXISTS(SELECT 1 FROM public.membership_charge_receipts_v2) OR EXISTS(SELECT 1 FROM public.membership_cancel_operations_v2)
 THEN RAISE EXCEPTION 'R136_UNEXPECTED_BACKFILL'; END IF;
END $r136_post$;
COMMIT;
