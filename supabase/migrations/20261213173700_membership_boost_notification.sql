-- F72 - tell the member their monthly XP boost is live, in the same transaction
-- that grants it.
--
-- Why this exists: grant_monthly_membership_boosts() has been granting a real
-- perk (Pro 2x for 24h, Elite 2x for 168h) on the 1st of each month since it was
-- scheduled, and the member was never told. The boost quietly appeared in
-- xp_boosts and quietly expired. A perk nobody notices is a perk that does not
-- sell a membership.
--
-- Design, and the reasons for each part:
--
--  * The row is written INSIDE the grant function, after the xp_boosts insert,
--    so the notification and the boost are one transaction and cannot disagree.
--    A member can never read "your boost is live" for a boost that failed to
--    land, and can never hold a boost they were not told about.
--
--  * It is wrapped in its own BEGIN ... EXCEPTION block. The boost is the perk;
--    the notification is how the member hears about it. If the notification ever
--    fails - a column change, a policy, a constraint nobody told us about - the
--    boost still lands and the cron raises a WARNING naming the user and the
--    error, which shows in cron.job_run_details. Losing the announcement is bad;
--    losing the perk because the announcement failed would be worse.
--
--  * Attribution is honest: user_id is the boosted member, the owner of the
--    feed the row appears in. The cron runs as the database, not as a person, so
--    there is no actor to record and none is invented. The columns are exactly
--    the set the app itself writes (see social.functions.ts requestFriend:
--    user_id, type, title, body, link); every other column takes its default,
--    including read_at, which is what makes the row unread and drives the badge.
--
--  * Idempotent by construction: the loop already skips a member who holds a
--    membership boost this calendar month, so the notification can only be
--    written on the run that actually granted the boost. Re-running the function
--    writes nothing, neither boost nor row.
--
--  * Delivery: public.notifications is in the supabase_realtime publication, so
--    an open app receives this row through the realtime hub and shows it at
--    once. Push (src/lib/notify.server notifyUsers) is a separate, optional
--    carrier for a closed app and is deliberately NOT part of this migration -
--    pg_cron cannot call a Node function, and inventing a second delivery path
--    here would be a bigger change than the perk deserves today.
--
-- Not included, on purpose: the UNBUILT_PERKS labels in
-- src/components/membership/PerkAvailability.tsx. The boost now runs, so those
-- "Coming soon" badges are arguably stale, but that is a promise made to members
-- on a paid surface and belongs in its own change with its own decision.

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

    -- The member is told, in the same transaction, after the boost exists.
    BEGIN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_row.user_id,
        'membership_boost',
        CASE
          WHEN v_row.tier = 'elite' THEN 'Your 7-day 2x XP boost is live'
          ELSE 'Your 24-hour 2x XP boost is live'
        END,
        format(
          'Monthly membership perk: every XP you earn counts double until %s MYT. Nothing to claim - it is already on your account.',
          to_char(
            (now() + make_interval(hours => v_hours)) AT TIME ZONE 'Asia/Kuala_Lumpur',
            'DD Mon HH24:MI'
          )
        ),
        '/membership'
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'membership boost notification failed for user % (%): %',
        v_row.user_id, SQLSTATE, SQLERRM;
    END;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END $$;

GRANT EXECUTE ON FUNCTION public.grant_monthly_membership_boosts() TO service_role;

-- The cron schedule is unchanged: '0 1 1 * *', job name
-- 'grant-monthly-membership-boosts'. This migration replaces the function body
-- only, so the already-scheduled job picks it up on its next run with no
-- unschedule/reschedule and no window where the job is missing.
