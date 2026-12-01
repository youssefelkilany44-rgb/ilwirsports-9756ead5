-- Spec 038 R162:
-- 1. Cross-mode isolation in claim_membership_checkout_slot_v2 & resolve_membership_checkout_slot_v2
--    so sandbox test history/active test rows never lock out live membership checkouts.
-- 2. Allow definite-4xx / stale-in-progress intent retirement in BOTH sandbox and live.
-- 3. Fix grant_membership_days so 7-day trials overwrite stale/sandbox hitpay rows cleanly
--    without clobbering active live HitPay subscriptions.
-- 4. Add release_store_payment_attempt_on_4xx_v1 for deterministic Store HitPay 4xx recovery.
-- 5. Add BEFORE UPDATE ON public.orders trigger to guarantee paid_at is stamped on settled orders.
-- 6. Ensure refund_requests, memberships, membership_billing_intents, profiles are in supabase_realtime.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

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

 -- Scope active provider subscription ledger checks strictly by payment_mode so sandbox test
 -- subscriptions never lock out live checkouts (and live never leaks into sandbox).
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

 -- Live mode preserves strict LIVE-only historical reconciliation guards; sandbox rows are isolated.
 IF p_mode='live' THEN
   IF EXISTS(SELECT 1 FROM public.memberships m WHERE m.user_id=p_user_id AND m.provider='hitpay'
     AND (m.payment_mode='live' OR m.payment_mode IS NULL)
     AND m.recurring_billing_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l
       WHERE l.user_id=m.user_id AND l.tier=m.tier AND l.recurring_billing_id=m.recurring_billing_id AND l.status='cancelled'))
   THEN RETURN jsonb_build_object('ok',false,'reason','historical_subscription_reconciliation'); END IF;
   IF EXISTS(SELECT 1 FROM public.membership_billing_intents x WHERE x.user_id=p_user_id AND x.provider='hitpay'
   AND (x.payment_mode='live' OR x.payment_mode IS NULL)
   AND x.status IN ('abandoned','cancelled','completed') AND
   ((x.status='completed' OR x.provider_creation_state IS NOT NULL OR x.provider_ref IS NOT NULL OR x.recurring_billing_id IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM public.membership_provider_subscriptions l WHERE l.intent_id=x.id
   AND l.user_id=x.user_id AND l.recurring_billing_id=x.recurring_billing_id AND l.status='cancelled')))
   THEN RETURN jsonb_build_object('ok',false,'reason','historical_intent_reconciliation'); END IF;
 END IF;

 -- Retire proven-absent failed intents (definite 4xx) and stale in_progress intents (>2 min,
 -- no provider_ref/checkout_url) in BOTH sandbox and live for the active payment_mode.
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
END $fn$;

REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot_v2(uuid, public.membership_tier, text, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot_v2(uuid, public.membership_tier, text, integer, text, text) TO service_role;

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
 OR i.provider_ref IS NOT NULL OR s.id IS NOT NULL OR EXISTS(
    SELECT 1 FROM public.membership_provider_subscriptions l
    LEFT JOIN public.membership_billing_intents li ON li.id = l.intent_id
    WHERE l.user_id=p_user_id AND l.status='active'
      AND (li.payment_mode = p_mode OR (p_mode = 'live' AND li.id IS NULL))
 )
 THEN RETURN jsonb_build_object('ok',false,'reason','ledger_conflict'); END IF;
 INSERT INTO public.membership_provider_subscriptions(user_id,tier,recurring_billing_id,intent_id,status)
 VALUES(i.user_id,i.tier,p_subscription_id,i.id,'active');
 UPDATE public.membership_billing_intents SET provider_creation_state='ready',recurring_billing_id=p_subscription_id,
 provider_ref=p_subscription_id,checkout_url=p_checkout_url WHERE id=i.id;
 RETURN jsonb_build_object('ok',true,'state','ready','intent_id',i.id);
END $fn$;

REVOKE ALL ON FUNCTION public.resolve_membership_checkout_slot_v2(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_membership_checkout_slot_v2(uuid, uuid, text, text, text, text) TO service_role;

-- 3. Fix grant_membership_days so manual/trial grants overwrite stale or sandbox hitpay rows
--    while never overwriting an active live HitPay subscription.
CREATE OR REPLACE FUNCTION public.grant_membership_days(
  _user uuid, _tier public.membership_tier, _days integer, _ref text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.memberships (user_id, tier, status, period_start, period_end, provider, provider_ref, payment_mode)
  VALUES (_user, _tier, 'active', now(), now() + (_days || ' days')::interval, 'manual', _ref, NULL)
  ON CONFLICT (user_id, tier) DO UPDATE SET
    status = 'active',
    period_start = CASE
      WHEN public.memberships.period_end IS NULL OR public.memberships.period_end <= now() THEN now()
      ELSE public.memberships.period_start
    END,
    period_end = GREATEST(COALESCE(public.memberships.period_end, now()), now()) + (_days || ' days')::interval,
    provider = CASE
      WHEN public.memberships.provider = 'hitpay'
        AND public.memberships.payment_mode = 'live'
        AND public.memberships.status = 'active'
        AND public.memberships.period_end > now()
      THEN public.memberships.provider
      ELSE 'manual'
    END,
    provider_ref = CASE
      WHEN public.memberships.provider = 'hitpay'
        AND public.memberships.payment_mode = 'live'
        AND public.memberships.status = 'active'
        AND public.memberships.period_end > now()
      THEN public.memberships.provider_ref
      ELSE _ref
    END,
    payment_mode = CASE
      WHEN public.memberships.provider = 'hitpay'
        AND public.memberships.payment_mode = 'live'
        AND public.memberships.status = 'active'
        AND public.memberships.period_end > now()
      THEN public.memberships.payment_mode
      ELSE NULL
    END,
    updated_at = now();

  BEGIN
    PERFORM public.sync_profile_display_tier(_user);
  EXCEPTION WHEN undefined_function THEN
    NULL;
  END;
END; $$;

REVOKE ALL ON FUNCTION public.grant_membership_days(uuid, public.membership_tier, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_membership_days(uuid, public.membership_tier, integer, text) TO service_role;

-- 4. Store payment attempt release on deterministic HitPay 4xx (only while state='creating' and no provider_ref/payment_id).
CREATE OR REPLACE FUNCTION public.release_store_payment_attempt_on_4xx_v1(
  _order_id uuid, _mode text, _attempt_token uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'SERVER_ONLY'; END IF;
  IF _order_id IS NULL OR _mode IS NULL OR _mode NOT IN ('sandbox', 'live') OR _attempt_token IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM public.store_payment_attempts
  WHERE order_id = _order_id
    AND mode = _mode
    AND attempt_token = _attempt_token
    AND state = 'creating'
    AND provider_ref IS NULL
    AND payment_id IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.release_store_payment_attempt_on_4xx_v1(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_store_payment_attempt_on_4xx_v1(uuid, text, uuid) TO service_role;

-- 5. Guarantee orders.paid_at is always stamped when an order enters a settled status.
CREATE OR REPLACE FUNCTION public.stamp_orders_paid_at_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('paid', 'packed', 'shipped', 'delivered') AND NEW.paid_at IS NULL THEN
    NEW.paid_at := COALESCE(OLD.paid_at, now());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orders_stamp_paid_at ON public.orders;
CREATE TRIGGER trg_orders_stamp_paid_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.stamp_orders_paid_at_v1();

-- 6. Ensure admin realtime tables are published in supabase_realtime (idempotent).
DO $rt$
DECLARE tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['refund_requests', 'memberships', 'membership_billing_intents', 'profiles'] LOOP
      IF to_regclass('public.' || tbl) IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
         ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END $rt$;

COMMIT;
