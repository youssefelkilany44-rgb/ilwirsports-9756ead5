CREATE OR REPLACE FUNCTION public.resolve_membership_checkout_slot_v2(

 p_user_id uuid,p_intent_id uuid,p_token text,p_mode text,p_subscription_id text,p_checkout_url text)

RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$

DECLARE i public.membership_billing_intents%ROWTYPE; s public.membership_provider_subscriptions%ROWTYPE; prior public.membership_provider_subscriptions%ROWTYPE;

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

 OR i.provider_ref IS NOT NULL OR s.id IS NOT NULL

 THEN RETURN jsonb_build_object('ok',false,'reason','ledger_conflict'); END IF;

 SELECT * INTO prior FROM public.membership_provider_subscriptions

   WHERE user_id=p_user_id AND status='active' FOR UPDATE;

 IF FOUND THEN

   IF prior.tier IS DISTINCT FROM i.tier THEN

     RETURN jsonb_build_object('ok',false,'reason','switch_required','sibling_tier',prior.tier,

       'sibling_recurring_id',prior.recurring_billing_id);

   END IF;

   UPDATE public.membership_provider_subscriptions

     SET status='superseded', superseded_at=statement_timestamp(), superseded_by=p_subscription_id,

         notes=coalesce(nullif(notes,'')||E'\n','')||'superseded on re-checkout '||statement_timestamp()::text

     WHERE id=prior.id;

 END IF;

 INSERT INTO public.membership_provider_subscriptions(user_id,tier,recurring_billing_id,intent_id,status)

 VALUES(i.user_id,i.tier,p_subscription_id,i.id,'active');

 UPDATE public.membership_billing_intents SET provider_creation_state='ready',recurring_billing_id=p_subscription_id,

 provider_ref=p_subscription_id,checkout_url=p_checkout_url WHERE id=i.id;

 RETURN jsonb_build_object('ok',true,'state','ready','intent_id',i.id);

END $fn$;