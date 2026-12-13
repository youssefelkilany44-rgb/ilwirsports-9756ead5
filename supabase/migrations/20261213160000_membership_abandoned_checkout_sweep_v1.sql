-- R194 — abandoned membership checkouts stop reading as live provider outcomes.
--
-- The problem this closes, measured on production 2026-12-13.
-- Starting a membership checkout writes a membership_billing_intents row, then
-- (about three seconds later, before any money moves) a
-- membership_provider_subscriptions row at status 'active'. If the buyer walks
-- away, nothing ever retires either row. The admin KPI "Blocked accounts"
-- counts accounts that public.membership_assert_admin_mutation_v2 would refuse a
-- staff grant or gift for; 7 of the 12 accounts in that number on 2026-12-13
-- were abandoned checkouts, two of which had never had a membership row at all,
-- the oldest from 2026-10-04. Nothing scheduled touched them: reconcile,
-- the abandoned-payment reminder, the membership reminders and the referral
-- autogrant all run, and the pro subscription on account 03aba5bd from
-- 2026-10-04 was still 'active' seventy days later.
--
-- The fix is hygiene, not policy: retire the dead rows on a timer. Nothing here
-- touches the checkout path, the claim/resolve functions, or the fence.
-- Checkout is frozen by the user's standing instruction (2026-12-05 12:25,
-- "I don't want breaking anything") and the fence is deliberately not made more
-- forgiving: an unresolved provider outcome must still refuse a grant. What
-- changes is that an abandoned checkout stops being unresolved.
--
-- Two jobs, both idempotent, both UPDATE only. History survives: every retired
-- row keeps its row, gains a reason, and gets a membership_billing_events record
-- naming the user, tier, recurring id, the age of the row and why it went.
--
--   1. membership-abandoned-intent-sweep        every 10 minutes
--      Retires an intent the claim function already treats as dead.
--   2. membership-orphaned-subscription-sweep   hourly
--      Retires an active provider subscription that no membership row was ever
--      bound to and that has no current membership at its tier.
--
-- The intent predicate is the claim function's own inline clause, in meaning,
-- so the job and the checkout cannot disagree about what "abandoned" means.
-- claim_membership_checkout_slot_v2 is NOT modified (this brief's rule and the
-- user's). The coupling is documented here and asserted by
-- scripts/verify-abandoned-intent-predicate.mjs, which fails if the claim
-- function's clause drifts away from the predicate below.
--
-- Deliberate boundaries, so a later lane does not "improve" them:
--   * A provider subscription is retired ONLY when no membership row was ever
--     bound to it (same user, same tier, recurring_billing_id or provider_ref
--     equal to the subscription's recurring id) AND no membership at that tier
--     is currently entitled. A lapsed subscriber whose HitPay agreement is still
--     active is a live agreement that can charge again: that stays visible for a
--     human rather than being tidied away (owner decision 2026-12-13 15:06).
--   * Statuses: an intent becomes 'abandoned' (the claim function's own word). A
--     provider subscription becomes 'failed' — an existing value in the table's
--     CHECK, already treated by the fence as not a live outcome, and read by no
--     code path, so behaviour changes nowhere. A new 'abandoned' value would read
--     better but would mean altering the CHECK on a table the checkout path
--     writes; that is proposed, not taken.
--   * 'cancelled' is never written here. It means "cancelled at the provider" to
--     both the fence and the claim function, and writing it without calling
--     HitPay would be a lie with money behind it.
--   * No DELETE, anywhere.
--
-- Both jobs are one statement each: a data-modifying CTE picks candidates with
-- FOR UPDATE SKIP LOCKED, re-asserts the predicate in the UPDATE, and writes the
-- log from the rows the UPDATE returned. That makes them safe to run
-- concurrently and safe to re-run; the second run simply finds nothing.
--
-- Forward-only. Idempotent. Safe to re-run.

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- 1. Predicates. One definition each, used by the jobs below.
-- ---------------------------------------------------------------------------

-- The claim function's inline clause:
--   (status='failed' AND provider_outcome_proven_absent IS TRUE AND provider_ref IS NULL)
--   OR (status='pending' AND provider_creation_state='in_progress'
--       AND provider_ref IS NULL AND checkout_url IS NULL
--       AND provider_creation_started_at <= now() - interval '2 minutes')
CREATE OR REPLACE FUNCTION public.membership_intent_abandoned_v1(
  p_intent public.membership_billing_intents,
  p_now timestamptz,
  p_grace interval DEFAULT interval '2 minutes'
) RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT (p_intent.status = 'failed'
          AND p_intent.provider_outcome_proven_absent IS TRUE
          AND p_intent.provider_ref IS NULL)
      OR (p_intent.status = 'pending'
          AND p_intent.provider_creation_state = 'in_progress'
          AND p_intent.provider_ref IS NULL
          AND p_intent.checkout_url IS NULL
          AND p_intent.provider_creation_started_at IS NOT NULL
          AND p_intent.provider_creation_started_at <= p_now - p_grace);
$$;

COMMENT ON FUNCTION public.membership_intent_abandoned_v1(public.membership_billing_intents, timestamptz, interval) IS
  'The claim function''s inline abandon clause, one place. Do not change without changing claim_membership_checkout_slot_v2.';

-- True when some membership row was ever bound to this provider subscription.
CREATE OR REPLACE FUNCTION public.membership_provider_subscription_has_membership_v1(
  p_user_id uuid, p_tier public.membership_tier, p_recurring_id text
) RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
     WHERE m.user_id = p_user_id
       AND m.tier = p_tier
       AND (m.recurring_billing_id = p_recurring_id
            OR m.provider_ref = p_recurring_id));
$$;

-- True when the account holds a current (entitled) membership at this tier.
-- Belt and braces next to the binding test: a current membership protects the
-- subscription even if the rows were never linked to each other.
CREATE OR REPLACE FUNCTION public.membership_tier_currently_entitled_v1(
  p_user_id uuid, p_tier public.membership_tier, p_now timestamptz
) RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
     WHERE m.user_id = p_user_id
       AND m.tier = p_tier
       AND m.status = 'active'
       AND (m.period_end IS NULL OR m.period_end > p_now));
$$;

-- ---------------------------------------------------------------------------
-- 2. Job 1 — retire abandoned intents.
-- ---------------------------------------------------------------------------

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
    UPDATE public.membership_billing_intents i
       SET status = 'abandoned', updated_at = now()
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
  'Retires membership_billing_intents the claim function already treats as abandoned. UPDATE only, logged to membership_billing_events, safe to re-run.';

-- ---------------------------------------------------------------------------
-- 3. Job 2 — retire orphaned provider subscriptions.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.membership_retire_orphaned_provider_subscriptions_v1(
  p_limit integer DEFAULT 200,
  p_grace interval DEFAULT interval '24 hours'
) RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  WITH cand AS (
    SELECT s.*
      FROM public.membership_provider_subscriptions s
     WHERE s.status = 'active'
       -- A buyer can take minutes or an hour to pay. A day is generous.
       AND s.created_at <= now() - p_grace
       -- Never touch an account a staff action is already unpicking.
       AND NOT EXISTS (SELECT 1 FROM public.membership_cancel_operations_v2 c
                        WHERE c.user_id = s.user_id AND c.state = 'pending')
       -- No membership row was ever bound to this subscription.
       AND NOT public.membership_provider_subscription_has_membership_v1(s.user_id, s.tier, s.recurring_billing_id)
       -- And no current membership at this tier, bound or not.
       AND NOT public.membership_tier_currently_entitled_v1(s.user_id, s.tier, now())
     ORDER BY s.created_at, s.id
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 2000))
     FOR UPDATE SKIP LOCKED
  ), upd AS (
    UPDATE public.membership_provider_subscriptions s
       SET status = 'failed',
           notes = COALESCE(NULLIF(s.notes, '') || E'\n', '')
                   || 'retired as an abandoned checkout ' || now()::text
                   || ' (no membership row ever bound; no current membership at this tier)'
      FROM cand c
     WHERE s.id = c.id
       AND s.status = 'active'
       AND NOT public.membership_provider_subscription_has_membership_v1(s.user_id, s.tier, s.recurring_billing_id)
       AND NOT public.membership_tier_currently_entitled_v1(s.user_id, s.tier, now())
    RETURNING s.id
  ), logd AS (
    INSERT INTO public.membership_billing_events (provider, event_id, event_type, user_id, payload)
    SELECT 'hitpay'::public.membership_provider,
           'orphaned_provider_subscription:' || c.id::text,
           'membership_provider_subscription_retired',
           c.user_id,
           jsonb_build_object(
             'subscription_id', c.id, 'user_id', c.user_id, 'tier', c.tier::text,
             'recurring_billing_id', c.recurring_billing_id,
             'age_hours', round(extract(epoch FROM (now() - c.created_at)) / 3600.0, 1),
             'membership_bound', false,
             'reason', 'active provider subscription no membership was ever bound to; the checkout never completed')
      FROM upd u JOIN cand c ON c.id = u.id
    ON CONFLICT DO NOTHING
  )
  SELECT jsonb_build_object('skipped', false, 'retired', count(*),
                            'subscription_ids', COALESCE(jsonb_agg(id), '[]'::jsonb))
    FROM upd;
