-- 022 / lane MEM / T090 — FR-011 membership expiry + supersede.
--
-- Live problem this fixes: `memberships` keeps rows at status 'active' forever.
-- `get_active_membership_tier` filters `period_end > now()`, so the ENTITLEMENT
-- was always right, but every other reader (admin lists, revenue counts, the
-- /profile badge before 021 D8-F2) saw several "active" rows per user — e.g.
-- qa-member held elite(cancelled) + pro(active) + plus(active) at once.
--
-- Two rules, one job:
--   1. EXPIRY — a row whose paid period ended more than 3 days ago (owner
--      decision: 3-day grace) is no longer active. Rows with a
--      recurring_billing_id (a live HitPay recurring plan) are never expired or superseded here (owner 2026-10-24).
--   2. SUPERSEDE — a user holds at most ONE active membership: the highest
--      unexpired tier wins and the lower unexpired rows are ended.
--
-- Deliberate choices (documented so Phase C does not "improve" them):
--  - UPDATE only. Never TRUNCATE/DELETE: the billing history is the audit trail.
--  - `pg_try_advisory_xact_lock` so two overlapping cron runs cannot both work;
--    the loser skips instead of queueing behind a long update.
--  - `FOR UPDATE SKIP LOCKED` so a row being written by a payment callback is
--    left for the next run rather than blocking the job.
--  - Superseded rows are written as status 'expired' plus a
--    `membership_billing_events` row with event_type 'membership_superseded'.
--    `membership_status` has no 'superseded' member, and adding an enum value
--    and using it in the same transaction is not allowed by Postgres. OWNER
--    QUESTION for Phase C: add 'superseded' to the enum and split this job in
--    two migrations, or keep 'expired' + the event row (current behaviour).
--
-- Forward-only. Idempotent. No TRUNCATE. Safe to re-run.

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.reconcile_memberships(p_limit integer DEFAULT 5000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _expired integer := 0;
  _superseded integer := 0;
  _row record;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('ilwir.membership_reconcile')) THEN
    RETURN jsonb_build_object('skipped', true, 'reason', 'already_running');
  END IF;

  -- 1. EXPIRY: the paid period ended more than the owner grace window ago
  --    (3 days). A row with live recurring billing (recurring_billing_id) is never
  --    expired here: its status belongs to the payment provider's webhook. A one-off
  --    payment row (provider_ref only) has no renewal, so it expires (owner 2026-10-24).
  WITH stale AS (
    SELECT id FROM public.memberships
     WHERE status IN ('active', 'past_due')
       AND period_end IS NOT NULL
       AND period_end < now() - interval '3 days'
       AND recurring_billing_id IS NULL
     ORDER BY period_end, id
     LIMIT GREATEST(1, p_limit)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.memberships m
     SET status = 'expired', updated_at = now()
    FROM stale s
   WHERE m.id = s.id
     AND m.status IN ('active', 'past_due');
  GET DIAGNOSTICS _expired = ROW_COUNT;

  -- 2. SUPERSEDE: one active membership per user — the highest unexpired tier.
  --    Only a lower row WITHOUT recurring billing is ended; a lower row that is
  --    still being billed keeps running.
  FOR _row IN
    SELECT id, user_id, tier
      FROM (
        SELECT id, user_id, tier, period_end, recurring_billing_id, provider_ref,
               row_number() OVER (
                 PARTITION BY user_id
                 ORDER BY CASE tier
                            WHEN 'elite' THEN 4
                            WHEN 'pro'   THEN 3
                            WHEN 'plus'  THEN 2
                            ELSE 1
                          END DESC,
                          period_end DESC NULLS LAST
               ) AS rank
          FROM public.memberships
         WHERE status = 'active'
           AND (period_end IS NULL OR period_end > now())
      ) ranked
     WHERE rank > 1
       AND recurring_billing_id IS NULL
     ORDER BY user_id, id
     LIMIT GREATEST(1, p_limit)
  LOOP
    UPDATE public.memberships
       SET status = 'expired', updated_at = now()
     WHERE id = _row.id
       AND status = 'active';
    -- Another writer changed the row since the snapshot: leave it alone.
    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    BEGIN
      INSERT INTO public.membership_billing_events (provider, event_id, event_type, user_id, payload)
      VALUES ('manual'::membership_provider,
              'supersede:' || _row.id::text,
              'membership_superseded',
              _row.user_id,
              jsonb_build_object('membership_id', _row.id, 'tier', _row.tier::text));
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    _superseded := _superseded + 1;
  END LOOP;

  RETURN jsonb_build_object('expired', _expired, 'superseded', _superseded, 'skipped', false);
END $$;

COMMENT ON FUNCTION public.reconcile_memberships(integer) IS
  'FR-011. Expires rows past period_end and ends all but the highest active tier per user. UPDATE only, advisory-locked, safe to re-run.';

-- Money/entitlement path: service role only, never a client call.
REVOKE ALL ON FUNCTION public.reconcile_memberships(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_memberships(integer) TO service_role;

-- Daily at 03:15 MYT (19:15 UTC). The existing cron pattern; re-creating by name
-- keeps this idempotent.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('ilwir-reconcile-memberships')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-reconcile-memberships');
    PERFORM cron.schedule('ilwir-reconcile-memberships', '15 19 * * *',
      $cron$SELECT public.reconcile_memberships(5000)$cron$);
  END IF;
END $$;
