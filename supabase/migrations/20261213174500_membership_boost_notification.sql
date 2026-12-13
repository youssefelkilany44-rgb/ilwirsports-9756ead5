-- F72 (revised) - tell the member their monthly XP boost is live.
--
-- WITHDRAWS the earlier draft at patch-F72/20261213173700_membership_boost_notification.sql.
-- That draft rebuilt the function from the 2026-08-23 migration and silently dropped three
-- things production has: the per-user advisory lock, the _internal_membership_tier resolver,
-- and the resolver-driven eligibility. This file replaces it.
--
-- The rule this file follows: the function body below is the production body, unchanged, with
-- one insert added inside the existing loop. No lock change, no resolver change, no eligibility
-- change, no GRANT, no re-scheduling. Source of the body: the repo's most recent definition of
-- this function at 43e8899b, supabase/migrations/20261128222500_spec038_membership_billing_v2_
-- environment_fence.sql, which contains exactly the three production features above. The publish
-- lane should still diff this file against the production definition it captured, line by line,
-- and confirm the only difference is the insert.
--
-- Why the insert is where it is:
--   * After the xp_boosts insert and inside the same loop iteration, so the notification and the
--     boost are one transaction and cannot disagree. Nobody is told about a boost that failed, and
--     nobody holds a boost they were not told about.
--   * Inside its own BEGIN ... EXCEPTION block. The boost is the perk; the notification is how the
--     member hears about it. If the insert fails - a constraint, a policy, a column change - the
--     boost still lands and the cron raises a WARNING naming the user, the SQLSTATE and the message,
--     which is visible in cron.job_run_details. Losing the announcement is bad; losing the perk
--     because the announcement failed would be worse.
--   * Idempotent by construction: the loop already CONTINUEs for a member who holds a membership
--     boost this calendar month, so the row can only be written on the run that granted the boost.
--   * user_id is the boosted member, the owner of the feed the row appears in. The cron runs as the
--     database, so there is no actor and none is recorded. The column set is exactly the one the app
--     itself writes (src/lib/social.functions.ts requestFriend: user_id, type, title, body, link);
--     everything else takes its default, including read_at, which is what makes it unread.
--   * Delivery: public.notifications is in the supabase_realtime publication, so an open app shows
--     the row immediately through use-realtime-notifications. Push is a separate, optional carrier
--     and is deliberately not here - pg_cron cannot call a Node function.

CREATE OR REPLACE FUNCTION public.grant_monthly_membership_boosts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_count int:=0; v_user uuid; v_tier public.membership_tier;
BEGIN
 FOR v_user IN SELECT DISTINCT user_id FROM public.memberships WHERE tier IN ('pro','elite') ORDER BY user_id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('ilwir.membership_monthly_boost:'||v_user::text,0));
  v_tier:=public._internal_membership_tier(v_user);
  IF v_tier IS NULL OR v_tier NOT IN ('pro','elite') THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.xp_boosts WHERE user_id=v_user AND source='membership'
   AND created_at>=date_trunc('month',now())) THEN CONTINUE; END IF;
  INSERT INTO public.xp_boosts(user_id,multiplier,expires_at,source)
  VALUES(v_user,2,now()+make_interval(hours=>CASE WHEN v_tier='elite' THEN 168 ELSE 24 END),'membership');
  BEGIN
   INSERT INTO public.notifications(user_id,type,title,body,link)
   VALUES(v_user,'membership_boost',
    CASE WHEN v_tier='elite' THEN 'Your 7-day 2x XP boost is live' ELSE 'Your 24-hour 2x XP boost is live' END,
    format('Monthly membership perk: every XP you earn counts double until %s MYT. Nothing to claim - it is already on your account.',
     to_char((now()+make_interval(hours=>CASE WHEN v_tier='elite' THEN 168 ELSE 24 END)) AT TIME ZONE 'Asia/Kuala_Lumpur','DD Mon HH24:MI')),
    '/membership');
  EXCEPTION WHEN OTHERS THEN
   RAISE WARNING 'membership boost notification failed for user % (%): %',v_user,SQLSTATE,SQLERRM;
  END;
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END $fn$;

-- CREATE OR REPLACE preserves the function's owner and ACLs, which the R136 fence checks
-- (service_role may execute; anon, authenticated and sandbox_exec may not). No GRANT here on
-- purpose: adding one would be a change beyond the insert.
