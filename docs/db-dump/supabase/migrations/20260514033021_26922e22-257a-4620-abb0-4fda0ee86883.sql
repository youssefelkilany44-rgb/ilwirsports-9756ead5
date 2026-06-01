
-- Tighten analytics_events INSERT policy: enforce user_id is null or current user
DROP POLICY IF EXISTS "analytics insert anyone" ON public.analytics_events;
CREATE POLICY "analytics insert scoped"
  ON public.analytics_events
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

-- Revoke EXECUTE on internal SECURITY DEFINER functions that should never be
-- called directly by clients (triggers, generators, server-only helpers).
DO $$
DECLARE _fn text;
DECLARE _names text[] := ARRAY[
  'assign_participant_reference()',
  'assign_payment_reference()',
  'gen_participant_reference(uuid)',
  'xp_to_reward_points()',
  'create_notification(uuid,text,text,text,text)',
  'handle_new_user()',
  'create_profile_private()',
  'promote_waitlist()',
  'send_weekly_plan_reminders()',
  'admin_broadcast_notification(text,text,text)',
  'award_xp(uuid,integer,xp_reason,text,uuid,jsonb)',
  'tournament_match_settle()',
  'tournament_match_advance_winner()',
  'tournament_mvp_resolve()',
  'xp_on_prayer()',
  'xp_on_session_hosted()',
  'xp_on_participant_change()',
  'xp_on_mvp()',
  'xp_event_set_category()',
  'award_xp_on_plan_complete()',
  'club_members_count_sync()',
  'clubs_after_insert()',
  'orders_recompute_totals()',
  'reward_unlocks_set_expiry()',
  'touch_updated_at()',
  'verification_stats(timestamp with time zone)'
];
BEGIN
  FOREACH _fn IN ARRAY _names LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', _fn);
    EXCEPTION WHEN undefined_function THEN
      -- ignore missing overloads
      NULL;
    END;
  END LOOP;
END $$;
