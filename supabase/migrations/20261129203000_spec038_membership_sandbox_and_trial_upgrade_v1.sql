-- R138: authorize test/admin actors in Sandbox membership checkout and allow manual 7-day trial -> paid HitPay upgrade.
-- Preserves R136 Live entitlement isolation (_membership_real_payment_v1 unchanged).
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE OR REPLACE FUNCTION public._membership_sandbox_actor_allowed_v1(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
  SELECT EXISTS(
    SELECT 1 FROM public.account_classifications a
    WHERE a.user_id = _user_id AND a.account_kind::text = 'test'
  )
  OR public.has_role(_user_id, 'admin')
  OR public.has_role(_user_id, 'super_admin')
$fn$;

REVOKE ALL ON FUNCTION public._membership_sandbox_actor_allowed_v1(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot_v2(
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
 IF p_mode='sandbox' AND NOT public._membership_sandbox_actor_allowed_v1(p_user_id)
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

CREATE OR REPLACE FUNCTION public.resolve_membership_checkout_slot_v2(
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
 IF p_mode='sandbox' AND NOT public._membership_sandbox_actor_allowed_v1(p_user_id)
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

CREATE OR REPLACE FUNCTION public.apply_membership_charge_v2(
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
 IF p_mode='sandbox' AND NOT public._membership_sandbox_actor_allowed_v1(actor)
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
 IF p_mode='sandbox' AND m.id IS NOT NULL AND m.payment_mode IS DISTINCT FROM 'sandbox' AND NOT (m.provider='manual' AND m.provider_ref='trial')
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
       OR (m.provider<>'hitpay' AND NOT (m.provider='manual' AND m.provider_ref='trial') AND m.period_end>statement_timestamp())))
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

COMMIT;