$$;

COMMENT ON FUNCTION public.membership_retire_orphaned_provider_subscriptions_v1(integer, interval) IS
  'Retires active membership_provider_subscriptions no membership was ever bound to. UPDATE only, logged, safe to re-run.';

-- ---------------------------------------------------------------------------
-- 4. Privileges: service role only. These are money-path sweeps, never a client call.
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.membership_intent_abandoned_v1(public.membership_billing_intents, timestamptz, interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_provider_subscription_has_membership_v1(uuid, public.membership_tier, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_tier_currently_entitled_v1(uuid, public.membership_tier, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_retire_abandoned_intents_v1(integer, interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_retire_orphaned_provider_subscriptions_v1(integer, interval) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.membership_intent_abandoned_v1(public.membership_billing_intents, timestamptz, interval) TO service_role;
GRANT EXECUTE ON FUNCTION public.membership_provider_subscription_has_membership_v1(uuid, public.membership_tier, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.membership_tier_currently_entitled_v1(uuid, public.membership_tier, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.membership_retire_abandoned_intents_v1(integer, interval) TO service_role;
GRANT EXECUTE ON FUNCTION public.membership_retire_orphaned_provider_subscriptions_v1(integer, interval) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Schedule. Re-creating by name keeps this idempotent.
-- ---------------------------------------------------------------------------

DO $$
DECLARE j record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR j IN SELECT jobid FROM cron.job WHERE jobname IN ('membership-abandoned-intent-sweep','membership-orphaned-subscription-sweep') LOOP
      PERFORM cron.unschedule(j.jobid);
    END LOOP;
    PERFORM cron.schedule('membership-abandoned-intent-sweep', '*/10 * * * *',
      $cron$SELECT public.membership_retire_abandoned_intents_v1(500, interval '2 minutes')$cron$);
    PERFORM cron.schedule('membership-orphaned-subscription-sweep', '7 * * * *',
      $cron$SELECT public.membership_retire_orphaned_provider_subscriptions_v1(200, interval '24 hours')$cron$);
  ELSE
    RAISE WARNING 'pg_cron missing: membership abandoned-checkout sweeps NOT scheduled';
  END IF;
END $$;
