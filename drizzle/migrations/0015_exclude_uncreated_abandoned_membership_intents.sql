CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot_v2(p_user_id uuid, p_tier membership_tier, p_cycle text, p_amount_cents integer, p_currency text, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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

 SELECT count(*) INTO n
 FROM public.membership_provider_subscriptions sub
 LEFT JOIN public.membership_billing_intents bi ON bi.id = sub.intent_id
 WHERE sub.user_id = p_user_id
   AND sub.status = 'active'
   AND (bi.payment_mode = p_mode OR (p_mode = 'live' AND bi.id IS NULL));
 IF n > 1 THEN RETURN jsonb_build_object('ok',false,'reason','ambiguous_subscription'); END IF;
 IF n = 1 THEN
   SELECT sub.* INTO s
   FROM public.membership_provider_subscriptions sub
   LEFT JOIN public.membership_billing_intents bi ON bi.id = sub.intent_id
   WHERE sub.user_id = p_user_id
     AND sub.status = 'active'
     AND (bi.payment_mode = p_mode OR (p_mode = 'live' AND bi.id IS NULL))
   FOR UPDATE OF sub;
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

 IF p_mode='live' THEN
   IF EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p_user_id AND m.provider='hitpay'
     AND (m.payment_mode='live' OR m.payment_mode IS NULL)
     AND m.recurring_billing_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l
       WHERE l.user_id=m.user_id AND l.tier=m.tier AND l.recurring_billing_id=m.recurring_billing_id AND l.status='cancelled'))
   THEN RETURN jsonb_build_object('ok',false,'reason','historical_subscription_reconciliation'); END IF;
   IF EXISTS(SELECT 1 FROM public.membership_billing_intents x WHERE x.user_id=p_user_id AND x.provider='hitpay'
   AND (x.payment_mode='live' OR x.payment_mode IS NULL)
   AND x.status IN ('abandoned','cancelled','completed')
   AND NOT (x.status='abandoned' AND x.provider_ref IS NULL AND x.checkout_url IS NULL)
   AND ((x.status='completed' OR x.provider_creation_state IS NOT NULL OR x.provider_ref IS NOT NULL OR x.recurring_billing_id IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l WHERE l.intent_id=x.id
   AND l.user_id=x.user_id AND l.recurring_billing_id=x.recurring_billing_id AND l.status='cancelled')))
   THEN RETURN jsonb_build_object('ok',false,'reason','historical_intent_reconciliation'); END IF;
 END IF;

 UPDATE public.membership_billing_intents
   SET status='abandoned', updated_at=statement_timestamp()
   WHERE user_id=p_user_id AND provider='hitpay' AND payment_mode=p_mode
     AND (
       (status='failed' AND provider_outcome_proven_absent IS TRUE AND provider_ref IS NULL)
       OR (status='pending' AND provider_creation_state='in_progress' AND provider_ref IS NULL AND checkout_url IS NULL
           AND provider_creation_started_at<=statement_timestamp()-interval '2 minutes')
     );

 SELECT count(*) INTO n FROM public.membership_billing_intents x
   WHERE x.user_id=p_user_id AND x.provider='hitpay' AND x.payment_mode=p_mode
     AND x.status IN ('pending','failed');
 IF n>1 THEN RETURN jsonb_build_object('ok',false,'reason','ambiguous_pending_intents'); END IF;
 IF n=1 THEN
   SELECT * INTO i FROM public.membership_billing_intents x
     WHERE x.user_id=p_user_id AND x.provider='hitpay' AND x.payment_mode=p_mode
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
END $function$;