-- Monthly membership XP boost — the boost.24hMonthly (Pro) and boost.7dMonthly
-- (Elite) perks, made real.
--
-- The boost machinery already exists (migration 20260708195642):
--   * xp_boosts(source IN ('store','membership')) — 'membership' was designed
--     for exactly this and, until now, never granted;
--   * xp_events_apply_boost automatically multiplies a member's XP awards by
--     their active boost, so NO award-path changes are needed here.
--
-- Only the monthly grant was missing. Values match the store power-ups
-- (Momentum 2× · 24h and 2× · 168h) so membership boosts are consistent with
-- what the store sells — no invented numbers:
--   * Pro   → 2× for 24h  each calendar month
--   * Elite → 2× for 168h (7 days) each calendar month
--   * Plus/Free → none (perk min-tier is Pro).
--
-- NOTE: applying this migration + scheduling the cron is OWNER-GATED. Until it
-- runs in prod, keep boost.24hMonthly / boost.7dMonthly in UNBUILT_PERKS so the
-- "Coming soon" badge stays honest.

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
    WHERE m.status IN ('active', 'cancelled')
      AND (m.period_end IS NULL OR m.period_end > now())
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

GRANT EXECUTE ON FUNCTION public.grant_monthly_membership_boosts() TO service_role;

-- Schedule: 1st of each calendar month at 01:00 UTC (09:00 Asia/Kuala_Lumpur).
-- Direct SQL cron (no HTTP hook needed). Guarded so the migration is safe where
-- pg_cron is unavailable, and re-runnable (unschedule-then-schedule).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-membership-boosts') THEN
      PERFORM cron.unschedule('grant-monthly-membership-boosts');
    END IF;
    PERFORM cron.schedule(
      'grant-monthly-membership-boosts',
      '0 1 1 * *',
      $cron$ SELECT public.grant_monthly_membership_boosts(); $cron$
    );
  END IF;
END $$;
