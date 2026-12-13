-- R191 follow-up: the admin KPI strip must count what the fence actually checks.
--
-- Background. The strip carried a tile labelled "Unreconciled", fed by
-- admin_membership_kpis().unreconciled_members. That number counted membership
-- ROWS that were active and fitted none of live / sandbox / manual / gift. The
-- fence that refuses a staff grant, public.membership_assert_admin_mutation_v2,
-- asks a different question: whether the ACCOUNT has a provider outcome a human
-- still has to resolve. An account with three expired HitPay rows and no active
-- row at all scored 0 on the tile and was still refused with
-- provider_outcome_requires_reconciliation. A tile that reads zero while the
-- fence refuses is a lie on a screen a human trusts.
--
-- This migration adds the honest number and leaves every other field of the
-- function byte-for-byte as it was. The legacy unreconciled_* fields stay in the
-- payload so nothing that reads them breaks, but the panel no longer displays
-- them and reconciliation_basis says plainly what they are not.
--
-- The population counted is exactly the disjunction in
-- membership_assert_admin_mutation_v2, unioned across tiers and counted once per
-- account: a pending provider cancel operation, an active provider
-- subscription, a pending or failed HitPay intent, or a HitPay membership row
-- with no matching cancelled provider subscription.
--
-- Cost: four set-returning reads unioned, then a count over distinct user ids.
-- Three of the four are small side tables. The only correlated part is the
-- NOT EXISTS against membership_provider_subscriptions for HitPay membership
-- rows, which is an index lookup on (user_id, tier). memberships itself is
-- dozens of rows today. This is a cheap query at any realistic size, but it is
-- read at every panel load, so the publish lane should confirm with EXPLAIN
-- rather than take this note's word for it.

CREATE OR REPLACE FUNCTION public.admin_membership_kpis()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $function$
DECLARE
  v_live_plus int; v_live_pro int; v_live_elite int;
  v_sandbox_plus int; v_sandbox_pro int; v_sandbox_elite int;
  v_gift_plus int; v_gift_pro int; v_gift_elite int;
  v_manual_plus int; v_manual_pro int; v_manual_elite int;
  v_unrec_plus int; v_unrec_pro int; v_unrec_elite int;
  v_blocked int;
  v_live_cents bigint;
  v_live_ccy text;
  v_ccy_count int;
  v_live_receipts int;
