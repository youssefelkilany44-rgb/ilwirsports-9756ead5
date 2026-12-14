-- R181: a retired intent stops claiming a provider state it no longer has.
--
-- membership_retire_abandoned_intents_v1 set status='abandoned' and left
-- provider_creation_state='in_progress' behind. historical_intent_reconciliation in
-- claim_membership_checkout_slot_v2 refuses a live checkout while any abandoned intent
-- carries provider_creation_state, provider_ref or recurring_billing_id and has no
-- cancelled subscription row - so every row the sweeper retired became a permanent block
-- on that member's next checkout. qa-admin reached eleven of them on 2026-12-14.
--
-- The sweeper now clears provider_creation_state in the same UPDATE. Nothing else about
-- the job changes: same predicate, same grace, same log row, same idempotence, UPDATE
-- only. The claim function is untouched by this migration.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.membership_retire_abandoned_intents_v1(
  p_limit integer DEFAULT 500,
  p_grace interval DEFAULT interval '2 minutes'
) RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  WITH cand AS (
    SELECT i.*
      FROM public.membership_billing_intents i
     WHERE i.provider = 'hitpay'::public.membership_provider
       AND public.membership_intent_abandoned_v1(i, now(), p_grace)
       -- A subscription already bound to this intent means the checkout got
       -- further than a dead lease; that is the orphan job's business.
       AND NOT EXISTS (SELECT 1 FROM public.membership_provider_subscriptions s
                        WHERE s.intent_id = i.id)
     ORDER BY i.provider_creation_started_at NULLS LAST, i.id
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 500), 5000))
     FOR UPDATE SKIP LOCKED
  ), upd AS (
    -- R181: clear provider_creation_state as well. Leaving it at 'in_progress' made
    -- every retired row match historical_intent_reconciliation in the claim for ever,
    -- which is how qa-admin reached eleven dead intents that blocked a live checkout
    -- with nothing behind them. The row keeps its history; it stops claiming a
    -- provider state that no longer exists.
    UPDATE public.membership_billing_intents i
       SET status = 'abandoned', provider_creation_state = NULL, updated_at = now()
      FROM cand c
     WHERE i.id = c.id
       -- Re-assert: a resolve that lands between SELECT and here wins, and this
       -- row is skipped rather than clobbered.
       AND public.membership_intent_abandoned_v1(i, now(), p_grace)
    RETURNING i.id
  ), logd AS (
    INSERT INTO public.membership_billing_events (provider, event_id, event_type, user_id, payload)
    SELECT 'hitpay'::public.membership_provider,
           'membership_intent_abandoned:' || c.id::text,
           'membership_intent_abandoned',
           c.user_id,
           jsonb_build_object(
             'intent_id', c.id, 'user_id', c.user_id, 'tier', c.tier::text,
             'prior_status', c.status,
             'age_seconds', extract(epoch FROM (now() - COALESCE(c.provider_creation_started_at, c.created_at)))::bigint,
             'reason', 'dead checkout lease: no provider ref, no checkout url, past the claim function''s grace')
      FROM upd u JOIN cand c ON c.id = u.id
    ON CONFLICT DO NOTHING
  )
  SELECT jsonb_build_object('skipped', false, 'retired', count(*),
                            'intent_ids', COALESCE(jsonb_agg(id), '[]'::jsonb))
    FROM upd;
$$;


COMMENT ON FUNCTION public.membership_retire_abandoned_intents_v1(integer, interval) IS
  'Retires membership_billing_intents the claim function already treats as abandoned, clearing provider_creation_state so the row stops matching historical_intent_reconciliation. UPDATE only, logged to membership_billing_events, safe to re-run.';

COMMIT;