BEGIN
  IF public.has_role(auth.uid(), 'admin'::app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  WITH active AS (
    SELECT m.tier,
           m.provider,
           m.payment_mode,
           public._membership_grant_active_v1(m) AS is_gift,
           public._membership_real_payment_v1(m) AS is_real_payment
      FROM public.memberships m
     WHERE m.status = 'active'
       AND (m.period_end IS NULL OR m.period_end > now())
  )
  SELECT
    count(*) FILTER (WHERE tier='plus'  AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='pro'   AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='elite' AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='plus'  AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='pro'   AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='elite' AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='plus'  AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='pro'   AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='elite' AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='plus'  AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='pro'   AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='elite' AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='plus'  AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox'))),
    count(*) FILTER (WHERE tier='pro'   AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox'))),
    count(*) FILTER (WHERE tier='elite' AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox')))
  INTO v_live_plus, v_live_pro, v_live_elite,
       v_sandbox_plus, v_sandbox_pro, v_sandbox_elite,
       v_gift_plus, v_gift_pro, v_gift_elite,
       v_manual_plus, v_manual_pro, v_manual_elite,
       v_unrec_plus, v_unrec_pro, v_unrec_elite
  FROM active;

  -- The accounts a staff grant or gift would be refused for right now. Same
  -- four conditions as membership_assert_admin_mutation_v2, unioned across
  -- tiers and counted once per account, because that is the question an admin
  -- asks when the form says no: who do I have to unpick, and how many are there.
  SELECT count(*)::int INTO v_blocked
    FROM (
      SELECT DISTINCT u.uid
        FROM (
          SELECT c.user_id AS uid
            FROM public.membership_cancel_operations_v2 c
           WHERE c.state = 'pending'
          UNION
          SELECT s.user_id
            FROM public.membership_provider_subscriptions s
           WHERE s.status = 'active'
          UNION
          SELECT i.user_id
            FROM public.membership_billing_intents i
           WHERE i.provider = 'hitpay'::membership_provider
             AND i.status IN ('pending','failed')
          UNION
          SELECT m.user_id
            FROM public.memberships m
           WHERE m.provider = 'hitpay'::membership_provider
             AND NOT EXISTS (
                   SELECT 1
                     FROM public.membership_provider_subscriptions l
                    WHERE l.user_id = m.user_id
                      AND l.tier = m.tier
                      AND l.recurring_billing_id = m.recurring_billing_id
                      AND l.status = 'cancelled')
        ) u
       WHERE u.uid IS NOT NULL
    ) d;

  -- Live revenue is money received: the sum of live charge receipts whose
  -- evidence event still agrees with the receipt on user, tier, subscription,
  -- charge id, amount, currency and mode. That is the same evidence chain
  -- _membership_real_payment_v1 uses, so a receipt can never be counted here
  -- unless it would also have entitled the member. No list price, no row count
  -- and no projection goes into this number. Mixed currencies return null
  -- rather than adding ringgit to dollars.
  SELECT count(DISTINCT r.currency),
         CASE WHEN count(DISTINCT r.currency) = 1 THEN min(r.currency) END,
         CASE WHEN count(DISTINCT r.currency) = 1 THEN sum(r.amount_cents) END,
         count(*)::int
    INTO v_ccy_count, v_live_ccy, v_live_cents, v_live_receipts
    FROM public.membership_charge_receipts_v2 r
    JOIN public.membership_billing_events e
      ON e.provider = 'hitpay'::membership_provider
     AND e.event_id = r.event_id
   WHERE r.payment_mode = 'live'
     AND r.paid_at IS NOT NULL
     AND e.user_id = r.user_id
     AND e.tier = r.tier
     AND e.provider_ref = r.subscription_id
     AND e.event_type = 'succeeded'
     AND e.payload->>'authority' = 'membership_charge_v2'
     AND e.payload->>'charge_id' = r.charge_id::text
     AND e.payload->>'payment_mode' = 'live'
     AND e.payload->>'subscription_id' = r.subscription_id
     AND e.payload->>'amount_cents' = r.amount_cents::text
     AND e.payload->>'currency' = r.currency;

  IF v_ccy_count > 1 THEN
    v_live_cents := NULL;
    v_live_ccy := NULL;
  ELSE
    v_live_ccy := COALESCE(v_live_ccy, 'MYR');
    v_live_cents := COALESCE(v_live_cents, 0);
  END IF;

  RETURN jsonb_build_object(
    -- live revenue (money that exists)
    'live_revenue_cents', v_live_cents,
    'live_revenue_currency', v_live_ccy,
    'live_revenue_basis', 'sum of reconciled live charge receipts (money received, not a projection)',
    'live_revenue_receipts', COALESCE(v_live_receipts, 0),
    'live_members', v_live_plus + v_live_pro + v_live_elite,
    'live_plus', v_live_plus, 'live_pro', v_live_pro, 'live_elite', v_live_elite,
    -- sandbox (test/demo, never revenue)
    'sandbox_members', v_sandbox_plus + v_sandbox_pro + v_sandbox_elite,
    'sandbox_plus', v_sandbox_plus, 'sandbox_pro', v_sandbox_pro, 'sandbox_elite', v_sandbox_elite,
    -- grants (manual and gifted, no HitPay payment)
    'grant_members', v_gift_plus + v_gift_pro + v_gift_elite + v_manual_plus + v_manual_pro + v_manual_elite,
    'gift_active_total', v_gift_plus + v_gift_pro + v_gift_elite,
    'gift_plus', v_gift_plus, 'gift_pro', v_gift_pro, 'gift_elite', v_gift_elite,
    'manual_total', v_manual_plus + v_manual_pro + v_manual_elite,
    'manual_plus', v_manual_plus, 'manual_pro', v_manual_pro, 'manual_elite', v_manual_elite,
    -- the honest reconciliation number: accounts, not rows
    'reconciliation_blocked_accounts', COALESCE(v_blocked, 0),
    'reconciliation_basis', 'distinct accounts a staff grant or gift would be refused for, because a pending provider cancel, an active provider subscription, a pending or failed HitPay intent, or a HitPay membership row with no matching cancelled subscription still needs a human',
    -- legacy keys, kept so no reader breaks. They count active ROWS that fit
    -- none of live, sandbox, manual or gift. They are not a reconciliation queue
    -- and the panel no longer shows them.
    'unreconciled_members', v_unrec_plus + v_unrec_pro + v_unrec_elite,
    'unreconciled_plus', v_unrec_plus, 'unreconciled_pro', v_unrec_pro, 'unreconciled_elite', v_unrec_elite,
    'unreconciled_basis', 'legacy: active rows that fit none of live, sandbox, manual or gift; not a reconciliation queue',
    -- legacy keys keep their old meaning: every active row at that tier
    'active_plus',  v_live_plus  + v_sandbox_plus  + v_gift_plus  + v_manual_plus  + v_unrec_plus,
    'active_pro',   v_live_pro   + v_sandbox_pro   + v_gift_pro   + v_manual_pro   + v_unrec_pro,
    'active_elite', v_live_elite + v_sandbox_elite + v_gift_elite + v_manual_elite + v_unrec_elite,
    'past_due',      (SELECT count(*) FROM public.memberships WHERE status = 'past_due'),
    'cancelled_30d', (SELECT count(*) FROM public.memberships WHERE status = 'cancelled' AND updated_at > now() - interval '30 days'),
    'pending_intents', (SELECT count(*) FROM public.membership_billing_intents WHERE status = 'pending' AND provider = 'manual'::membership_provider),
    -- legacy money key, now the live figure and nothing else
    'mrr_cents', v_live_cents,
    'mrr_basis', 'reconciled_live_receipts',
    'mrr_excludes', jsonb_build_array('sandbox','gift','manual','list_price_projection')
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_membership_kpis() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_membership_kpis() TO authenticated;
